import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { courseSubjects } from '@hfi/shared';
import { Chat01Icon, CloudUploadIcon, DashboardSquare01Icon, Delete02Icon, Download01Icon, File02Icon, FileImageIcon, FileSpreadsheetIcon, Loading03Icon, NotebookPenIcon, Pdf01Icon, Tick02Icon, Upload01Icon, UserIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import Markdown from 'react-markdown';
import { toast } from '@/components/liquid-glass/glass-toast';
import { AnswerMarkdown, QuestionText } from '@/components/ui/AnswerMarkdown';
import { BinaryDocumentPreview } from '@/components/ui/DocumentPreview';
import { Formula } from '@/components/ui/Formula';
import { byId, catalog, CourseSelect, courseName, inScope, subjectFor } from '@/components/ui/CourseSelect';
import { CampusHeading, GradeSelect, SearchField, SubjectGlyph, SubjectMark, type Area, type Year } from '@/components/ui/CourseBrowser';
import { CourseMark } from '@/components/ui/CourseMark';
import { PlatformSelect } from '@/components/ui/PlatformSelect';
import { PageControls } from '@/components/ui/PageControls';
import { StudyDialog } from '@/components/ui/StudyDialog';
import { ApiClientError, apiDownload, apiRequest, getStoredToken, tokenMatchesAccount } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import { answerParts } from '@/lib/chatDiagram';
import { notePreview, parseNote, type NoteDocument } from '@/lib/chatNote';
import { figureSnapshot } from '@/lib/chatFigure';
import { parseScene, parseWidget } from '@/lib/scene';
import { mathParts } from '@/lib/chatMath';
import { useLanguage } from '@/lib/locale';
import { MarkdownDownload, NoteEditor } from './ChatNoteFile';
import { relayUpload } from '@/lib/relayUpload';
import { attachmentResponse } from '@/lib/api';
import { acceptedTextFiles, readTextAttachment } from '@/lib/chatAttachment';
import './notes.css';

export type StudyNote = {
  id: string;
  courseId: string;
  title: string;
  body: string;
  createdAt: string;
  mine: boolean;
  author?: string;
  file?: { name: string; size: number };
};

const copy = {
  'zh-CN': {
    heading: '广场', share: '分享文件', search: '搜索笔记和文件', mine: '只看我的', mineTag: '我分享的',
    loading: '正在加载资料…', empty: '还没有人分享资料', ownEmpty: '你还没有分享过资料', noMatch: '没有符合条件的资料',
    clear: '清除筛选', retry: '重试', loadError: '暂时无法加载资料', ask: '继续追问',
    select: '选择或拖入文件', replace: '更换文件', description: '说明（选填）', download: '下载', downloading: '下载中…',
    downloadError: '下载失败，请稍后重试。', missing: '文件已不存在。',
    tooLong: '请把文件名缩短到 255 个字符以内。', badFormat: '不支持这种文件格式。', noData: '无法分享空文件。',
    oneFile: '每次只能分享一个文件。', invalidName: '请移除文件名中的特殊字符。', uploadError: '请检查文件内容与格式，或重新选择文件。',
    filePrivacy: '所有登录用户都能下载原文件、看到你的用户名，也能按用户名搜索。分享前请移除文件名和内容中的私人信息。',
    close: '关闭', cancel: '取消', remove: '撤下', confirm: '确认撤下',
    warning: '撤下后，其他人将无法再访问这份资料。', removed: '资料已撤下',
    removeError: '未能撤下资料，请重试。', title: '标题', course: '课程',
    publishing: '发布中…', published: '分享成功', publishError: '分享失败，请稍后重试。',
  },
  en: {
    heading: 'Community', share: 'Share file', search: 'Search posts', mine: 'Only mine', mineTag: 'Yours',
    loading: 'Loading materials…', empty: 'No files or notes yet', ownEmpty: 'You haven’t shared anything yet', noMatch: 'No matching files or notes',
    clear: 'Clear filters', retry: 'Retry', loadError: 'Couldn’t load shared materials', ask: 'Ask AI',
    select: 'Choose or drop a file', replace: 'Change file', description: 'Description (optional)', download: 'Download', downloading: 'Downloading…',
    downloadError: 'Download failed. Please try again.', missing: 'This file is no longer available.',
    tooLong: 'Shorten the filename to 255 characters or fewer.', badFormat: 'Unsupported file format.', noData: 'This file is empty.',
    oneFile: 'Share one file at a time.', invalidName: 'Remove special characters from the filename.', uploadError: 'Check the file content and format, or choose another file.',
    filePrivacy: 'Anyone signed in can download the original file, see your username and search by it. Remove private details from the filename and contents first.',
    close: 'Close', cancel: 'Cancel', remove: 'Remove', confirm: 'Confirm removal',
    warning: 'Others will lose access to this item.', removed: 'Removed from Community',
    removeError: 'Couldn’t remove this item. Please try again.', title: 'Title', course: 'Course',
    publishing: 'Publishing…', published: 'Shared successfully', publishError: 'Couldn’t share this item. Please try again.',
  },
};

function useNoteText() {
  return copy[useLanguage() === 'en' ? 'en' : 'zh-CN'];
}

const extensions = ['pdf', 'docx', 'pptx', 'xlsx', 'txt', 'md', 'csv', 'json', 'png', 'jpg', 'jpeg'];
const accept = extensions.map(ext => '.' + ext).join(',');

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
}

