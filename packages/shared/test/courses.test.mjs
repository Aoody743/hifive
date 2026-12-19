import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLibrary } from '../scripts/courses.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'hifive-catalog-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'courses', 'astronomy');
  cpSync(new URL('../../../course-library/template/', import.meta.url), dir, { recursive: true });
  return { root, dir };
}

test('a contributor can add the template under a new ID, including shared text files', t => {
  const { root, dir } = fixture(t);
  writeFileSync(join(dir, 'files', 'log.txt'), 'Observation log\nTimes in UTC\n');
  const { courses, presets } = readLibrary(root);
  assert.deepEqual(courses.map(c => c.id), ['astronomy']);
  assert.equal(courses[0].example.zh.file.name, 'guide.zh.md');
  assert.equal(courses[0].example.en.file.name, 'guide.en.md');
  assert.match(presets.astronomy.zh, /观/);
  assert.deepEqual(presets.astronomy.files.map(file => file.language), ['en', 'zh', undefined]);
  assert.equal(presets.astronomy.files.at(-1).title, 'Observation log');
  assert.equal(JSON.stringify(courses).includes('Times in UTC'), false);
});

test('invalid course metadata and missing language variants stop the build', t => {
  const { root, dir } = fixture(t);
  const path = join(dir, 'course.json');
  const course = JSON.parse(readFileSync(path, 'utf8'));
  for (const changes of [{ grades: ['Y12', 'Y9'] }, { subject: 'unknown' }, { example: { zh: {} } }, { files: '../other' }]) {
    writeFileSync(path, JSON.stringify({ ...course, ...changes }));
    assert.throws(() => readLibrary(root), /astronomy/);
  }
  writeFileSync(path, JSON.stringify(course));
  renameSync(join(dir, 'files', 'guide.en.md'), join(dir, 'files', 'extra.zh.md'));
  assert.throws(() => readLibrary(root), /Missing materials for en/);
});

test('scripts, links, oversized references, empty prompts and reserved IDs are rejected', t => {
  const { root, dir } = fixture(t);
  const extra = name => join(dir, 'files', name);
  writeFileSync(extra('run.js'), 'throw new Error()');
  assert.throws(() => readLibrary(root), /run.js/);
  renameSync(extra('run.js'), extra('oversize.md'));
  writeFileSync(extra('oversize.md'), '# Big\n' + 'x'.repeat(12288));
  assert.throws(() => readLibrary(root), /12288/);
  writeFileSync(extra('oversize.md'), '# Note\nText');
  writeFileSync(join(dir, 'prompt.zh.md'), '\n ');
  assert.throws(() => readLibrary(root), /prompt.zh.md/);
  writeFileSync(join(dir, 'prompt.zh.md'), '示例');
  symlinkSync(join(dir, 'course.json'), extra('linked.md'));
  assert.throws(() => readLibrary(root), /linked.md/);
  renameSync(dir, join(root, 'courses', 'constructor'));
  assert.throws(() => readLibrary(root), /course ID/);
});
