import { grades, type Grade, type Subject } from '@hfi/shared';
import {
  BookOpen01Icon, Cancel01Icon, FlaskConicalIcon,
  Layers01Icon, Legal01Icon, PiIcon, Search01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ReactNode } from 'react';
import { t, useLanguage } from '@/lib/locale';
import { PlatformTabs } from './PlatformTabs';
import { PlatformSelect } from './PlatformSelect';
import './course-browser.css';

export type Year = Grade | '';
export type Area = Subject | '';

export function CampusHeading({ title, children, search }: {
  title: string; children: ReactNode; search?: ReactNode;
}) {
  return <header className="campus-heading">
    <h1>{title}</h1>
    {search}
    <div className="campus-actions">{children}</div>
  </header>;
}

export function GradeTabs({ value, change, mine = false }: {
  value: Year | 'mine'; change: (grade: Year | 'mine') => void; mine?: boolean;
}) {
  const en = useLanguage() === 'en';
  return <div className="year-tabs">
    <PlatformTabs<Year | 'mine'> size="md" value={value} onValueChange={change} aria-label={en ? 'Grade' : '年级'}
      options={[...mine ? [{ value: 'mine' as const, label: en ? 'Mine' : '我的' }] : [],
        { value: '', label: en ? 'All' : '全部' }, ...grades.map(g => ({ value: g, label: g }))]} />
  </div>;
}

export function GradeSelect({ value, change }: { value: Year; change: (grade: Year) => void }) {
  const en = useLanguage() === 'en';
  const all = en ? 'All grades' : '全部年级';
  return <PlatformSelect<Year> label={en ? 'Grade' : '年级'} value={value} change={change}
    options={[{ value: '', label: all }, ...grades.map(year => ({ value: year, label: year }))]} />;
}

const subjectGlyphs = {
  english: BookOpen01Icon, math: PiIcon, science: FlaskConicalIcon,
  society: Legal01Icon, other: Layers01Icon,
};

export function SubjectGlyph({ subject, size = 19 }: { subject: Subject; size?: number }) {
  return <HugeiconsIcon icon={subjectGlyphs[subject]} size={size} strokeWidth={1.7} aria-hidden />;
}

export function SubjectMark({ subject }: { subject: Subject }) {
  return <span className="course-mark" data-subject={subject}><SubjectGlyph subject={subject} /></span>;
}

export function SearchField({ label, value, change, submit }: {
  label: string; value: string; change: (value: string) => void; submit?: () => void;
}) {
  return <div className="campus-search">
    <HugeiconsIcon icon={Search01Icon} size={18} aria-hidden />
    <input type="search" aria-label={label} placeholder={label} value={value} maxLength={80}
      onChange={e => change(e.target.value)}
      onKeyDown={e => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || !submit) return;
        e.preventDefault();
        submit();
      }} />
    {value && <button type="button" title={t('清空')} aria-label={t('清空')}
      onClick={event => { event.currentTarget.parentElement?.querySelector('input')?.focus(); change(''); }}>
      <HugeiconsIcon icon={Cancel01Icon} size={15} />
    </button>}
  </div>;
}