function FileIcon({ file }: { file: NonNullable<StudyNote['file']> }) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  const icon = ext === 'pdf' ? Pdf01Icon
    : ext === 'csv' || ext === 'xlsx' ? FileSpreadsheetIcon
    : ext === 'jpg' || ext === 'jpeg' || ext === 'png' ? FileImageIcon : File02Icon;
  return <HugeiconsIcon className="note-file-icon" data-format={ext} icon={icon} size={26} aria-hidden />;
}

function Download({ note, compact = false }: { note: StudyNote; compact?: boolean }) {
  const text = useNoteText();
  const download = useMutation({
    mutationFn: () => apiDownload(`/api/v1/notes/${encodeURIComponent(note.id)}/file`, note.file!.name),
  });
  const label = download.isPending ? text.downloading : text.download;
  const failed = download.error instanceof ApiClientError && download.error.status === 404 ? text.missing : text.downloadError;
  return <>
    <button type="button" className={`note-button ${compact ? 'note-download shell-icon' : 'campus-primary'}`}
      title={label} aria-label={`${label} ${note.file?.name}`} disabled={download.isPending} onClick={() => download.mutate()}>
      <HugeiconsIcon icon={download.isPending ? Loading03Icon : Download01Icon} size={18} aria-hidden
        className={download.isPending ? 'motion-safe:animate-spin' : ''} />
      {!compact && label}
    </button>
    {download.isError && <p role="alert" className="note-error">{failed}</p>}
  </>;
}

