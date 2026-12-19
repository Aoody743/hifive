import { courses, grades, migrateCourseId, type Course, type Grade } from '@hfi/shared';

export type CoursePlan = {
  grade: Grade | '';
  program: 3 | 4 | '';
  courseIds: string[];
};

export function offered(course: Course, { grade, program }: Pick<CoursePlan, 'grade' | 'program'>) {
  if (!grade || !course.grades.includes(grade)) return false;
  if (grade === 'Y10' && course.y10Program) return program === course.y10Program;
  // HFI's Y10 AP electives are for students continuing from Y9.
  return grade !== 'Y10' || program === 4 || course.group !== 'ap';
}

export function normalizePlan(value?: (Partial<CoursePlan> & { electives?: string[] }) | null): CoursePlan {
  const grade = grades.find(year => year === value?.grade) ?? '';
  const program = grade === 'Y9' ? 4 :
    grade === 'Y10' && (value?.program === 3 || value?.program === 4) ? value.program : '';
  // Older accounts only chose AP and language electives. Keep those choices
  // for confirmation, never turn the old grade filter into an enrolment.
  const legacy = !Array.isArray(value?.courseIds);
  const ids = legacy ? value?.electives : value?.courseIds;
  const selected = new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string').map(id => migrateCourseId(id, grade === 'Y10' ? program : '')) : []);
  const courseIds = courses.filter(c => selected.has(c.id)
    && (!legacy || c.group === 'ap' || c.group === 'languages')
    && (!grade || (grade === 'Y10' && !program ? c.grades.includes(grade) : offered(c, { grade, program })))).map(c => c.id);
  return { grade, program, courseIds };
}

export function needsOnboarding(plan: CoursePlan) {
  return !plan.grade || (plan.grade === 'Y10' && !plan.program) || !plan.courseIds.length;
}

export function inPlan(course: Course, plan: CoursePlan) {
  return offered(course, plan) && plan.courseIds.includes(course.id);
}
