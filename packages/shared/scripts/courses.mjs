import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const base = resolve(import.meta.dirname, '..');
const library = resolve(base, '../../course-library');
const line = length => z.string().trim().min(1).max(length).regex(/^[^\p{Cc}\p{Cf}]+$/u);
const example = z.object({ question: line(240), answer: line(640) }).strict();
const metadata = z.object({
  zh: line(80), en: line(100),
  subject: z.enum(['english', 'math', 'science', 'society', 'other']),
  group: z.enum(['ap', 'stem', 'english', 'chinese', 'languages', 'general']),
  grades: z.array(z.enum(['Y9', 'Y10', 'Y11', 'Y12'])).min(1).max(4)
    .refine(items => items.every((v, i) => !i || Number(v.slice(1)) > Number(items[i - 1].slice(1))), 'Grades must be unique and ascending'),
  y10Program: z.union([z.literal(3), z.literal(4)]).optional(),
  keywords: z.array(line(50)).max(12).optional(),
  order: z.number().int().min(0).max(99999).optional(),
  example: z.object({ zh: example, en: example }).strict(),
}).strict().refine(c => !c.y10Program || c.grades.includes('Y10'), 'y10Program requires Y10');

function check(condition, path, message) {
  if (!condition) throw new Error(path + ': ' + message);
}

// Never follow links or execute code from the content checkout.
function entries(path) {
  check(lstatSync(path).isDirectory(), path, 'Expected a directory, not a link');
  return readdirSync(path).filter(name => name !== '.DS_Store').sort();
}
function read(path, bytes) {
  const stat = lstatSync(path);
  check(stat.isFile() && stat.size <= bytes, path, 'Expected a regular file up to ' + bytes + ' bytes');
  const content = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)).replaceAll('\r\n', '\n').trim();
  check(content && !/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(content), path, 'Empty file or invalid control characters');
  return content;
}

function readCourse(root, id) {
  check(id.length <= 64 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)
    && !Object.hasOwn(Object.prototype, id) && !['second-language', 'ap-physics-2-plus'].includes(id),
    id, 'Use a unique lowercase course ID with letters, numbers and hyphens');
  const dir = join(root, id);
  const expected = ['course.json', 'files', 'prompt.en.md', 'prompt.zh.md'];
  check(entries(dir).join('|') === expected.join('|'), id, 'Expected only ' + expected.join(', '));
  const { order, example, ...fields } = metadata.parse(JSON.parse(read(join(dir, 'course.json'), 16384)));
  const preset = { zh: read(join(dir, 'prompt.zh.md'), 4096), en: read(join(dir, 'prompt.en.md'), 4096) };
  const names = entries(join(dir, 'files'));
  check(names.length && names.length <= 16, dir, 'Include 1–16 files');
  const files = names.map(name => {
    const match = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.(zh|en))?\.(md|txt)$/.exec(name);
    check(match && name.length <= 80, name, 'Use e.g. guide.zh.md, guide.en.md or notes.txt');
    const path = join(dir, 'files', name);
    const content = read(path, 12288);
    const [first, ...rest] = content.split('\n');
    const title = first.replace(/^#\s+/, '').trim();
    check(title && title.length <= 100 && rest.join('').trim() && (match[3] !== 'md' || first.startsWith('# ')),
      path, 'Add a short title on the first line (# Title for Markdown) and a body');
    return { name, title, language: match[2], content };
  });
  for (const lang of ['zh', 'en']) {
    const selected = files.filter(f => !f.language || f.language === lang);
    check(selected.length, dir, 'Missing materials for ' + lang + ' (or add a language-neutral file)');
    check(selected.reduce((n, f) => n + Buffer.byteLength(f.content), 0) <= 16384, dir, lang + ' materials exceed 16 KiB');
    const { name, title } = selected[0];
    example[lang].file = { name, title };
  }
  return { order: order ?? Infinity, course: { id, ...fields, example }, preset: { ...preset, files } };
}

export function readLibrary(directory) {
  check(lstatSync(directory).isDirectory(), directory, 'Expected a course library directory');
  const root = join(directory, 'courses');
  const ids = entries(root);
  check(ids.length > 0 && ids.length <= 500, root, 'Expected 1–500 courses');
  const items = ids.map(id => {
    try { return readCourse(root, id); }
    catch (error) { throw new Error(id + ': ' + error.message); }
  }).sort((a, b) => a.order - b.order);
  return {
    courses: items.map(item => item.course),
    presets: Object.fromEntries(items.map(item => [item.course.id, item.preset])),
  };
}

function generate({ courses, presets }) {
  const out = join(base, 'src/generated');
  mkdirSync(out, { recursive: true });
  function write(file, type, key, data) {
    const code = '// Generated from course-library. Edit the course, then run npm run courses:build.\n'
      + "import type { " + type + " } from '../courses.js';\n"
      + 'export const ' + key + ' = ' + JSON.stringify(data, null, 2) + ';\n';
    writeFileSync(join(out, file + '.ts'), code);
  }
  write('catalog', 'Course', 'courses: Course[]', courses);
  write('presets', 'CoursePreset', 'coursePresets: Record<string, CoursePreset>', presets);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const data = readLibrary(library);
    if (!process.argv.includes('--check')) generate(data);
    console.log('Validated ' + data.courses.length + ' courses and ' +
      Object.values(data.presets).reduce((n, p) => n + p.files.length, 0) + ' reference files.');
  } catch (error) {
    console.error(error.message);
    if (error.code === 'ENOENT') console.error('Initialize the catalog with git submodule update --init -- course-library');
    process.exitCode = 1;
  }
}
