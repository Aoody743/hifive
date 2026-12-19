// node --import tsx --test apps/web/test/chatDecision.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayReply } from '../src/lib/chatDecision.ts';

const lead = '我没太明白"1"的意思。你是想要我做什么吗?比如:';
const question = '你想让我做什么?';
const options = ['查日程或时间(例如跨时区换算)', '搜索你的文件或知识库', '写一段文字或整理内容', '其他,请直接告诉我'];
const block = ['<decision question="' + question + '">', ...options.map(t => '<option>' + t + '</option>'), '</decision>'].join('\n');
const sample = lead + '\n\n' + block;

test('formats the question and four options without changing surrounding text', () => {
  assert.deepEqual(displayReply(sample), { lead, question, options });
  assert.deepEqual(displayReply(block.replaceAll('\n', '\r\n')), { lead: '', question, options });
});

test('no partial tags appear while the response arrives; incomplete final data stays literal', () => {
  for (let i = 1; i < block.length; i++) {
    assert.equal(displayReply(lead + '\n\n' + block.slice(0, i), true), lead);
    assert.equal(displayReply(block.slice(0, i), true), '');
  }
  assert.equal(displayReply(sample.slice(0, -1)), sample.slice(0, -1));
});

test('leaves Markdown, code, malformed data and untrusted markup as plain text', () => {
  for (const raw of [
    '**Heading**\n\n1. [link](https://example.org)\n2. 1 < 2',
    '```xml\n' + block + '\n```', '~~~xml\n' + block, '`' + block + '`', '    ' + block,
    'Example: ' + block, '<pre>\n' + block + '\n</pre>', '<div>hi</div>',
    block + ' trailing text', block + '\n' + block,
    block.replace('question=', 'onclick="alert(1)" question='),
    block.replace('<option>', '<option id="x">'),
    block.replace(options[0], '<img src="x" onerror="alert(1)">'),
    block.replace(options[1], '  '), block.replace(question, ''),
    block.replace('</option>', ''), '<decision question="x"></decision>',
  ]) assert.equal(displayReply(raw), raw);
});
