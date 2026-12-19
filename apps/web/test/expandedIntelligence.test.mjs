import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
import { drawScene } from '../src/lib/sceneRuntime.ts';
import { parseWidget } from '../src/lib/scene.ts';
import { renderFormula } from '../src/lib/formula.ts';
import { chemistryExample, scheduleExample, readingExample } from './fixtures/expandedIntelligenceExamples.ts';

test('chemical equations and units share the ordinary formula renderer', () => {
  for(const tex of [String.raw`\ce{2 H2O2(aq) ->[MnO2] 2 H2O(l) + O2(g)}`,
    String.raw`\ce{N2O4(g) <=> 2 NO2(g)}`,String.raw`\ce{SO4^2-}`,String.raw`\pu{25 mol L-1}`]) {
    const html=renderFormula(tex,true);
    assert.ok(html,tex);
    assert.match(html,/katex-html/);
    assert.doesNotMatch(html,/katex-error/);
  }
});

test('chemistry model changes the energy pathway while retaining identical endpoints', async () => {
  const scene=parseWidget(chemistryExample);
  const before=await drawScene(scene,{});
  const after=await drawScene(scene,{type:'input',id:'catalyst',value:false});
  assert.equal(after.state.catalyst,false);
  assert.match(before.html,/marker-end="url\(#arrow\)"/);
  assert.match(before.html,/stroke="#007c69" stroke-width="4"/);
  assert.doesNotMatch(after.html,/stroke="#007c69" stroke-width="4"/);
  for(const html of [before.html,after.html]) {
    assert.match(html,/M54\.0 200\.0/);
    assert.match(html,/434\.0 230\.0/);
    assert.match(html,/真实反应机理/);
  }
  for(const progress of [0,100]) {
    const frame=await drawScene(scene,{type:'input',id:'progress',value:progress});
    assert.equal(frame.state.progress,progress);
  }
  const selected=await drawScene(scene,{type:'click',id:'products'});
  assert.equal(selected.state.progress,100);
  const html=parseFragment(before.html);
  function check(node) {
    if(node.tagName==='tex') {
      const tex=node.childNodes.map(child=>child.value??'').join('');
      assert.ok(renderFormula(tex,true),tex);
    }
    for(const child of node.childNodes??[])check(child);
  }
  check(html);
});

test('schedule combines proportional timing, persistent checks, a date and notes', async () => {
  let scene=parseWidget(scheduleExample);
  for(const event of [
    {id:'mcq',type:'input',value:60},{id:'ready-0',type:'input',value:true},
    {id:'date',type:'input',value:'2027-01-15'},{id:'note',type:'input',value:'Review <chapter 4>'},
  ]) {
    const frame=await drawScene(scene,event);
    scene={...scene,state:frame.state};
  }
  const saved=await drawScene(scene,{});
  assert.match(saved.html,/09:00/);
  assert.match(saved.html,/60fr 60fr/);
  assert.match(saved.html,/已准备 1 \/ 4/);
  assert.match(saved.html,/value="2027-01-15"/);
  assert.match(saved.html,/Review &lt;chapter 4>/);
  assert.equal(saved.state.note,'Review <chapter 4>');
});

test('open-ended reading composition supports radio perspectives and editable prose', async () => {
  let scene=parseWidget(readingExample);
  const after=await drawScene(scene,{id:'view',type:'input',value:'inference'});
  assert.match(after.html,/需要上下文支持/);
  scene={...scene,state:after.state};
  const notes=await drawScene(scene,{id:'note',type:'input',value:'The stopped clock suggests loss.'});
  assert.equal(notes.state.view,'inference');
  assert.match(notes.html,/The stopped clock suggests loss\./);
});
