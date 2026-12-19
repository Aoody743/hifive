import { legacyCourses, courses, courseSubjects, matchesCourse, type Course, type Grade, type Subject } from '@hfi/shared';
import { knownCourse } from '@/lib/courseMemory';
import { language, t, useLanguage } from '@/lib/locale';
import { PlatformSelect } from './PlatformSelect';

export const byId = new Map(courses.map(course => [course.id, course]));
export const catalog = [...courses].sort((a, b) =>
  Number(a.group === 'ap') - Number(b.group === 'ap')
  || (a.group === 'ap' ? 0 : a.grades[0].localeCompare(b.grades[0], 'en', { numeric: true })));

export function subjectFor(id: string) {
  return id === 'second-language' ? 'other' : byId.get(knownCourse(id))?.subject ?? legacyCourses.find(c => c.id === id)?.subject;
}

export function inScope(c: Course, grade: Grade | '', subject: Subject | '') {
  return (!grade || c.grades.includes(grade)) && (!subject || c.subject === subject);
}

// Keep the original subject on saved notes without assigning a grade retroactively.
const retiredCourses = new Map([
  ['second-language', { zh: '第二外语', en: 'Second foreign language' }],
  ['chinese-literature', { zh: '中国文学通鉴', en: 'Survey of Chinese Literature' }],
  ['classical-chinese', { zh: '中国古代文学', en: 'Classical Chinese Literature' }],
  ['modern-chinese', { zh: '中国现当代文学', en: 'Modern Chinese Literature' }],
  ['world-literature', { zh: '比较文学与世界文学', en: 'Comparative & World Literature' }],
  ['linear-algebra', { zh: '线性代数', en: 'Linear Algebra' }],
]);

export function courseName(id: string) {
  const course = byId.get(knownCourse(id)) ?? legacyCourses.find(c => c.id === id) ?? retiredCourses.get(id);
  if (course) return language === 'en' ? course.en : course.zh;
  // Retired subjects remain readable on saved notes without becoming selectable.
  return id.split('-').map(word => /^(ap|esl|ecc|ela|eap|pe|sat|toefl|ielts)$/.test(word)
    ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

export function CourseSelect({ value, onChange, required, disabled, options = catalog, counts }: {
  value: string; onChange: (value: string) => void; required?: boolean; disabled?: boolean;
  options?: Course[]; counts?: Record<string, number>;
}) {
  const english = useLanguage() === 'en';
  const groups = courseSubjects.map(({ id, zh, en }) => ({
    group: english ? en : zh,
    options: options.filter(c => c.subject === id).map(c => ({
      value: c.id, label: courseName(c.id), count: counts?.[c.id],
    })),
  })).filter(group => group.options.length);
  return <PlatformSelect label={t('课程')} disabled={disabled} value={value} change={onChange}
    placeholder={t('选择课程')} options={required ? groups : [{ value: '', label: t('全部课程') }, ...groups]}
    search={{ label: t('搜索课程'), filter: (item, term) => {
      const course = byId.get(item.value);
      return course ? matchesCourse(course, term) : !term.trim();
    } }} />;
}
