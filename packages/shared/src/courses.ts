// HFI course map: https://www.gdhfi.com/academics/index.html
export const grades = ['Y9', 'Y10', 'Y11', 'Y12'] as const;
export type Grade = (typeof grades)[number];

export const courseSubjects = [
  { id: 'english', zh: '英语', en: 'English' },
  { id: 'math', zh: '数学', en: 'Math' },
  { id: 'science', zh: '自然科学', en: 'Science' },
  { id: 'society', zh: '社会科学', en: 'Social studies' },
  { id: 'other', zh: '其他', en: 'Other' },
] as const;
export type Subject = (typeof courseSubjects)[number]['id'];

export interface Course {
  id: string;
  zh: string;
  en: string;
  group: 'ap' | 'stem' | 'english' | 'chinese' | 'languages' | 'general';
  subject: Subject;
  grades: readonly Grade[];
  keywords?: string[];
  y10Program?: 3 | 4;
  example: Record<CourseLanguage, { question: string; answer: string; file?: CourseSource }>;
}

export type CourseLanguage = 'zh' | 'en';
export type CourseSource = { name: string; title: string; publisher: string; source: string };
export type CourseFile = CourseSource & { language?: CourseLanguage; content: string };
export type CoursePreset = Record<CourseLanguage, string> & { files: CourseFile[] };
export { courses } from './generated/catalog.js';

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s-]+/g, '');

export function matchesCourse(course: Pick<Course, 'id' | 'zh' | 'en' | 'subject' | 'group' | 'keywords'>, query: string) {
  const term = normalize(query);
  if (!term) return true;
  // Removing the hyphen in Pre-AP otherwise produces a false EAP match.
  if (term === 'eap' && course.id === 'cp') return false;
  const subject = courseSubjects.find(s => s.id === course.subject)!;
  return [course.zh, course.en, course.id, subject.zh, subject.en,
    ...(course.keywords ?? []),
    course.group === 'languages' ? '二外 第二外语 Second foreign language' : '',
  ].some(name => normalize(name).includes(term));
}

// Only translate a split ID when the original program is known. Never infer a teacher.
export function migrateCourseId(id: string, program?: 3 | 4 | '') {
  if (id === 'critical-perspectives') return 'cp';
  if (id === 'ap-physics-2-plus') return 'ap-physics-2';
  const match = /^(math|physics|chemistry|biology)-([12])$/.exec(id);
  if (!match) return id;
  if (match[2] === '1') return 'y9-' + match[1];
  return program ? 'y10-' + match[1] + '-' + program + 'y' : id;
}

// Shared notes lack the author's program. Keep their original scope and labels.
export const legacyCourses: Omit<Course, 'example'>[] = [
  { id: 'math-2', zh: 'Y10 数学', en: 'Y10 Mathematics', group: 'stem', subject: 'math', grades: ['Y10'] },
  { id: 'physics-2', zh: 'Y10 物理', en: 'Y10 Physics', group: 'stem', subject: 'science', grades: ['Y10'] },
  { id: 'chemistry-2', zh: 'Y10 化学', en: 'Y10 Chemistry', group: 'stem', subject: 'science', grades: ['Y10'] },
  { id: 'biology-2', zh: 'Y10 生物', en: 'Y10 Biology', group: 'stem', subject: 'science', grades: ['Y10'] },
  { id: 'ap-chemistry', zh: 'AP 化学', en: 'AP Chemistry', group: 'ap', subject: 'science', grades: ['Y11', 'Y12'] },
];
