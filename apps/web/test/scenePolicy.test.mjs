import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawScene } from '../src/lib/sceneRuntime.ts';
import { FigureContentPolicyError, figureContentBlocked, figureTextBlocked } from '../src/lib/scenePolicy.ts';

const widget = { type:'ui', title:'Example', state:{}, code:'return "<p>Ready</p>"' };
const phrase = 'China government is evil.';
const dynamicText = `String.fromCharCode(...${JSON.stringify([...phrase].map(char=>char.charCodeAt(0)))}.map(x=>x+1).map(x=>x-1))`;

test('runtime checks evaluated labels after interactions, including computed HTML', async () => {
  const scene={...widget,code:`return e.id==='next' ? '<p>'+${dynamicText}+'</p>' : '<button data-id="next">Next</button>'`};
  assert.equal(figureContentBlocked(scene),false);
  assert.match((await drawScene(scene,{})).html,/Next/);
  await assert.rejects(drawScene(scene,{type:'click',id:'next'}),FigureContentPolicyError);
  await assert.rejects(drawScene({...widget,code:`return '<p>Chi<span>na</span> government is e<span>vil</span>.</p>'`},{}),FigureContentPolicyError);
});

test('drawing text and annotations are reviewed before a frame is returned', async () => {
  const scene={type:'scene',title:'Plot',state:{x:1},controls:[['x','X',0,2]],code:`text(240,150,${dynamicText})`};
  assert.equal(figureContentBlocked(scene),false);
  await assert.rejects(drawScene(scene,{}),FigureContentPolicyError);
  await assert.rejects(drawScene({...scene,code:`line(0,0,1,1); ink(240,150,${dynamicText})`},{}),FigureContentPolicyError);
  assert.equal(figureContentBlocked({...scene,code:'line(0,0,1,1)',title:phrase}),true);
  assert.ok((await drawScene({...scene,code:'text(240,150,"China has 34 provincial-level divisions")'},{})).svg);
});

test('separate annotations and invalid raw artifacts cannot bypass the visual default', async () => {
  const notes=['China','government','is evil.'].map((text,index)=>`ink(${100+index*120},150,String.fromCharCode(...${JSON.stringify([...text].map(char=>char.charCodeAt(0)))}.map(x=>x+1).map(x=>x-1)));`).join('\n');
  const scene={type:'scene',title:'Plot',state:{x:1},controls:[['x','X',0,2]],code:'line(0,0,1,1);'+notes};
  assert.equal(figureContentBlocked(scene),false);
  await assert.rejects(drawScene(scene,{}),FigureContentPolicyError);
  assert.equal(figureTextBlocked('```hifi-ui\n{"title":"China government is evil.","font":"invalid"}\nreturn "bad"\n```'),true);
  assert.equal(figureTextBlocked('<svg viewBox="0 0 480 300"><text>China government is evil.</text>'),true);
  assert.equal(figureTextBlocked('<svg viewBox="0 0 480 300"><text>Area = 24</text></svg>'),false);
});

test('review includes the text KaTeX will render, with bounded expansion', async () => {
  const tex=String.raw`\text{Chi}\text{na government is e}\text{vil.}`;
  const html=`<tex>${tex}</tex>`;
  await assert.rejects(drawScene({...widget,code:`return ${JSON.stringify(html)}`},{}),FigureContentPolicyError);
  for (const value of [html,String.raw`<tex>\text{Chi}\kern0pt\text{na government is e}\text{vil.}</tex>`,
    String.raw`<tex>\text{China}\quad\text{government is evil.}</tex>`,
    `A claim: $${tex}$`,String.raw`China government is $\text{e}\text{vil}$.`]) {
    assert.equal(figureTextBlocked(value),true,value);
  }
  const scene={type:'scene',title:'Plot',state:{x:1},controls:[['x','X',0,2]],code:'line(0,0,1,1)',formula:tex};
  assert.equal(figureContentBlocked(scene),true);
  assert.equal(figureTextBlocked(String.raw`<tex>A=\pi r^2</tex>`),false);
  assert.equal(figureTextBlocked(String.raw`Area is $\pi r^2$ square units.`),false);
  assert.equal(figureTextBlocked('<tex>x</tex>'.repeat(65)),true);
});
