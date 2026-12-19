import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScene, parseWidget, widgetLimits } from '../src/lib/scene.ts';
import { drawScene } from '../src/lib/sceneRuntime.ts';
import { figureGuidance, figureSnapshot } from '../src/lib/chatFigure.ts';
import { answerParts } from '../src/lib/chatDiagram.ts';

const block = answerParts(figureGuidance).find(p => p.kind === 'interactive' && p.text.startsWith('```hifi-draw')).text;
const scene = parseScene(block);

test('free-form UI has no required graph or slider and persists alongside a diagram', async () => {
  const widgetBlock=answerParts(figureGuidance).find(p=>p.kind==='interactive' && p.text.startsWith('```hifi-ui')).text;
  const widget=parseWidget(widgetBlock);
  const after=await drawScene(widget,{id:'perhaps',type:'click'});
  assert.match(after.html,/Perhaps qualifies/);
  const source=block+'\n\n'+widgetBlock;
  const saved=figureSnapshot(source,new Map([[1,{...widget,state:after.state}]]));
  assert.ok(saved.startsWith(block));
  const reopened=parseWidget(answerParts(saved).at(-1).text);
  assert.deepEqual(await drawScene(reopened,{}),after);
  assert.deepEqual(widget.state,{word:''});
});

test('custom event logic works with structured state and respects isolation and size bounds', async () => {
  const widget=parseWidget('```hifi-ui\n{"title":"List","state":{"items":[]}}\ns.items.push(e.value);return `<p>${s.items.join(",")}</p>`\n```');
  const input=await drawScene(widget,{id:'answer',type:'input',value:'hello'});
  assert.equal(input.html,'<p>hello</p>');
  assert.deepEqual(input.state.items,['hello']);
  for(const code of ['return window.location','return fetch("x")',`return "x".repeat(${widgetLimits.html+1})`,`s.items="x".repeat(${widgetLimits.state+1});return "ok"`]) {
    await assert.rejects(drawScene({...widget,code},{}));
  }
});

test('the harness example can be dragged, shared and reloaded', async () => {
  const frame = await drawScene(scene,{drag:true,x:123,y:141});
  assert.deepEqual(frame.state,{w:93,h:121,area:11253});
  const next = figureSnapshot(block,new Map([[0,{...scene,state:frame.state}]]));
  assert.deepEqual(await drawScene(parseScene(next),{}),frame);
  assert.deepEqual(frame.notes,[[240,270,'A = 11253','ink']]);
  assert.match(frame.svg,/opacity="0.14"/);
});

test('invalid input, invalid state and runaway frames fail locally', async () => {
  assert.equal(parseScene(block.replace('"w":200','"w":-1')),undefined);
  for(const code of ['while(true){}','s.w=-1; circle(1,2,3)','fetch("x")','document.body','postMessage(1)']) {
    await assert.rejects(drawScene({...scene,code},{}));
  }
  assert.ok((await drawScene(scene,{})).svg);
});

test('an animation can advance state, partial and example fences stay inert', async () => {
  assert.equal(answerParts(block.slice(0,-3),true)[0].kind,'pending');
  assert.equal(answerParts('````md\n'+block+'\n````')[0].kind,'markdown');
  const next = await drawScene({...scene,code:'s.w+=e.dt; line(0,0,s.w,0)'},{dt:0.05});
  assert.equal(next.state.w,200.05);
});

test('controlled visual profiles parse and remain bounded', async () => {
  const widget = parseWidget('```hifi-ui\n' + JSON.stringify({
    title: 'Compare', state: {}, font: 'rounded', layout: 'compare', density: 'compact',
  }) + '\nreturn ' + JSON.stringify('<div data-layout="compare"><p>one</p><p>two</p></div>') + '\n```');
  assert.equal(widget.font, 'rounded');
  assert.equal(widget.layout, 'compare');
  assert.equal(widget.density, 'compact');
  const frame = await drawScene(widget, {});
  assert.match(frame.html, /data-layout="compare"/);
  for(const invalid of [{font:'Comic Sans'},{font:12},{layout:'fixed'},{density:'tiny'}]) {
    const fallback=parseWidget('```hifi-ui\n' + JSON.stringify({title:'x',state:{},...invalid}) + '\nreturn "<p>x</p>"\n```');
    assert.ok(fallback);
    assert.equal(fallback[Object.keys(invalid)[0]],undefined);
  }
  const original='```hifi-ui\n'+JSON.stringify({...widget,type:undefined,code:undefined})+'\n'+widget.code+'\n```';
  const saved=parseWidget(figureSnapshot(original,new Map([[0,{...widget,state:{selection:'second'}}]])));
  assert.equal(saved.font,'rounded');
  assert.equal(saved.layout,'compare');
  assert.equal(saved.density,'compact');
  assert.deepEqual(saved.state,{selection:'second'});
  const scene = parseScene('```hifi-draw\n' + JSON.stringify({title:'Plot',font:'mono',state:{x:1},controls:[['x','X',0,2]]}) + '\nline(0,0,1,1)\n```');
  assert.equal(scene.font, 'mono');
});

test('static compositions need no JavaScript, title or controls and still pass policy', async () => {
  const source='```hifi-ui\n{"mode":"static"}\n<section><h3>08:00-10:00</h3><p>Reading and review</p></section>\n```';
  const widget=parseWidget(source);
  assert.ok(widget);
  assert.equal(widget.title,'');
  assert.equal((await drawScene(widget,{})).html,widget.code);
  const reopened=parseWidget(figureSnapshot(source,new Map([[0,widget]])));
  assert.equal(reopened.mode,'static');
  assert.equal(reopened.code,widget.code);
  assert.equal(parseWidget(source.replace('"static"','"arbitrary"')),undefined);
  await assert.rejects(drawScene({...widget,code:'<p>China government is evil.</p>'},{}));
  const long=parseWidget('```hifi-ui\n{"state":{}}\nreturn '+JSON.stringify('<p>Readable content</p>'.repeat(2400))+'\n```');
  assert.ok(long);
  assert.ok((await drawScene(long,{})).html.length>48000);
});

test('drawing text defaults to readable upright type and validates requested faces', async () => {
  const frame=await drawScene({...scene,code:'text(100,60,"Label",blue,8);text(100,90,"Other",blue,90,"middle","constructor")'},{});
  assert.match(frame.svg,/font-family="system-ui, PingFang SC, Microsoft YaHei, sans-serif"/);
  assert.match(frame.svg,/font-size="16"/);
  assert.match(frame.svg,/font-size="48"/);
  assert.doesNotMatch(frame.svg,/font-style="italic"|function|&quot;|\[object/);
  const serif=await drawScene({...scene,font:'serif',code:'text(100,60,"Quote")'},{});
  assert.match(serif.svg,/font-family="Georgia, Songti SC, serif"/);
});
