import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatFile, chatRequestMessage, documentName, fileGuidance, markdownName, markdownSource, notePreview, parseNote, requestedDocumentFormat } from '../src/lib/chatNote.ts';
import { answerParts } from '../src/lib/chatDiagram.ts';
import { readChatReply } from '../src/lib/chatReply.ts';

test('the Markdown attachment round-trips headings, math and fenced code without a duplicate title', () => {
  const doc = { title: '积分和代码', body: '## 例题\n\n\\(x^2\\)\n\n```js\nx ** 2\n```' };
  const source = markdownSource(doc);
  assert.deepEqual(parseNote(source), doc);
  assert.deepEqual(parseNote('```markdown\n' + source.replaceAll('\n', '\r\n') + '```'), doc);
  assert.deepEqual(parseNote('```md\n' + source + '```'), doc);
  assert.equal(markdownName(' ./.a\\b? <>.md'), 'a b.md');
  assert.equal(markdownName('...\u202e/'), 'HiFive.md');
});

test('a refusal, empty output or title alone cannot become a note', () => {
  for (const text of ['', '   ', 'Sorry.', '# Title', '# \n\nno title', '## Section\ntext', '# Title\n\n']) {
    assert.equal(parseNote(text), undefined);
  }
  const long = '文'.repeat(6001);
  assert.equal(parseNote('# Notes\n' + long).body, long);
});

const svg = '<svg viewBox="0 0 400 280">\n<title>斜率</title>\n<path d="M10 90 L80 20" stroke="#222" />\n</svg>';
const doc = { title: '斜率', body: `## 几何意义\n\n\`\`\`svg\n${svg}\n\`\`\`\n\n\\(k=1\\)` };
const reply = `<hifi-file>\n${markdownSource(doc)}</hifi-file>`;

test('ordinary requests and revisions use the same chat prompt without revealing private metadata', () => {
  assert.match(fileGuidance, /summarize.*Markdown/);
  assert.match(fileGuidance, /<hifi-file>[\s\S]*<\/hifi-file>/);
  assert.match(fileGuidance, /Only the student.*confirm publication/);
  const ordinary = { role: 'user', content: '帮我总结一下今天学的内容' };
  assert.deepEqual(chatRequestMessage(ordinary), ordinary);
  const withFile = chatRequestMessage({ ...ordinary, attachment: { name: 'private.txt', text: '材料' } });
  assert.deepEqual(JSON.parse(withFile.content), { request: ordinary.content, attachment: '材料' });
  assert.equal(withFile.role, 'user');
  assert.deepEqual(chatRequestMessage({
    role: 'assistant', content: doc.body, meta: 'private',
    note: { title: doc.title, courseId: 'private', publishedId: 'private' },
  }), { role: 'assistant', content: reply });
});

test('only complete file replies become documents, including when a relay appends sources', () => {
  assert.deepEqual(chatFile(reply), doc);
  assert.deepEqual(chatFile(' \r\n' + reply.replaceAll('\n', '\r\n') + '\n'), doc);
  assert.deepEqual(chatFile(reply + '\n<sources>[Private](mem://source)</sources>'), doc);
  for (const text of [markdownSource(doc), '```md\n' + markdownSource(doc) + '```', '```xml\n' + reply + '\n```',
    '解释 <hifi-file> 标签', 'x < y', svg, '']) {
    assert.equal(chatFile(text), undefined);
    if (text) assert.equal(chatFile(text, true), undefined);
  }
  for (const text of ['<hifi-fil', '<hifi-file>', '<hifi-file>\n# 缺正文\n</hifi-file>', reply.slice(0, -1),
    reply + 'extra', reply + reply, '<hifi-file>' + reply + '</hifi-file>']) {
    assert.equal(chatFile(text), 'incomplete');
  }
});

test('file envelopes tolerate relay introductions and inline headings without exposing protocol tags', () => {
  const introduced = '我按之前的规划把题目整理好了。\n\n<hifi-file> # 斜率\n\n' + doc.body + '\n</hifi-file>';
  assert.deepEqual(chatFile(introduced), doc);
  assert.equal(chatFile(introduced, true), 'pending');
  assert.deepEqual(chatFile('文档如下：\r\n' + reply.replaceAll('\n', '\r\n')), doc);
  for (const format of ['pdf', 'docx']) {
    for (const open of [`<hifi-file format="${format}">`, `<hifi-file format='${format}'>`, `<hifi-file format=${format}>`]) {
      assert.deepEqual(chatFile('已整理。\n' + reply.replace('<hifi-file>', open)), { ...doc, format });
      assert.equal(chatFile('已整理。\n' + reply.replace('<hifi-file>', open), true), 'pending');
    }
    assert.equal(chatRequestMessage({ role: 'assistant', content: doc.body,
      note: { title: doc.title, courseId: 'private', publishedId: 'private', format } }).content,
    reply.replace('<hifi-file>', `<hifi-file format="${format}">`));
  }
  assert.deepEqual(chatFile(reply.replace('<hifi-file>', '<hifi-file format="md">')), doc);
  for (const bad of ['<hifi-file format="html">', '<hifi-file format="pdf"', '<hifi-file> # Title\n\nbody']) {
    assert.equal(chatFile('我整理好了。\n' + bad), 'incomplete');
    assert.equal(chatFile('我整理好了。\n' + bad, true), 'pending');
  }
});

