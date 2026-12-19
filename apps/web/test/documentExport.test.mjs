import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import JSZip from 'jszip';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { documentBlob, documentTree } from '../src/lib/documentExport.ts';
import { equationImage } from '../src/lib/documentMath.ts';

const note = {
  title: 'AP 微积分练习',
  body: String.raw`## 导数与积分

中文正文和 **English**。

1. 求导数。
2. 检查答案。

- [x] 已完成
- [ ] 待复习

| 函数 | 答案 |
| --- | --- |
| 平方 | 斜率 |

\(x^2\) 的导数为 \(2x\)。

\[
\int_0^1 x^2\,dx=\frac{1}{3}
\]

\`\`\`js
const x = "<hifi-file>";
\`\`\`

[课程](https://example.org/course)

[不安全](javascript:alert)

![外部图片](https://example.org/private.png)

<script>private()</script>`.replaceAll('\\`', '`'),
};

test('document AST retains structured tables, math and literal code without interpreting model HTML', async () => {
  const tree = await documentTree(note);
  assert.deepEqual(tree.children.filter(node => node.type === 'heading').map(node => node.depth), [1, 2]);
  assert.equal(tree.children.filter(node => node.type === 'table').length, 1);
  assert.equal(tree.children.filter(node => node.type === 'math').length, 1);
  assert.match(JSON.stringify(tree), /inlineMath/);
  const code = tree.children.find(node => node.type === 'code');
  assert.equal(code.value, 'const x = "<hifi-file>";');
  assert.match(tree.children.find(node => node.type === 'html').value, /<script>/);
});

test('MathJax equations are self-contained SVG outlines and reject oversized input', async () => {
  const result = await equationImage(String.raw`\int_0^1 x^2\,dx=\frac{1}{3}`, true);
  assert.ok(result.width > 20 && result.height > 10);
  assert.match(result.svg, /<svg /);
  assert.match(result.svg, /<path /);
  assert.doesNotMatch(result.svg, /<script|https?:\/\/(?!www\.w3\.org)|<image|<use/);
  assert.equal(await equationImage('x'.repeat(8193), false), undefined);
});

test('PDF bytes contain selectable Chinese text, tables and multiple pages using the bundled font', async () => {
  const originalFetch = globalThis.fetch;
  const originalLocation = globalThis.location;
  let requests = 0;
  globalThis.location = { href: 'http://localhost/' };
  globalThis.fetch = async input => {
    assert.equal(String(input), 'http://localhost/fonts/NotoSansSC-Regular.otf');
    requests++;
    return new Response(await readFile(new URL('../public/fonts/NotoSansSC-Regular.otf', import.meta.url)));
  };
  try {
    const pdfNote = { ...note, body: note.body + '\n\n' + Array(60).fill('额外练习：解释微积分基本定理。').join('\n\n') };
    const first = documentBlob(pdfNote, 'pdf');
    assert.equal(documentBlob(pdfNote, 'pdf'), first);
    const blob = await first;
    assert.equal(blob.type, 'application/pdf');
    assert.equal(await blob.slice(0, 5).text(), '%PDF-');
    const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
    const pdf = await task.promise;
    assert.ok(pdf.numPages > 1);
    const page = await pdf.getPage(1);
    const content = (await page.getTextContent()).items.map(item => item.str ?? '').join(' ');
    assert.match(content, /AP 微积分练习/);
    assert.match(content, /中文正文和/);
    assert.match(content, /English/);
    assert.match(content, /求导数/);
    assert.match(content, /\[x\] 已完成/);
    assert.match(content, /\[ \] 待复习/);
    assert.equal(requests, 1);
    await task.destroy();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalLocation === undefined) delete globalThis.location;
    else globalThis.location = originalLocation;
  }
});

test('PDF inline equations share a baseline with selectable surrounding Chinese text and wrap long paragraphs', async () => {
  const originalFetch = globalThis.fetch;
  const originalLocation = globalThis.location;
  globalThis.location = { href: 'http://localhost/' };
  globalThis.fetch = async input => {
    assert.equal(String(input), 'http://localhost/fonts/NotoSansSC-Regular.otf');
    return new Response(await readFile(new URL('../public/fonts/NotoSansSC-Regular.otf', import.meta.url)));
  };
  try {
    const blob = await documentBlob({ title: '公式排版', body: String.raw`设函数 \(f(x)=x^2\)，在区间 \([-2,2]\) 上求导。

**行内分数 \(\frac{1}{2}\)** 也保留在同一行。

` + '这段较长的中文用于检查包含公式的段落自然换行。'.repeat(15) + String.raw`\(\int_0^1x^2dx=\frac13\)。` }, 'pdf');
    const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
    const pdf = await task.promise;
    const items = (await (await pdf.getPage(1)).getTextContent()).items.filter(item => 'str' in item && item.str.trim());
    const left = items.find(item => item.str.includes('设'));
    const right = items.find(item => item.str.includes('求导'));
    assert.ok(left && right);
    assert.ok(Math.abs(left.transform[5] - right.transform[5]) < .01, 'inline equations must not split one short sentence into paragraphs');
    assert.ok(right.transform[4] > left.transform[4]);
    assert.ok(new Set(items.map(item => Math.round(item.transform[5]))).size > 5, 'long math paragraphs wrap to several text lines');
    await task.destroy();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalLocation === undefined) delete globalThis.location;
    else globalThis.location = originalLocation;
  }
});

test('DOCX is a real editable Word package with styled headings, lists, tables and only safe link relationships', async () => {
  // Browser checks cover equation rasterization; this test exercises portable OOXML structure.
  const withoutMath = { ...note, body: note.body.replaceAll(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g, '公式') };
  const blob = await documentBlob(withoutMath, 'docx');
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.deepEqual([...new Uint8Array(await blob.slice(0, 4).arrayBuffer())], [80, 75, 3, 4]);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const xml = await zip.file('word/document.xml').async('string');
  assert.match(xml, /AP 微积分练习/);
  assert.match(xml, /w:pStyle w:val="Heading1"/);
  assert.match(xml, /<w:tbl>/);
  assert.match(xml, /1\. /);
  assert.match(xml, /&lt;script&gt;private\(\)&lt;\/script&gt;/);
  const relationships = await zip.file('word/_rels/document.xml.rels').async('string');
  assert.match(relationships, /https:\/\/example.org\/course/);
  assert.doesNotMatch(relationships, /javascript:|private\.png/);
});

test('Markdown exports retain original source and no binary generation is needed', async () => {
  const blob = await documentBlob(note, 'md');
  assert.equal(blob.type, 'text/markdown;charset=utf-8');
  assert.equal(await blob.text(), `# ${note.title}\n\n${note.body}\n`);
});
