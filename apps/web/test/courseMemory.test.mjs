import { test } from 'node:test';
import assert from 'node:assert/strict';
import { courses, courseSubjects, grades, matchesCourse } from '@hfi/shared';
import { knownCourse, lastCourse, rememberCourse } from '../src/lib/courseMemory.ts';
import { inPlan, needsOnboarding, normalizePlan, offered } from '../src/lib/coursePlan.ts';

test('every catalog course has bilingual homepage examples even without official materials', () => {
  for (const course of courses) {
    for (const locale of ['zh', 'en']) {
      const { question, answer, file } = course.example[locale];
      for (const value of [question, answer, ...(file ? [file.name, file.title, file.source, file.publisher] : [])]) {
        assert.match(value, /\S/, `${course.id} (${locale})`);
      }
    }
  }
});

test('grade views share AP course identities and keep year-specific classes separate', () => {
  const ap = courses.filter(c => c.group === 'ap');
  assert.deepEqual(courseSubjects.map(s => s.id), ['english', 'math', 'science', 'society', 'other']);
  assert.equal(new Set(courses.map(c => c.id)).size, courses.length);
  for (const c of courses) {
    assert.ok(courseSubjects.some(s => s.id === c.subject));
    assert.ok(c.grades.length && c.grades.every(grade => grades.includes(grade)));
  }
  assert.deepEqual(courses.find(c => c.id === 'y9-math').grades, ['Y9']);
  assert.deepEqual(courses.find(c => c.id === 'y10-math-4y').grades, ['Y10']);
  assert.deepEqual(ap.find(c => c.id === 'ap-calculus-ab').grades, ['Y11', 'Y12']);
  assert.deepEqual(ap.find(c => c.id === 'ap-seminar').grades, ['Y10', 'Y11']);
  for (const id of ['ap-calculus-bc', 'ap-human-geography', 'ap-macroeconomics', 'ap-microeconomics', 'ap-physics-2']) {
    assert.deepEqual(ap.find(c => c.id === id).grades, ['Y10', 'Y11', 'Y12']);
  }
});

test('second language searches include every language elective', () => {
  const languages = courses.filter(c => c.group === 'languages');
  for (const name of ['法语', '德语', '西班牙语', '日语']) {
    const course = languages.find(c => c.zh === name);
    assert.equal(course.subject, 'other');
    assert.deepEqual(course.grades, ['Y10', 'Y11', 'Y12']);
  }
  for (const term of ['二外', '第二外语', 'second foreign language']) {
    assert.ok(languages.every(c => matchesCourse(c, term)));
    assert.equal(matchesCourse(courses.find(c => c.id === 'y9-math'), term), false);
  }
});

test('an empty plan or a grade filter never implies enrolment', () => {
  for (const input of [undefined, null, { grade: 'Y13', electives: 'french' }, { grade: 'Y9' },
    { grade: 'Y10', program: 4 }, { grade: 'Y11', program: 3, courseIds: ['retired', 'y9-math'] }]) {
    const plan = normalizePlan(input);
    assert.ok(needsOnboarding(plan));
    assert.ok(courses.every(c => !inPlan(c, plan)));
  }
});

test('legacy enrolment keeps only explicitly selected AP and language electives for confirmation', () => {
  const electives = ['french', 'ap-seminar', 'ap-calculus-ab', 'ecc', 'retired', 'french', 'ap-calculus-bc'];
  const legacy = normalizePlan({ grade: 'Y10', electives });
  assert.deepEqual(legacy, { grade: 'Y10', program: '', courseIds: ['ap-calculus-bc', 'ap-seminar', 'french'] });
  assert.ok(needsOnboarding(legacy));
  assert.deepEqual(normalizePlan({ electives }).courseIds, ['ap-calculus-ab', 'ap-calculus-bc', 'ap-seminar', 'french']);
  assert.deepEqual(normalizePlan({ electives, courseIds: [] }).courseIds, []);
});

test('Y9 starts the four-year program and Y10 AP courses are available to continuing students', () => {
  assert.equal(normalizePlan({ grade: 'Y9', program: 3 }).program, 4);
  for (const [grade, program] of [['Y9', 4], ['Y10', 3], ['Y10', 4], ['Y11', ''], ['Y12', '']]) {
    const plan = normalizePlan({ grade, program, courseIds: courses.map(c => c.id) });
    const available = courses.filter(c => offered(c, plan));
    assert.deepEqual(plan.courseIds, available.map(c => c.id));
    assert.ok(available.every(c => c.grades.includes(grade)));
    if (grade === 'Y10') assert.equal(plan.courseIds.includes('ap-calculus-bc'), program === 4);
    assert.equal(needsOnboarding(plan), false);
  }
});

