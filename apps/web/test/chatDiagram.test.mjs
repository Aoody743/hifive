import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerParts, maxVisualBlocks } from '../src/lib/chatDiagram.ts';

const diagram = '<svg viewBox="0 0 100 80">\n<circle cx="40" cy="40" r="15" />\n</svg>';

test('unfenced assistant drawings keep preceding/following Markdown and exact source', () => {
  for (const sep of ['\n', '\r\n']) {
    const answer = '## Example' + sep + diagram + sep + '**Done**';
    const parts = answerParts(answer);
    assert.deepEqual(parts.map(p => p.kind), ['markdown', 'drawing', 'markdown']);
    assert.equal(parts[1].text, diagram);
    assert.equal(parts.map(p => p.text).join(''), answer);
  }
});

test('streaming XML stays pending; incomplete final drawings are displayed as code', () => {
  for (let i = 1; i < diagram.length; i++) {
    assert.equal(answerParts(diagram.slice(0, i), true).at(-1).kind, 'pending');
  }
  const truncated = diagram.slice(0, -1);
  assert.deepEqual(answerParts(truncated), [{ kind: 'source', text: truncated }]);
  assert.equal(answerParts(diagram, true)[0].kind, 'drawing');
});

test('inline, fenced, indented and quoted examples remain Markdown', () => {
  for (const text of [
    '\x60' + diagram + '\x60', '\x60\n' + diagram + '\n\x60',
    '\x60\x60\x60xml\n' + diagram + '\n\x60\x60\x60', '~~~svg\n' + diagram + '\n~~~',
    '\x60\x60\x60svg\n' + diagram, '    ' + diagram, '> ' + diagram,
  ]) assert.deepEqual(answerParts(text), [{ kind: 'markdown', text }]);
});

test('full visual documents keep twelve blocks while retaining a rendering budget', () => {
  assert.equal(answerParts('<!DOCTYPE svg>\n' + diagram).at(-1).kind, 'source');
  assert.equal(answerParts(Array(5).fill(diagram).join('\n')).filter(part=>part.kind==='drawing').length,5);
  assert.equal(answerParts(Array(maxVisualBlocks+1).fill(diagram).join('\n')).at(-1).kind,'source');
});
