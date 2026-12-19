import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const base = resolve(import.meta.dirname, '..');
const library = resolve(base, '../../course-library');
const line = length => z.string().trim().min(1).max(length).regex(/^[^\p{Cc}\p{Cf}]+$/u);
const example = z.object({ question: line(240), answer: line(640) }).strict();
const material = z.object({
  file: line(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(zh|en))?\.(md|txt)$/),
  publisher: line(120),
  source: line(1024).refine(value => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Include a public HTTPS source from the issuing institution'),
}).strict();

const metadata = z.object({
  materials: z.array(material).max(16).default([]),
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
  const children = entries(dir);
  const expected = ['course.json', 'prompt.en.md', 'prompt.zh.md'];
  check(children.filter(item => item !== 'files').join('|') === expected.join('|'), id, 'Expected ' + expected.join(', ') + ' and optional files/');
  const { order, example, materials, ...fields } = metadata.parse(JSON.parse(read(join(dir, 'course.json'), 16384)));
  const preset = { zh: read(join(dir, 'prompt.zh.md'), 4096), en: read(join(dir, 'prompt.en.md'), 4096) };
  const names = children.includes('files') ? entries(join(dir, 'files')) : [];
  const declared = new Map(materials.map(item => [item.file, item]));
  check(declared.size === materials.length, dir, 'Duplicate file in materials');
  for (const name of declared.keys()) check(names.includes(name), name, 'Missing file under files/');
  const files = names.map(name => {
    const info = declared.get(name);
    check(info, name, 'Unlisted file. Include file, publisher and source in course.json materials');
    const { publisher, source } = info;
    const language = name.match(/\.(zh|en)\.(?:md|txt)$/)?.[1];
    const path = join(dir, 'files', name);
    const content = read(path, 12288);
    const [first, ...rest] = content.split('\n');
    const title = first.replace(/^#\s+/, '').trim();
    check(title && title.length <= 100 && rest.join('').trim() && (!name.endsWith('.md') || first.startsWith('# ')),
      path, 'Add a short title on the first line (# Title for Markdown) and a body');
    return { name, title, language, publisher, source, content };
  });
  for (const lang of ['zh', 'en']) {
    const selected = files.filter(f => !f.language || f.language === lang);
    check(selected.reduce((n, f) => n + Buffer.byteLength(f.content), 0) <= 16384, dir, lang + ' materials exceed 16 KiB');
    const paths = new Set(selected.map(file => 'files/' + file.name));
    for (const [, target] of preset[lang].matchAll(/\]\(([^)\n]*)\)/g)) {
      check(paths.has(target), join(dir, 'prompt.' + lang + '.md'),
        'Link to an available file for this language, e.g. files/guide.' + lang + '.md. Got ' + target);
    }
    if (selected.length) {
      const { name, title, publisher, source } = selected[0];
      example[lang].file = { name, title, publisher, source };
    }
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
