import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawScene } from '../src/lib/sceneRuntime.ts';
import { parseWidget, parseScene } from '../src/lib/scene.ts';
import { figureGuidance } from '../src/lib/chatFigure.ts';
import { answerParts } from '../src/lib/chatDiagram.ts';
import { costExample, evidenceExample, processExample, codeExample, drawingExample } from './fixtures/intelligenceExamples.ts';

test('graphical examples change both their visual or evidence state and their feedback', async () => {
  for (const [source, event, expected] of [
    [costExample, { id: 'people', type: 'input', value: 30 }, /180 元/],
    [evidenceExample, { id: 'inference', type: 'click' }, /需要证据支持/],
    [processExample, { id: 'stage-1', type: 'click' }, /水蒸气放出热量/],
    [codeExample, { id: 'direction', type: 'input', value: 'descending' }, /<h3>12<\/h3>/],
  ]) {
    const widget = parseWidget(source);
    assert.ok(widget);
    const before = await drawScene(widget, {});
    const after = await drawScene(widget, event);
    assert.notDeepEqual(after.state, before.state);
    assert.notEqual(after.html, before.html);
    assert.match(after.html, expected);
  }
  const scene = parseScene(drawingExample);
  assert.ok(scene);
  assert.equal((await drawScene(scene, { drag: true, x: 150, y: 120 })).state.area, 12000);
});

test('the model guidance supplies a live graphic with bounded controls', async () => {
  const source = answerParts(figureGuidance).find(part => part.kind === 'interactive' && part.text.includes('"tab":"Scale"')).text;
  const widget = parseWidget(source);
  for (const scale of [1, 5]) {
    const frame = await drawScene(widget, { id: 'scale', type: 'input', value: scale });
    assert.match(frame.html, /<svg/);
    assert.ok(frame.html.includes('width="' + scale * 32 + '"'));
    assert.ok(frame.html.includes('Area = ' + scale * scale));
    assert.match(frame.html, /data-id="scale"/);
  }
});
