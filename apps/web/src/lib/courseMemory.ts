import { courses, migrateCourseId } from '@hfi/shared';

const courseIds = new Set(courses.map(course => course.id));

export function knownCourse(id?: string | null, program?: 3 | 4 | '') {
  if (id) id = migrateCourseId(id, program);
  return id && courseIds.has(id) ? id : '';
}

function selectionKey(user: string) {
  return `hfi-study:v1:${encodeURIComponent(user)}:selected`;
}

export function lastCourse(user?: string, program?: 3 | 4 | '') {
  try {
    return user ? knownCourse(localStorage.getItem(selectionKey(user)), program) : '';
  } catch { return ''; }
}

export function rememberCourse(user: string | undefined, id: string) {
  if (!user) return false;
  try {
    const key = selectionKey(user);
    const value = knownCourse(id);
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    return true;
  } catch { return false; }
}