function ShareFile({ initialCourseId = '', options, onClose }: {
  initialCourseId?: string;
  options?: typeof catalog;
  onClose: (publishedCourse?: string) => void;
}) {
  const text = useNoteText();
  const userId = useAuthStore(state => state.user?.id);
  const client = useQueryClient();
  const [courseId, setCourseId] = useState(initialCourseId);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File>();
  const [lesson, setLesson] = useState<NoteDocument>();
  const [fileError, setFileError] = useState('');
  const [dragging, setDragging] = useState(false);
  const publish = useMutation({
    mutationFn: async () => {
      const fields = { courseId, title: title.trim(), body: body.trim() };
      if (!file) throw new Error(text.noData);
      if (!tokenMatchesAccount(getStoredToken(), userId)) throw new Error('session');
      const staged = await relayUpload(file, userId);
      if (!tokenMatchesAccount(getStoredToken(), userId)) throw new Error('session');
      if (staged) {
        // An ambiguous publish response must never cause a second upload.
        return apiRequest('/api/v1/notes/finish', { method:'POST',
          body: JSON.stringify({ ...staged, ...fields, showAuthor:true, name:file.name, size:file.size }) });
      }
      const form = new FormData();
      form.set('showAuthor', 'true');
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      form.set('file', file);
      return apiRequest('/api/v1/notes', { method: 'POST', body: form });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['notes', userId] });
      onClose(courseId);
      toast({ title: text.published });
    },
  });
  const chooseFile = (files: FileList | null) => {
    if (!files?.length || publish.isPending) return;
    publish.reset();
    const picked = files[0];
    const extension = picked.name.slice(picked.name.lastIndexOf('.') + 1).toLowerCase();
    const error = files.length > 1 ? text.oneFile
      : !picked.size ? text.noData
      : picked.name.length > 255 ? text.tooLong
      : /[<>:"/\\|?*\p{Cc}\p{Cf}]/u.test(picked.name) ? text.invalidName
      : picked.name.lastIndexOf('.') < 1 || !extensions.includes(extension) ? text.badFormat : '';
    setFileError(error);
    const baseTitle = (name: string) => name.slice(0, name.lastIndexOf('.')).trim().slice(0, 80);
    if (!title || (file && title === baseTitle(file.name))) setTitle(error ? '' : baseTitle(picked.name));
    setFile(error ? undefined : picked);
  };
  useEffect(() => {
    if (!file || !/\.md$/i.test(file.name) || file.size > 64000) return;
    let active = true;
    file.text().then(source => {
      if (!active) return;
      const doc = parseNote(source) ?? { title: file.name.slice(0,-3), body: source };
      if (doc.body.length <= 6000 && answerParts(doc.body).some(part=>part.kind==='interactive')) setLesson(doc);
    }).catch(()=>{ if (active) setFileError(text.uploadError); });
    return () => { active=false; };
  }, [file, text.uploadError]);
  if (lesson && userId) return <NoteEditor userId={userId} initial={{...lesson, courseId}}
    close={()=>onClose()} save={async doc=>onClose(doc.publishedId ? doc.courseId : undefined)} />;
  const valid = userId && courseId && title.trim() && file && body.length <= 6000;
  const status = publish.error instanceof ApiClientError ? publish.error.status : null;
  return (
    <StudyDialog className="note-dialog" title={text.share}
      busy={publish.isPending} dismissOutside={false} close={() => onClose()}>
      <form className="grid min-w-0 gap-4" onSubmit={event => {
        event.preventDefault();
        if (valid && !publish.isPending) publish.mutate();
      }}>
          <fieldset className="grid min-w-0 gap-3" disabled={publish.isPending}>
              <label className="note-drop" data-dragging={dragging}
                onDragOver={event => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={event => { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files); }}>
                <input type="file" className="sr-only" accept={accept} aria-label={file ? text.replace : text.select}
                  onChange={event => { chooseFile(event.target.files); event.target.value = ''; }} />
                {file ? <>
                  <FileIcon file={file} />
                  <span className="min-w-0"><bdi>{file.name}</bdi><small>{fileSize(file.size)}</small></span>
                  <span className="ml-auto shrink-0 text-[var(--status-info)]">{text.replace}</span>
                </> : <>
                  <HugeiconsIcon icon={CloudUploadIcon} size={28} aria-hidden />
                  <span>{text.select}<small>{extensions.join(', ').toUpperCase()}</small></span>
                </>}
              </label>
              {fileError && <p className="note-error" role="alert">{fileError}</p>}
            <div className="note-label">{text.course}
              <CourseSelect value={courseId} onChange={setCourseId} required options={options} disabled={publish.isPending} />
            </div>
            <label className="note-label">
              <span className="flex justify-between gap-2">{text.title}
                <span className="font-normal text-muted-foreground tabular-nums">{title.length} / 80</span>
              </span>
              <input className="note-input" required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} />
            </label>
            <label className="note-label">
              <span className="flex justify-between gap-2">{text.description}
                <span className="font-normal text-muted-foreground tabular-nums" data-over={body.length > 6000}>{body.length} / 6000</span>
              </span>
              <textarea className="note-input" aria-invalid={body.length > 6000}
                value={body} onChange={event => setBody(event.target.value)} />
            </label>
          </fieldset>
        <p className="text-ui text-muted-foreground">{text.filePrivacy}</p>
        {publish.isError && <p role="alert" className="note-error">
          {status === 400 || status === 415 ? text.uploadError : text.publishError}
        </p>}
        <div className="note-actions">
          <button className="note-button campus-primary" type="submit" disabled={!valid || publish.isPending}>
            {publish.isPending ? text.publishing : text.share}
          </button>
        </div>
      </form>
    </StudyDialog>
  );
}

type Ask = (note: StudyNote) => void;

