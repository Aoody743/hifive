import { test } from 'node:test';
import assert from 'node:assert/strict';
import katex from 'katex';
import { curveFunction, parseFigure, figureSnapshot } from '../src/lib/chatFigure.ts';
import { answerParts, maxVisualBlocks } from '../src/lib/chatDiagram.ts';

const block = spec => '```hifi\n' + JSON.stringify(spec) + '\n```';
const tax = block({ type: 'tax', at: 6 });

test('curve labels and numerical functions use mathematical precedence', () => {
  for (const [fn, result] of [['-x^2', -4], ['(-x)^2', 4], ['2^3^2', 512], ['a*x^2', 12], ['sqrt(x/2)+sin(pi/2)', 2]]) {
    const { evaluate, tex } = curveFunction(fn, true);
    assert.equal(evaluate(2, 3), result);
    assert.match(katex.renderToString(tex), /katex/);
  }
});

test('untrusted figures are limited to bounded data and supported operations', () => {
  for (const fn of ['window', 'x.constructor', 'constructor(x)', 'x[0]', 'a*x', 'sin(x,x)', '2'.repeat(161)]) {
    assert.throws(() => curveFunction(fn, false));
  }
  for (const spec of [{type:'tax',at:19}, {type:'pendulum',g:0}, {type:'plot',fn:'x',x:[2,1],y:[0,1]}, {type:'script'}]) {
    assert.equal(parseFigure(block(spec)), undefined);
  }
});

test('sharing only changes selected figures and keeps formulas and source formatting', () => {
  const before = '$$T=2\\pi\\sqrt{L/g}$$\r\n\r\n' + tax + '\r\n\r\n';
  const spec = { type:'pendulum', at:1.4, squared:true, g:9.81 };
  const text = before + block({ type:'pendulum' }) + '\n\nend';
  const saved = figureSnapshot(text, new Map([[1, spec]]));
  assert.equal(saved, before + block(spec) + '\n\nend');
  assert.deepEqual(parseFigure(answerParts(saved).filter(p => p.kind === 'interactive')[1].text).spec, spec);
});

test('partial and quoted examples stay inert and rendering is bounded', () => {
  assert.equal(answerParts(tax.slice(0,-3), true).at(-1).kind, 'pending');
  const example = '````markdown\n' + tax + '\n````';
  const count = text => answerParts(text).filter(p => p.kind === 'interactive').length;
  assert.equal(count(example), 0);
  assert.equal(count((tax + '\n\n').repeat(6)), 6);
  assert.equal(count((tax + '\n\n').repeat(maxVisualBlocks + 1)), maxVisualBlocks);
});
