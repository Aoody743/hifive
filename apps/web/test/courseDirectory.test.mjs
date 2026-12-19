import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courses, grades, matchesCourse } from '@hfi/shared';
import { courseDirectory } from '../src/lib/courseDirectory.ts';
import { inPlan, offered } from '../src/lib/coursePlan.ts';

test('the directory groups year editions without merging AP classes or losing course IDs', () => {
  const { school, ap, languages, counts } = courseDirectory(courses);
  const entries = [...school, ...ap, ...languages];
  for (const [group, families] of [['ap', ap], ['languages', languages]]) {
    assert.ok(families.every(c => c.variants.length === 1));
    assert.deepEqual(families.map(c => c.variants[0].id).sort(), courses.filter(c => c.group === group).map(c => c.id).sort());
  }
  assert.deepEqual(entries.flatMap(c => c.variants.map(v => v.id)).sort(), courses.map(c => c.id).sort());
  for (const [name, ids] of [
    ['数学', ['math-1', 'math-2']],
    ['化学', ['chemistry-1', 'chemistry-2']],
    ['中国文学', grades.map(grade => `${grade.toLowerCase()}-chinese-literature`)],
  ]) {
    assert.ok(school.some(c => c.zh === name && ids.every(id => c.variants.some(v => v.id === id))), name);
  }
  assert.equal(ap.find(c => c.id === 'ap-chemistry').zh, '化学');
  assert.equal(ap.find(c => c.id === 'ap-chemistry').en, 'Chemistry');
  for (const subject of new Set(entries.map(c => c.subject))) {
    assert.equal(entries.filter(c => c.subject === subject).length, counts[subject]);
  }
});

test('selecting a grade leaves only direct entries for eligible courses', () => {
  for (const year of grades) {
    const eligible = courses.filter(c => c.grades.includes(year));
    const { school, ap, languages } = courseDirectory(eligible);
    const entries = [...school, ...ap, ...languages];
    assert.deepEqual(entries.map(c => c.variants[0].id).sort(), eligible.map(c => c.id).sort(), year);
    assert.ok(entries.every(c => c.variants.length === 1 && c.variants[0].grades.includes(year)));
    assert.equal(ap.some(c => c.id === 'ap-seminar'), year === 'Y10' || year === 'Y11');
    for (const id of ['critical-perspectives', 'ecc']) {
      assert.equal(school.some(c => c.variants.some(v => v.id === id)), year === 'Y10');
    }
  }
});

test('a community course is searchable, grouped and selectable without a dedicated course ID rule', () => {
  const course = {
    id: 'urban-design', zh: '城市设计', en: 'Urban Design', group: 'general',
    subject: 'other', grades: ['Y10', 'Y11'], keywords: ['公共空间'], y10Program: 3,
  };
  for (const term of ['城市', 'urban-design', 'Urban Design', '公共空间']) {
    assert.ok(matchesCourse(course, term));
  }
  const directory = courseDirectory([course]);
  assert.deepEqual(directory.school.map(c => c.variants), [[course]]);
  assert.deepEqual(directory.counts, { other: 1 });
  const plan = { grade: 'Y10', program: 3, courseIds: [course.id] };
  assert.ok(inPlan(course, plan));
  assert.equal(inPlan(course, { ...plan, courseIds: [] }), false);
  assert.equal(offered(course, { ...plan, program: 4 }), false);
  assert.ok(offered(course, { grade: 'Y11', program: '' }));
  assert.equal(offered(course, { grade: 'Y12', program: '' }), false);
});

test('search and star filters only expose the matching editions', () => {
  for (const [id, term] of [
    ['ap-computer-science-a', 'CSA'], ['ap-computer-science-a', 'Java'],
    ['ap-research', 'AP Capstone'], ['ap-seminar', 'AP Capstone'],
  ]) {
    assert.ok(matchesCourse(courses.find(c => c.id === id), term));
  }
  const search = courseDirectory(courses.filter(c => matchesCourse(c, 'Y10 数学')));
  const results = search.school.flatMap(c => c.variants.map(v => v.id));
  assert.ok(results.includes('math-2'));
  assert.ok(!results.includes('math-1'));
  const stars = new Set(['physics-1', 'y10-general-english', 'y11-general-english', 'ap-physics-2']);
  const { school, ap, counts } = courseDirectory(courses.filter(c => stars.has(c.id)));
  assert.deepEqual(counts, { science: 2, english: 1 });
  assert.deepEqual(school.find(c => c.zh === 'General English').variants.map(c => c.grades[0]), ['Y10', 'Y11']);
  assert.equal(ap[0].variants[0].id, 'ap-physics-2');
});

test('English-only course titles match in both locales and keep their course IDs', () => {
  for (const [name, ids] of [
    ['EAP', ['y9-eap', 'y10-eap']],
    ['English 11', ['y11-english-11']],
    ['English 12', ['y12-english-12']],
    ['ECC', ['ecc']],
    ['CP(Pre-AP English)', ['critical-perspectives']],
    ['General English', ['y9-general-english', 'y10-general-english', 'y11-general-english']],
  ]) {
    const results = courses.filter(c => ids.includes(c.id) && matchesCourse(c, name));
    assert.deepEqual(results.map(c => c.id).sort(), ids.toSorted());
    assert.ok(results.every(c => c.zh === c.en && c.subject === 'english'));
    const { school } = courseDirectory(results);
    assert.deepEqual(school.map(c => [c.zh, c.en]), [[name, name]]);
  }
  assert.equal(matchesCourse(courses.find(c => c.id === 'critical-perspectives'), 'EAP'), false);
});