function NoteExcerpt({ body }: { body: string }) {
  const parts = answerParts(notePreview(body));
  const block = parts.find(p=>p.kind==='interactive');
  const text = parts.find(p => p.kind === 'markdown' && p.text.trim())?.text || (block && (parseWidget(block.text) ?? parseScene(block.text))?.title);
  if (!text) return null;
  return <span className="line-clamp-2 text-body-sm text-muted-foreground">
    {mathParts(text.slice(0, 320)).map((part, i) => part.display === undefined
      ? <Markdown key={i} allowedElements={[]} unwrapDisallowed skipHtml>{part.text}</Markdown>
      : <Formula key={i} tex={part.text} />)}
  </span>;
}

function NoteReader({ note, onAsk, onClose }: { note: StudyNote; onAsk: Ask; onClose: () => void }) {
  const text = useNoteText();
  const user = useAuthStore(state => state.user);
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [snapshot, setSnapshot] = useState(note.body);
  const extension = note.file?.name.split('.').at(-1)?.toLowerCase();
  const previewFormat = extension === 'pdf' || extension === 'docx' ? extension : undefined;
  const filePreview = useQuery({
    queryKey: ['note-file-preview', user?.id, note.id],
    enabled: !!previewFormat && !confirm,
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      const response = await attachmentResponse(`/api/v1/notes/${encodeURIComponent(note.id)}/file`, {
        cache: 'no-store', signal,
      });
      if (!response.ok) throw new Error(text.downloadError);
      return response.blob();
    },
  });
  const readable = note.file && acceptedTextFiles.split(',').some(ext => note.file!.name.toLowerCase().endsWith(ext));
  const read = useMutation({
    mutationFn: async () => {
      const response = await attachmentResponse(`/api/v1/notes/${encodeURIComponent(note.id)}/file`, { cache: 'no-store' });
      if (!response.ok) throw new Error(text.downloadError);
      return readTextAttachment(new File([await response.blob()], note.file!.name));
    },
    onSuccess: attachment => onAsk({ ...note, body: attachment.text }),
    onError: error => toast({ title: error.message }),
  });
  const canRemove = note.mine || user?.role === 'admin' || user?.role === 'super_admin';
  const remove = useMutation({
    mutationFn: () => apiRequest(`/api/v1/notes/${encodeURIComponent(note.id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.setQueryData(['note-publication', user?.id, note.id], false);
      void client.invalidateQueries({ queryKey: ['notes', user?.id] });
      onClose();
      toast({ title: text.removed });
    },
  });
  return (
    <StudyDialog className={`note-dialog ${previewFormat ? 'note-binary-reader' : ''}`} title={<QuestionText text={note.title} />}
      expandable busy={remove.isPending} close={onClose}>
      <p className="-mt-2 text-ui text-[var(--status-info)]">{courseName(note.courseId)}</p>
      {!note.file && note.author && <p className="-mt-2 text-ui text-muted-foreground">(By {note.author})</p>}
      {confirm ? (
        <>
          <p role="alert" className="text-body-sm">{remove.isError ? text.removeError : text.warning}</p>
          <div className="note-actions">
            <button className="note-button" disabled={remove.isPending} onClick={() => setConfirm(false)}>{text.cancel}</button>
            <button className="note-button note-danger" disabled={remove.isPending || !canRemove} onClick={() => remove.mutate()}>{text.confirm}</button>
          </div>
        </>
      ) : (
        <>
          {note.file && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm">
            <span className="flex min-w-0 items-center gap-3">
              <FileIcon file={note.file} /><bdi>{note.file.name}</bdi><span className="shrink-0 text-muted-foreground">{fileSize(note.file.size)}</span>
            </span>
            {note.author && <span className="text-muted-foreground">(By {note.author})</span>}
          </div>}
          {previewFormat && <div className="note-reading document-reading">
            {filePreview.isFetching ? <div className="document-preview-state" role="status">{text.loading}</div>
              : filePreview.isError ? <div className="document-preview-state" role="alert">
                <p>{text.downloadError}</p>
                <button type="button" className="note-button" onClick={() => void filePreview.refetch()}>{text.retry}</button>
              </div> : filePreview.data ? <BinaryDocumentPreview file={filePreview.data} format={previewFormat}
                onRetry={() => void filePreview.refetch()} />
                : <div className="document-preview-state" role="status">{text.loading}</div>}
          </div>}
          {note.body && <div className="note-reading" tabIndex={0}><AnswerMarkdown text={notePreview(note.body)} streaming={false}
            onFigureChange={changes => setSnapshot(figureSnapshot(note.body, changes))} /></div>}
          <div className="note-actions">
            {canRemove && <button className="note-button note-danger mr-auto" onClick={() => setConfirm(true)}>
              <HugeiconsIcon icon={Delete02Icon} size={16} />{text.remove}
            </button>}
            {!note.file && <MarkdownDownload note={{ ...note, body: snapshot }} />}
            {note.file && <Download note={note} />}
            {(!note.file || readable) && <button className="note-button campus-primary" disabled={read.isPending}
              onClick={() => note.file ? read.mutate() : onAsk({ ...note, body: snapshot })}>
              <HugeiconsIcon icon={Chat01Icon} size={17} />{text.ask}
            </button>}
          </div>
        </>
      )}
    </StudyDialog>
  );
}

type Feed = 'all' | 'note' | 'file';
type NotesResult = {
  items: StudyNote[];
  total: number;
  countsBySubject: Record<string, number>;
  countsByCourse: Record<string, number>;
};

export function NotesPage({ onAsk, initialCourseId = '', grade }: {
  onAsk: Ask; initialCourseId?: string; grade: Year;
}) {
  const text = useNoteText();
  const locale = useLanguage();
  const en = locale === 'en';
  const userId = useAuthStore(state => state.user?.id);
  const feed = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');
  const [q, setQuery] = useState('');
  const [courseId, setCourseId] = useState(initialCourseId);
  const [subject, setSubject] = useState<Area>(() => subjectFor(initialCourseId) ?? '');
  const [view, setView] = useState<Feed>('all');
  const [mine, setMine] = useState(false);
  // A course link from an older chat can fall outside the student's preferred year.
  const [year, setYear] = useState<Year>(() =>
    grade && initialCourseId && !byId.get(initialCourseId)?.grades.includes(grade) ? '' : grade);
  const options = catalog.filter(c => inScope(c, year, subject));
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<StudyNote | null>(null);
  useEffect(() => {
    if (search.trim() === q) return;
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [search, q]);

  const notes = useQuery({
    queryKey: ['notes', userId, { courseId, subject, year, view, mine, q, page }],
    enabled: !!userId,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ page: String(page), facets: '1' });
      if (year) params.set('grade', year);
      if (subject) params.set('subject', subject);
      if (courseId) params.set('courseId', courseId);
      if (q) params.set('q', q);
      if (mine) params.set('mine', '1');
      if (view !== 'all') params.set('kind', view);
      const result = await apiRequest<NotesResult>(`/api/v1/notes?${params}`, { signal });
      return result.data;
    },
  });
  const pages = Math.max(1, Math.ceil((notes.data?.total ?? 0) / 15));
  useEffect(() => {
    if (notes.data && page > pages) setPage(pages);
  }, [notes.data, page, pages]);
  const filterSubject = (value: Area) => {
    setSubject(value); setCourseId(''); setPage(1);
  };
  const clearFilters = () => {
    setSearch(''); setQuery(''); filterSubject(''); setYear(''); setView('all'); setMine(false);
  };
  const narrowed = !!(q || view !== 'all' || courseId || subject);
  const filtered = !!(narrowed || year || mine);
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  const subjects = courseSubjects.filter(s => catalog.some(c => inScope(c, year, s.id)));
  const empty = narrowed ? text.noMatch : mine ? text.ownEmpty : text.empty;
  return (
    <div className="campus-page notes-page">
      <CampusHeading title={text.heading} search={<SearchField value={search} label={text.search} change={setSearch} />}>
          <button className="campus-primary notes-upload" title={text.share} aria-label={text.share}
            onClick={() => setUploading(true)}>
            <HugeiconsIcon icon={Upload01Icon} size={17} /><span className="upload-text">{text.share}</span>
          </button>
      </CampusHeading>
      <div className="plaza-layout">
        <div className="plaza-index campus-sections">
          <div className="plaza-subjects campus-views" role="group" aria-label={en ? 'Subjects' : '学科'}>
            <button className="plaza-subject" data-subject="" aria-pressed={!subject} onClick={() => filterSubject('')}>
              <HugeiconsIcon icon={DashboardSquare01Icon} size={18} aria-hidden />{en ? 'All' : '全部'}
            </button>
            {subjects.map(s => <button key={s.id} className="plaza-subject" data-subject={s.id}
              aria-pressed={subject === s.id} onClick={() => filterSubject(subject === s.id ? '' : s.id)}>
              <SubjectGlyph subject={s.id} size={18} />{en ? s.en : s.zh}
            </button>)}
          </div>
        </div>
        <div className="plaza-stream" ref={feed}>
          <div className="notes-toolbar">
            <PlatformSelect<Feed> label={en ? 'Post type' : '分享类型'} value={view}
              change={next => { setView(next); setPage(1); }}
              options={[
                { value: 'all', label: en ? 'Latest' : '最新' },
                { value: 'note', label: en ? 'Notes' : '笔记' },
                { value: 'file', label: en ? 'Files' : '文件' },
              ]} />
            <GradeSelect value={year} change={value => { setYear(value); filterSubject(''); }} />
            <CourseSelect value={courseId} options={options} counts={notes.data?.countsByCourse}
              onChange={value => { setCourseId(value); setPage(1); }} />
            <button type="button" className="plaza-mine" aria-pressed={mine} title={text.mine} aria-label={text.mine}
              onClick={() => { setMine(!mine); setPage(1); }}>
              <HugeiconsIcon icon={mine ? Tick02Icon : UserIcon} size={17} aria-hidden /><span>{text.mine}</span>
            </button>
          </div>
          {notes.isPending || notes.isError || !notes.data.items.length ? (
            <div className="notes-empty" role="status">
              {!notes.isFetching && <HugeiconsIcon icon={NotebookPenIcon} size={35} strokeWidth={1.35} aria-hidden />}
              {notes.isFetching ? text.loading : notes.isError ? text.loadError : empty}
              {!notes.isFetching && (notes.isError ? <button className="note-button" onClick={() => void notes.refetch()}>{text.retry}</button>
                : filtered && <button className="note-button" onClick={clearFilters}>{text.clear}</button>)}
            </div>
          ) : (
            <ul className="notes-feed">
              {notes.data.items.map(note => {
                const area = subjectFor(note.courseId);
                const course = byId.get(note.courseId);
                return <li key={note.id} className="note-item" data-subject={area}>
                  <button className="note-row" onClick={() => setSelected(note)} aria-haspopup="dialog">
                    {course ? <CourseMark course={course} /> : area && <SubjectMark subject={area} />}
                    <strong className="line-clamp-2"><QuestionText text={note.title} /></strong>
                    <span className="note-meta">
                      <span>{courseName(note.courseId)}</span>
                      {note.mine && !mine && <span>{text.mineTag}</span>}
                      <time dateTime={note.createdAt}>{date.format(new Date(note.createdAt))}</time>
                      {!note.file && note.author && <span className="note-author">(By {note.author})</span>}
                    </span>
                    {note.body && <NoteExcerpt body={note.body} />}
                    {note.file && <span className="note-attachment">
                      <FileIcon file={note.file} /><bdi className="truncate">{note.file.name}</bdi>{fileSize(note.file.size)}
                      {note.author && <span className="note-author">(By {note.author})</span>}
                    </span>}
                  </button>
                  {note.file ? <Download note={note} compact /> : <button className="note-button note-ask"
                    onClick={() => onAsk(note)} title={text.ask} aria-label={`${text.ask} ${note.title}`}>
                    <HugeiconsIcon icon={Chat01Icon} size={18} aria-hidden />
                  </button>}
                </li>;
              })}
            </ul>
          )}
          {notes.isSuccess && <PageControls page={page} pages={pages} onChange={next => { setPage(next); feed.current?.scrollIntoView(); }} />}
        </div>
      </div>
      {uploading && <ShareFile initialCourseId={courseId} options={options} onClose={published => {
        setUploading(false);
        if (published) {
          if (courseId) setCourseId(published);
          setSearch(''); setQuery(''); setView('all'); setPage(1);
        }
      }} />}
      {selected && <NoteReader note={selected} onClose={() => setSelected(null)} onAsk={note => {
        setSelected(null); onAsk(note);
      }} />}
    </div>
  );
}