test('senior plans ignore old program choices and no longer include Y10 English electives', () => {
  for (const grade of ['Y11', 'Y12']) for (const program of [3, 4, undefined]) {
    const plan = normalizePlan({ grade, program, courseIds: ['ecc', 'cp', 'ap-calculus-bc'] });
    assert.deepEqual(plan, { grade, program: '', courseIds: ['ap-calculus-bc'] });
    assert.equal(needsOnboarding(plan), false);
    assert.equal(needsOnboarding(normalizePlan({ grade, program, courseIds: ['ecc'] })), true);
  }
});

test('school courses, languages and AP are individually selected and filtered on grade changes', () => {
  const choices = ['ap-calculus-bc', 'y10-math-4y', 'french'];
  const plan = normalizePlan({ grade: 'Y10', program: 4, courseIds: [...choices, 'y10-math-4y', 'y9-math', 'retired'] });
  assert.deepEqual(plan.courseIds, choices);
  assert.deepEqual(courses.filter(c => inPlan(c, plan)).map(c => c.id), choices);
  assert.deepEqual(normalizePlan({ ...plan, program: 3 }).courseIds, ['french']);
  assert.deepEqual(normalizePlan({ ...plan, grade: 'Y11' }).courseIds, ['ap-calculus-bc', 'french']);
  assert.deepEqual(normalizePlan({ ...plan, grade: 'Y9' }).courseIds, []);
});

test('the browser remembers only course selection and leaves old private notes untouched', () => {
  const oldKey = 'hfi-study:v1:a:ap-microeconomics';
  const data = new Map([[oldKey, 'private']]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key),
  } });
  try {
    const micro = 'ap-microeconomics';
    const calc = 'ap-calculus-ab';
    assert.equal(rememberCourse('a', micro), true);
    assert.equal(lastCourse('a'), micro);
    assert.equal(lastCourse('b'), '');
    rememberCourse('a', calc);
    assert.equal(rememberCourse(undefined, calc), false);
    assert.equal(lastCourse('a'), calc);
    rememberCourse('a', '');
    assert.equal(lastCourse('a'), '');
    assert.deepEqual([...data], [[oldKey, 'private']]);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});

test('only courses from the current catalog can be selected', () => {
  assert.equal(knownCourse('ap-physics-2-plus'), 'ap-physics-2');
  for (const { id } of courses) {
    assert.equal(knownCourse(id), id);
  }
  for (const id of ['', 'retired', undefined]) {
    assert.equal(knownCourse(id), '');
  }
});

test('personal plans keep only English electives for the selected program', () => {
  const courseIds = ['y9-eap', 'y10-eap', 'ecc', 'cp'];
  assert.deepEqual(normalizePlan({ grade: 'Y9', courseIds }).courseIds, ['y9-eap']);
  assert.deepEqual(normalizePlan({ grade: 'Y10', program: 4, courseIds }).courseIds, ['y10-eap']);
  assert.deepEqual(normalizePlan({ grade: 'Y10', program: 3, courseIds }).courseIds, ['cp', 'ecc']);
});

test('legacy plans use the saved program, with no inferred chemistry teacher', () => {
  for (const subject of ['math','physics','chemistry','biology']) {
    assert.deepEqual(normalizePlan({ grade: 'Y9', courseIds: [subject + '-1'] }).courseIds, ['y9-' + subject]);
    for (const program of [3, 4]) {
      const id = 'y10-' + subject + '-' + program + 'y';
      const plan = normalizePlan({ grade: 'Y10', program, courseIds: [subject + '-2'] });
      assert.deepEqual(plan.courseIds, [id]);
      assert.equal(courses.find(c => c.id === id).y10Program, program);
    }
  }
  assert.deepEqual(normalizePlan({ grade: 'Y10', program: 3, courseIds: ['critical-perspectives'] }).courseIds, ['cp']);
  assert.deepEqual(normalizePlan({ grade: 'Y11', courseIds: ['ap-chemistry'] }).courseIds, []);
  for (const id of ['ap-chemistry-ken','ap-chemistry-cj','linear-algebra','discrete-mathematics','multivariable-calculus']) {
    assert.deepEqual(courses.find(c => c.id === id).grades, ['Y11', 'Y12']);
  }
});
