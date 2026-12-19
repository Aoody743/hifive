import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mathMarkdown, mathParts } from '../src/lib/chatMath.ts';

const formulas = text => mathParts(text).filter(p => p.display !== undefined);

test('inline and displayed TeX keep bounds, matrix rows and escaped dollars', () => {
  assert.deepEqual(formulas(String.raw`令 \(x=1\)，$P=\$9$。
\[\int_0^x t\,\mathrm{d}t=\frac{x^2}{2}\]
$$
\begin{pmatrix}1&2\\3&4\end{pmatrix}
$$`), [
    { text: 'x=1', display: false }, { text: 'P=\\$9', display: false },
    { text: String.raw`\int_0^x t\,\mathrm{d}t=\frac{x^2}{2}`, display: true },
    { text: String.raw`\begin{pmatrix}1&2\\3&4\end{pmatrix}`, display: true },
  ]);
  assert.equal(mathMarkdown('a $x$ b $$y$$'), 'a $$x$$ b \n$$\ny\n$$\n');
});

test('prices, inline code and fenced code remain literal alongside equations', () => {
  const source = '金额 $9 到 $12。示例代码 `$x$`\n```tex\n\\(x\\)\n```\n~~~\n$$x$$\n~~~\n    $x$';
  assert.equal(mathMarkdown(source), source);
  assert.deepEqual(formulas('从$9涨到$12，求 $x$。'), [{ text: 'x', display: false }]);
  assert.deepEqual(formulas('从$9涨到$12，求$x$。'), [{ text: 'x', display: false }]);
  assert.deepEqual(formulas('\\$9 and \\$12, then $2 + 3$'), [{ text: '2 + 3', display: false }]);
});

test('streaming partials and open code fences do not produce formulas', () => {
  for (const text of ['\\[\\int_0^x', '$x', '$$x', '```latex\n$x$\n', '~~~\n\\(x\\)']) {
    assert.deepEqual(formulas(text), []);
  }
});
