import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { chatFile, parseNote, requestedDocumentFormat } from '../src/lib/chatNote.ts';

// Load the pure recovery function without booting the browser-only page imports.
const source = await readFile(new URL('../src/pages/PlaygroundPage.tsx', import.meta.url), 'utf8');
const page = ts.createSourceFile('PlaygroundPage.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const recovery = page.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'recoverChatFiles');
assert.ok(recovery, 'Chat history recovery is available');
const compiled = ts.transpileModule(recovery.getText(page), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const recoverChatFiles = compileFunction(`${compiled}\nreturn recoverChatFiles;`, [
  'chatFile', 'parseNote', 'requestedDocumentFormat',
])(chatFile, parseNote, requestedDocumentFormat);

const request = { id: 'user', role: 'user', content: '帮我生成 PDF' };
const document = { id: 'answer', role: 'assistant', content: '## Example\n\nThe answer is 42.',
  note: { title: 'Study guide', courseId: 'calculus' } };

test('reopening a structured file respects the saved format over the original request', () => {
  for (const format of ['md', 'docx', 'pdf', undefined]) {
    const saved = { ...document, note: { ...document.note, ...(format ? { format } : {}) } };
    const reopened = recoverChatFiles([request, saved], 'calculus');
    assert.equal(reopened[1], saved);
    assert.equal(reopened[1].note.format, format);
  }
});

test('legacy Markdown resets inherited format and raw file replies still infer the requested format', () => {
  const original = { ...document, note: { ...document.note, format: 'pdf' } };
  const raw = { id: 'raw', role: 'assistant', content: '<hifi-file>\n# Next guide\n\nThe next example.\n</hifi-file>' };
  const askAgain = { id: 'another-user', role: 'user', content: '补上一个例子' };
  const afterMarkdown = recoverChatFiles([request, original, askAgain, document, askAgain, raw], 'calculus');
  assert.equal(afterMarkdown[3], document);
  assert.equal(afterMarkdown[5].note.format, 'md');
  assert.equal(recoverChatFiles([request, raw], 'calculus')[1].note.format, 'pdf');
  assert.equal(recoverChatFiles([request, original, askAgain, raw], 'calculus')[3].note.format, 'pdf');
});