test('protocol-looking Markdown and code examples stay literal, while partial replies never become files', () => {
  for (const text of ['Explain `<hifi-file>`.', '说明\n\n普通文字', '使用 <hifi-file> # Title\nbody\n</hifi-file>',
    '示例\n```xml\n' + reply + '\n```', '    ' + reply.replaceAll('\n', '\n    '),
    '说明\n~~~markdown\n' + reply + '\n~~~']) {
    assert.equal(chatFile(text), undefined);
    assert.equal(chatFile(text, true), undefined);
  }
  const codeDoc = { title: 'Protocol example', body: '```xml\n<hifi-file>\n# Example\ntext\n</hifi-file>\n```\n\nA literal `</hifi-file>` tag example.\n\n    <hifi-file>' };
  const protocol = '<hifi-file>\n' + markdownSource(codeDoc) + '</hifi-file>';
  assert.deepEqual(chatFile(protocol), codeDoc);
  assert.deepEqual(chatFile(protocol.replace(/^<hifi-file>/, '<HIFI-FILE>').replace(/<\/hifi-file>$/, '</HIFI-FILE>')), codeDoc);
  assert.equal(chatFile(protocol.slice(0, -12)), 'incomplete');
  assert.equal(chatFile('<hifi-file>\n# Title\nbody\n<hifi-file>\nother\n</hifi-file>'), 'incomplete');
  for (let i = 1; i < '<hifi-file format="pdf">'.length; i++) {
    assert.equal(chatFile('说明\n<hifi-file format="pdf">'.slice(0, 3 + i), true), 'pending');
  }
});

test('an explicit file request may recover a whole fenced envelope, never a truncated wrapper', () => {
  const pdf = reply.replace('<hifi-file>', '<hifi-file format="pdf">');
  for (const fence of ['```xml', '```markdown', '~~~md', '````XML']) {
    const marker = fence.match(/^[`~]+/)[0];
    const wrapped = fence + '\n' + pdf + '\n' + marker;
    assert.equal(chatFile(wrapped), undefined);
    assert.equal(chatFile(wrapped, true), undefined);
    assert.deepEqual(chatFile(wrapped, false, true), { ...doc, format: 'pdf' });
    assert.equal(chatFile(wrapped, true, true), 'pending');
    assert.equal(chatFile(fence + '\n' + pdf, false, true), 'incomplete');
    assert.equal(chatFile(fence + '\n' + pdf.slice(0, -12), false, true), 'incomplete');
    const prefix = fence + '\n';
    for (let i = 1; i <= pdf.length; i++) {
      assert.equal(chatFile(prefix + pdf.slice(0, i), true, true), 'pending');
    }
  }
  assert.equal(chatFile('````xml\n' + pdf + '\n```', false, true), 'incomplete');
  assert.equal(chatFile('```js\n' + pdf + '\n```', false, true), undefined);
  assert.equal(chatFile('```xml\n# Ordinary code example\nbody\n```', false, true), undefined);
});

test('requested output formats distinguish document requests from study questions and unsafe names', () => {
  for (const request of ['你能出一个pdf吗', '把刚才的题目导出成 PDF', 'Generate a PDF please.', 'PDF', '做成pdf，不要docx']) {
    assert.equal(requestedDocumentFormat(request), 'pdf', request);
  }
  for (const request of ['请生成 Word 文档', '帮我生成Word', '整理成 docx', 'Convert this PDF to Word', 'DOCX please', 'docx']) {
    assert.equal(requestedDocumentFormat(request), 'docx', request);
  }
  for (const request of ['输出 Markdown', '保存为 md 文件', 'markdown']) {
    assert.equal(requestedDocumentFormat(request), 'md', request);
  }
  for (const request of ['什么是 PDF？', 'Explain what a PDF is.', 'Write a word problem about limits.', '生成三道题\n```txt\npdf\n```']) {
    assert.equal(requestedDocumentFormat(request), undefined, request);
  }
  assert.equal(documentName(' ../\u202e积分.docx', 'pdf'), '积分.pdf');
  assert.equal(documentName('  ... ', 'docx'), 'HiFive.docx');
  assert.equal(documentName('讲义.pdf', 'docx'), '讲义.docx');
});

test('streamed file protocol is held until the relay finishes and no partial document is usable', async () => {
  const stream = Array.from(reply, content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`).join('');
  const response = new Response(stream + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  const chunks = [];
  const output = await readChatReply(response, new AbortController().signal, text => chunks.push(chatFile(text, true)));
  for (let i = 1; i <= reply.length; i++) assert.equal(chatFile(reply.slice(0, i), true), 'pending');
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(chunk => chunk === 'pending'));
  assert.deepEqual(chatFile(output), doc);
});

test('document previews send fenced SVG through the restricted diagram path without altering code samples', () => {
  const parts = answerParts(notePreview(doc.body));
  assert.deepEqual(parts.map(part => part.kind), ['markdown', 'drawing', 'markdown']);
  assert.equal(parts[1].text, svg);
  const fenced = '```svg\n' + svg + '\n```';
  for (const text of ['````markdown\n' + fenced + '\n````', '```xml\n' + svg + '\n```',
    '```svg\n' + svg, '```svg\n<svg>\n```', '```svg\nnot svg\n```', svg]) {
    assert.equal(notePreview(text), text);
  }
  assert.equal(answerParts(notePreview(`~~~SVG\n${svg}\n~~~`)).filter(part => part.kind === 'drawing').length, 1);
  assert.equal(chatFile(reply).body, doc.body);
});
