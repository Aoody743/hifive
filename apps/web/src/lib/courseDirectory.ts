import { courseSubjects, type Course, type Subject } from '@hfi/shared';

export type CourseFamily = {
  id: string;
  subject: Subject;
  zh: string;
  en: string;
  variants: Course[];
};

function shortName(course: Course, name: string) {
  const prefix = course.group === 'ap' ? 'AP ' : `${course.grades[0]} `;
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

// Group only individual year editions. Shared courses retain their own identities.
export function courseDirectory(courses: Course[]) {
  const school = new Map<string, CourseFamily>();
  const languages: CourseFamily[] = [];
  const ap: CourseFamily[] = [];
  const counts: Partial<Record<Subject, number>> = {};
  for (const c of courses) {
    const zh = shortName(c, c.zh);
    const en = shortName(c, c.en);
    const id = c.grades.length === 1 && c.en.startsWith(`${c.grades[0]} `) ? `${c.subject}:${en}` : c.id;
    const family = school.get(id);
    if (family) {
      family.variants.push(c);
      continue;
    }
    const entry = { id, subject: c.subject, zh, en, variants: [c] };
    counts[c.subject] = (counts[c.subject] ?? 0) + 1;
    if (c.group === 'ap') ap.push(entry);
    else if (c.group === 'languages') languages.push(entry);
    else school.set(id, entry);
  }
  return {
    counts, school: [...school.values()], languages,
    ap: courseSubjects.flatMap(s => ap.filter(c => c.subject === s.id)),
  };
}
