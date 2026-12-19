import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLibrary } from '../scripts/courses.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'hifive-catalog-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'courses', 'astronomy');
  cpSync(new URL('../../../course-library/template/', import.meta.url), dir, { recursive: true });
  const path = join(dir, 'course.json');
  const meta = JSON.parse(readFileSync(path, 'utf8'));
  const update = changes => writeFileSync(path, JSON.stringify({ ...meta, ...changes }));
  const files = join(dir, 'files');
  return { root, dir, files, update };
}

const item = { file: 'guide.zh.md', publisher: 'Test fixture', source: 'https://example.org/test' };

test('new courses require no official materials and do not generate substitute documents', t => {
  const { root } = fixture(t);
  const { courses, presets } = readLibrary(root);
  assert.deepEqual(courses.map(c => c.id), ['astronomy']);
  assert.equal(courses[0].example.zh.file, undefined);
  assert.equal(courses[0].example.en.file, undefined);
  assert.deepEqual(presets.astronomy.files, []);
});

test('declared references keep provenance and match only their intended language', t => {
  const { root, files, update } = fixture(t);
  mkdirSync(files);
  writeFileSync(join(files, item.file), '# 测试\n测试正文');
  update({ materials: [item] });
  const { courses, presets } = readLibrary(root);
  assert.equal(courses[0].example.zh.file.source, item.source);
  assert.equal(courses[0].example.en.file, undefined);
  assert.equal(presets.astronomy.files[0].publisher, item.publisher);
  assert.equal(JSON.stringify(courses).includes('测试正文'), false);
  writeFileSync(join(files, 'log.txt'), 'Test\nShared fixture');
  update({ materials: [item, { ...item, file: 'log.txt' }] });
  assert.equal(readLibrary(root).courses[0].example.en.file.name, 'log.txt');
});

test('invalid metadata, undeclared files and missing or unsafe sources stop the build', t => {
  const { root, files, update } = fixture(t);
  for (const changes of [{ grades: ['Y12', 'Y9'] }, { subject: 'unknown' }, { example: { zh: {} } }, { files: '../other' }]) {
    update(changes);
    assert.throws(() => readLibrary(root), /astronomy/);
  }
  update({ materials: [item] });
  assert.throws(() => readLibrary(root), /Missing file/);
  mkdirSync(files);
  writeFileSync(join(files, item.file), '# Test\nTest content');
  for (const materials of [[], [item, item], [{ ...item, publisher: '' }], [{ ...item, source: undefined }],
    [{ ...item, source: 'javascript:alert(1)' }], [{ ...item, source: 'https://user:pass@example.org' }]]) {
    update({ materials });
    assert.throws(() => readLibrary(root), /astronomy/);
  }
});

test('scripts, links, oversized references, empty prompts and reserved IDs are rejected', t => {
  const { root, dir, files, update } = fixture(t);
  mkdirSync(files);
  writeFileSync(join(files, 'run.js'), 'throw new Error()');
  assert.throws(() => readLibrary(root), /run.js/);
  renameSync(join(files, 'run.js'), join(files, item.file));
  update({ materials: [item] });
  writeFileSync(join(files, item.file), '# Big\n' + 'x'.repeat(12288));
  assert.throws(() => readLibrary(root), /12288/);
  writeFileSync(join(dir, 'prompt.zh.md'), '\n ');
  assert.throws(() => readLibrary(root), /prompt.zh.md/);
  writeFileSync(join(dir, 'prompt.zh.md'), '示例');
  writeFileSync(join(files, item.file), '# Test\nTest content');
  symlinkSync(join(dir, 'course.json'), join(files, 'linked.md'));
  update({ materials: [item, { ...item, file: 'linked.md' }] });
  assert.throws(() => readLibrary(root), /linked.md/);
  renameSync(dir, join(root, 'courses', 'constructor'));
  assert.throws(() => readLibrary(root), /course ID/);
});

test('prompt links resolve only to supplied files for the current language', t => {
  const { root, dir, files, update } = fixture(t);
  mkdirSync(files);
  update({ materials: [item] });
  writeFileSync(join(files, item.file), '# Test\nTest content');
  const prompt = join(dir, 'prompt.en.md');
  for (const target of ['files/guide.zh.md', 'files/missing.md', '../other/files/guide.zh.md', 'https://example.org']) {
    writeFileSync(prompt, '[Test](' + target + ')');
    assert.throws(() => readLibrary(root), /Link to an available file/);
  }
  writeFileSync(prompt, 'Test');
  writeFileSync(join(dir, 'prompt.zh.md'), '[测试](files/guide.zh.md)');
  assert.ok(readLibrary(root).presets.astronomy.zh.includes('files/guide.zh.md'));
});
