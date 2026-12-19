import { useState } from 'react';
import { courses, courseSubjects, matchesCourse } from '@hfi/shared';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import { courseLibrary } from '@/lib/courseLibrary';
import { t, useLanguage } from '@/lib/locale';
import { SubjectGlyph } from './CourseBrowser';
import { courseName, subjectFor } from './CourseSelect';
import { PlatformInput } from './PlatformInput';
import { PlatformSelect } from './PlatformSelect';
import './directory.css';

export function CourseIcon({ id }: { id: string }) {
  const subject = subjectFor(id);
  return subject && <span className="course-symbol" data-subject={subject}>
    <SubjectGlyph subject={subject} />
  </span>;
}

const featured = ['y10-physics-4y', 'ap-microeconomics', 'ap-computer-science-a', 'ap-calculus-bc', 'y9-english-literature', 'ap-world-history', 'ap-chemistry-ken', 'ap-chemistry-cj', 'y11-chinese-literature'];
const ranked = [...courses].sort((a, b) => {
  const rank = (id: string) => featured.includes(id) ? featured.indexOf(id) : featured.length;
  return rank(a.id) - rank(b.id);
});

export function CourseDirectory({ selected, choose }: { selected?: string; choose: (id: string) => void }) {
  const en = useLanguage() === 'en';
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  function results(area: string, search: string) {
    return ranked.filter(c => (!area || c.subject === area) && matchesCourse(c, search));
  }
  const filtered = results(subject, query);
  function filter(area: string, search: string) {
    setSubject(area);
    setQuery(search);
    if (selected) {
      const next = results(area, search);
      if (next.length && !next.some(c => c.id === selected)) choose(next[0].id);
    }
  }
  return <div className="course-directory">
    <div className="directory-controls">
      <PlatformInput aria-label={t('搜索课程')} placeholder={en ? 'Search' : t('搜索课程')}
        value={query} onValueChange={value => filter(subject, value)}
        className="!w-full" clearLabel={t('清空')} start={<HugeiconsIcon icon={Search01Icon} size={17} />}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && filtered.length === 1) choose(filtered[0].id); }} />
      <div className="directory-subject">
        <PlatformSelect label={en ? 'Subject' : '学科'} value={subject} change={area => filter(area, query)}
          options={[{ value: '', label: en ? 'All subjects' : '全部学科' },
            ...courseSubjects.map(({id, zh, en: name}) => ({ value: id, label: en ? name : zh }))]} />
      </div>
    </div>
    <div className="directory-list" key={`${subject}:${query}`}>
      {!filtered.length && <p role="status">{en ? 'No matching courses' : '没有符合条件的课程'}</p>}
      {filtered.map(({id}) => <button key={id} data-course={id} aria-pressed={selected ? selected === id : undefined}
        onClick={() => choose(id)}>
        <CourseIcon id={id} />{courseName(id)}<HugeiconsIcon icon={ArrowRight01Icon} size={15} aria-hidden />
      </button>)}
    </div>
    <a className="contribute-course" href={courseLibrary + '/blob/main/CONTRIBUTING.md'} target="_blank" rel="noopener noreferrer">
      {en ? 'Add a course on GitHub' : '在 GitHub 上添加课程'}
    </a>
  </div>;
}
