import { useLayoutEffect, useRef, useState } from 'react';
import Markdown, { type Components } from 'react-markdown';
import { courseSubjects, matchesCourse, type CourseFile, type CoursePreset } from '@hfi/shared';
import { useQuery } from '@tanstack/react-query';
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowDown01Icon, ArrowRight02Icon, BookOpen01Icon, File02Icon, NoteEditIcon, SlidersHorizontalIcon, Tick02Icon,
} from '@hugeicons/core-free-icons';
import { apiRequest } from '@/lib/api';
import { t, useLanguage } from '@/lib/locale';
import { navigate } from '@/lib/router';
import { courseFolder, courseLibrary } from '@/lib/courseLibrary';
import { inPlan } from '@/lib/coursePlan';
import { usePreferences } from '@/lib/preferences';
import { GradeTabs, SearchField, type Year } from './CourseBrowser';
import { CourseMaterialsEmpty } from './CourseMaterialsEmpty';
import { CourseMark } from './CourseMark';
import { byId, catalog, courseName, inScope } from './CourseSelect';
import { StudyDialog } from './StudyDialog';

export { StudyDialog };

export function CoursePicker({ selected, choose, close, ongoing }: {
  selected: string; choose: (id: string) => void; close: () => void; ongoing: boolean;
}) {
  const en = useLanguage() === 'en';
  const plan = usePreferences();
  const mine = !!(selected && plan.courseIds.length);
  const currentCourse = byId.get(selected);
  const [grade, setGrade] = useState<Year | 'mine'>(
    mine && currentCourse && inPlan(currentCourse, plan) ? 'mine' : '');
  const [query, setQuery] = useState('');
  const options = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = options.current!;
    const current = list.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    if (query || !current) return;
    const subject = current.closest('section')!;
    const observer = new ResizeObserver(() => {
      const throughCurrent = current.offsetTop + current.offsetHeight - subject.offsetTop;
      if (throughCurrent <= list.clientHeight) subject.scrollIntoView({ block: 'start' });
      else current.scrollIntoView({ block: 'center' });
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [selected, grade, query]);
  const matches = catalog.filter(c =>
    (grade === 'mine' ? inPlan(c, plan) : inScope(c, grade, '')) && matchesCourse(c, query));
  return <StudyDialog title={selected ? t('选择课程') : t('全部课程')} close={close} className="picker-dialog">
    <SearchField label={t('搜索课程')} value={query} change={setQuery}
      submit={() => { if (matches.length === 1) choose(matches[0].id); }} />
    <GradeTabs value={grade} change={setGrade} mine={mine} />
    {ongoing && <p>{en ? 'Switching courses starts a new chat.' : '切换课程会开启新对话。'}</p>}
    <div className="study-options" ref={options} key={query + grade}>
      {!matches.length && <p role="status">{t('没有找到课程，试试中文或英文课名。')}</p>}
      {courseSubjects.map(({id, zh, en: name}) => {
        const items = matches.filter(c => c.subject === id);
        return !!items.length && <section key={id}>
          <h3>{en ? name : zh}</h3>
          {items.map(c => <button key={c.id} data-course={c.id} aria-pressed={c.id === selected} onClick={() => choose(c.id)}>
            <CourseMark course={c} size={17} />
            <span className="flex-1">{courseName(c.id)}</span>
            {c.id === selected && <HugeiconsIcon icon={Tick02Icon} size={17} />}
          </button>)}
        </section>;
      })}
    </div>
    <a className="contribute-course" href={courseLibrary + '/blob/main/CONTRIBUTING.md'} target="_blank" rel="noopener noreferrer">
      {en ? 'Add a course on GitHub' : '在 GitHub 上添加课程'}
    </a>
  </StudyDialog>;
}

function Material({ file, id }: { file: CourseFile; id: string }) {
  const en = useLanguage() === 'en';
  const body = file.content.slice(file.content.indexOf('\n') + 1).trim();
  return <details className="preset-file" data-path={'files/' + file.name}>
    <summary>
      <HugeiconsIcon icon={File02Icon} size={18} aria-hidden />{file.title}
      <HugeiconsIcon icon={ArrowDown01Icon} size={16} aria-hidden />
    </summary>
    {file.name.endsWith('.md')
      ? <Markdown skipHtml disallowedElements={['a', 'img']} unwrapDisallowed>{body}</Markdown>
      : <pre>{body}</pre>}
    <a className="material-source" href={file.source} target="_blank" rel="noopener noreferrer">{file.publisher} ↗</a>
    <a download={id + '-' + file.name} href={'data:text/plain;charset=utf-8,' + encodeURIComponent(file.content + '\n')}>
      {en ? 'Download' : '下载'} {file.name}
    </a>
  </details>;
}

const guidanceComponents: Components = {
  h2: ({ children }) => <h4>{children}</h4>,
  a: ({ href, children }) => href?.startsWith('files/') ?
    <button type="button" className="file-reference" onClick={event => {
      const panel = event.currentTarget.closest('.preset-content');
      const file = Array.from(panel?.querySelectorAll<HTMLDetailsElement>('.preset-file') ?? [])
        .find(el => el.dataset.path === href);
      if (!file) return;
      file.open = true;
      file.querySelector('summary')?.focus({ preventScroll: true });
      file.scrollIntoView({ block: 'nearest' });
    }}>{children}</button> : <>{children}</>,
};

function CourseGuidance({ text }: { text: string }) {
  const en = useLanguage() === 'en';
  const sections = text.split(/\n(?=## )/);
  const summary = sections.shift()!.replace(/^## (教学方式|Teaching approach)\n+/, '');
  const render = (source: string) =>
    <Markdown skipHtml disallowedElements={['img']} components={guidanceComponents}>{source}</Markdown>;
  return <div className="course-guidance">
    <div className="preset-text">{render(summary)}</div>
    {!!sections.length && <details>
      <summary>{en ? 'Community prompt' : '查看社区提示词'}
        <HugeiconsIcon icon={ArrowDown01Icon} size={15} aria-hidden />
      </summary>
      {render(sections.join('\n'))}
    </details>}
  </div>;
}

function Preset({ id, close, practice, busy }: {
  id: string; close: () => void; practice: (text: string) => void; busy: boolean;
}) {
  const en = useLanguage() === 'en';
  const course = byId.get(id)!;
  const language = en ? 'en' : 'zh';
  const sample = course.example[language].question;
  const preset = useQuery({
    queryKey: ['course-preset', id],
    queryFn: async ({ signal }) => (await apiRequest<CoursePreset>(
      `/api/v1/playground/courses/${encodeURIComponent(id)}`, { signal, cache: 'no-store' },
    )).data,
  });
  const files = preset.data?.files?.filter(file => (!file.language || file.language === language) && file.source && file.publisher);
  return <StudyDialog className="preset-dialog" title={en ? 'Course preset' : '课程预设'} close={close}>
    <div className="preset-content">
      <div className="preset-heading">
        <CourseMark course={course} size={28} />
        <div><h3>{courseName(id)}</h3><span>{course.grades.join(' · ')}</span></div>
      </div>
      {preset.data ? <CourseGuidance text={preset.data[language]} />
        : preset.isFetching ? <p role="status">{t('正在加载…')}</p>
        : <button onClick={() => void preset.refetch()}>{en ? 'Could not load preset. Retry' : '预设加载失败，点击重试'}</button>}
      {preset.data && (files?.length ? <>
        <h4>{en ? 'Official materials' : '官方资料'}</h4>
        {files.map(file => <Material key={file.name} id={id} file={file} />)}
      </> : <CourseMaterialsEmpty id={id} />)}
      <h4>{en ? 'Practice question' : '练一题'}</h4>
      <button className="practice-prompt" disabled={busy} onClick={() => { close(); practice(sample); }}>
        {sample}<HugeiconsIcon icon={ArrowRight02Icon} size={18} />
      </button>
      <button className="preset-notes" onClick={() => { close(); navigate('/notes', { course: id }); }}>
        <HugeiconsIcon icon={BookOpen01Icon} size={18} />{en ? 'Class notes and files' : '本课笔记与资料'}
        <HugeiconsIcon icon={ArrowRight02Icon} size={17} />
      </button>
      <a className="contribute-course" href={courseFolder(id)} target="_blank" rel="noopener noreferrer">
        {en ? 'Contribute on GitHub' : '在 GitHub 上完善本课'}
      </a>
    </div>
  </StudyDialog>;
}

export function StudyTools({ courseId, busy, ongoing, choose, newChat, practice }: {
  courseId: string; busy: boolean; ongoing: boolean; choose: (id: string) => void;
  newChat: () => void; practice: (text: string) => void;
}) {
  const en = useLanguage() === 'en';
  const [dialog, setDialog] = useState<'course' | 'preset' | ''>('');
  const close = () => setDialog('');
  const course = byId.get(courseId);
  if (!course) return null;
  const name = courseName(courseId);
  return <div className="study-tools">
    <Popover>
      <PopoverTrigger className="study-course" title={name} aria-label={name} disabled={busy}>
        <CourseMark course={course} size={17} />
        <span className="truncate">{name}</span>
        <HugeiconsIcon icon={ArrowDown01Icon} size={15} aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="course-actions" side="top" align="start" sideOffset={8} collisionPadding={12}>
        <PopoverTitle>{name}</PopoverTitle>
        <PopoverClose onClick={() => setDialog('preset')}>
          <HugeiconsIcon icon={SlidersHorizontalIcon} size={17} />{en ? 'Course preset' : '课程预设'}
        </PopoverClose>
        <PopoverClose onClick={() => setDialog('course')}>
          <HugeiconsIcon icon={BookOpen01Icon} size={17} />{en ? 'Switch course' : '切换课程'}
        </PopoverClose>
        {ongoing && <PopoverClose onClick={newChat}>
          <HugeiconsIcon icon={NoteEditIcon} size={17} />{t('新对话')}
        </PopoverClose>}
      </PopoverContent>
    </Popover>
    {dialog === 'course' && <CoursePicker selected={courseId} ongoing={ongoing} close={close}
      choose={id => { close(); if (id !== courseId) choose(id); }} />}
    {dialog === 'preset' && courseId && <Preset id={courseId} close={close} practice={practice} busy={busy} />}
  </div>;
}
