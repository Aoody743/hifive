import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download01Icon, File02Icon, PencilEdit01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { toast } from '@/components/liquid-glass/glass-toast';
import { AnswerMarkdown, QuestionText } from '@/components/ui/AnswerMarkdown';
import { CourseSelect } from '@/components/ui/CourseSelect';
import { StudyDialog } from '@/components/ui/StudyDialog';
import { DocumentPreview } from '@/components/ui/DocumentPreview';
import { ApiClientError, apiRequest, getStoredToken, tokenMatchesAccount } from '@/lib/api';
import { useAuthStore } from '@/lib/auth';
import { documentName, notePreview, type DocumentFormat, type NoteDocument } from '@/lib/chatNote';
import { downloadDocument } from '@/lib/documentExport';
import { figureSnapshot } from '@/lib/chatFigure';
import { knownCourse } from '@/lib/courseMemory';
import { t, useLanguage } from '@/lib/locale';
import './notes.css';
import './chat-file.css';

type Draft = NoteDocument & { courseId: string; publishedId?: string };

function usePublished(id?: string) {
  const userId = useAuthStore(state => state.user?.id);
  const status = useQuery({
    queryKey: ['note-publication', userId, id],
    enabled: !!id && !!userId,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        await apiRequest(`/api/v1/notes/${encodeURIComponent(id!)}`, { signal, cache: 'no-store' });
        return true;
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 404) return false;
        throw error;
      }
    },
  });
  return !!id && status.data !== false;
}

export function MarkdownDownload({ note, format: selected, onFormatChange, compact = false, disabled = false }: {
  note: NoteDocument; format?: DocumentFormat; onFormatChange?: (format: DocumentFormat) => void;
  compact?: boolean; disabled?: boolean;
}) {
  const en = useLanguage() === 'en';
  const [choice, setChoice] = useState<DocumentFormat>(note.format ?? 'md');
  const [busy, setBusy] = useState(false);
  const format = selected ?? choice;
  const name = format === 'md' ? 'Markdown' : format.toUpperCase();
  const label = busy ? en ? `Creating ${name}…` : `正在生成 ${name}…` : en ? `Download ${name}` : `下载 ${name}`;
  return <div className="document-download" aria-busy={busy || undefined}>
    {!compact && <select className="document-format" aria-label={en ? 'File format' : '文件格式'}
      value={format} disabled={disabled || busy} onChange={event => {
        const value = event.target.value as DocumentFormat;
        setChoice(value);
        onFormatChange?.(value);
      }}>
      <option value="pdf">PDF</option>
      <option value="docx">DOCX</option>
      <option value="md">Markdown</option>
    </select>}
    <button type="button" className="chat-note-download shell-icon" disabled={disabled || busy}
      aria-label={label} title={label} onClick={async () => {
        setBusy(true);
        try { await downloadDocument(note, format); }
        catch { toast({ title: en ? `Could not create ${name}. Try again.` : `${name} 生成失败，请重试。` }); }
        finally { setBusy(false); }
      }}><HugeiconsIcon icon={Download01Icon} size={19} aria-hidden /></button>
    <span role="status" className="sr-only">{busy ? label : ''}</span>
  </div>;
}

export function ChatNoteFile({ note, publishedId, disabled, open }: {
  note: NoteDocument; publishedId?: string; disabled: boolean; open: () => void;
}) {
  const en = useLanguage() === 'en';
  const published = usePublished(publishedId);
  const format = note.format ?? 'md';
  const filename = documentName(note.title, format);
  const extension = `.${format}`;
  const publishLabel = en ? 'Publish to Community' : '发布到广场';
  return <div className="chat-note-file">
    <button type="button" className="chat-note-open" onClick={open} disabled={disabled} aria-haspopup="dialog"
      title={filename} aria-label={en ? `Preview ${filename}` : `预览 ${filename}`}>
      <span className="md-mark" data-format={format}><HugeiconsIcon icon={File02Icon} size={24} aria-hidden /></span>
      <bdi className="chat-file-name"><span className="truncate">{filename.slice(0, -extension.length)}</span><span>{extension}</span></bdi>
    </button>
    <MarkdownDownload note={note} format={format} compact disabled={disabled} />
    {published ? <span className="chat-file-shared">{en ? 'Published' : '已发布'}</span>
      : <button type="button" className="chat-file-share" aria-label={publishLabel} title={publishLabel}
        onClick={open} disabled={disabled} aria-haspopup="dialog">{en ? 'Publish' : '发布'}</button>}
  </div>;
}

export function NoteEditor({ userId, initial, close, save }: {
  userId: string; initial: Draft; close: () => void; save: (note: Draft) => Promise<void>;
}) {
  const en = useLanguage() === 'en';
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [preview, setPreview] = useState(initial.body);
  const [format, setFormat] = useState<DocumentFormat>(initial.format ?? 'md');
  const [courseId, setCourseId] = useState(() => knownCourse(initial.courseId));
  const doc = { title: title.trim(), body: body.trim(), courseId, format };
  const contentChanged = doc.title !== initial.title || doc.body !== initial.body || courseId !== initial.courseId;
  const changed = contentChanged || format !== (initial.format ?? 'md');
  const complete = !!doc.title && !!doc.body;
  const over = doc.title.length > 80 || doc.body.length > 6000;
  const shared = usePublished(initial.publishedId);
  const published = shared && !contentChanged;
  const mutation = useMutation({
    mutationFn: async (publish: boolean) => {
      if (!publish) return save(published ? { ...doc, publishedId: initial.publishedId } : doc);
      // Never refresh the session into another account when publishing a private draft.
      if (!tokenMatchesAccount(getStoredToken(), userId)) throw new Error('session');
      const result = await apiRequest<{ id: string }>('/api/v1/notes', {
        method: 'POST', body: JSON.stringify({ title: doc.title, body: doc.body, courseId, showAuthor: true }),
      }, false);
      client.setQueryData(['note-publication', userId, result.data.id], true);
      void client.invalidateQueries({ queryKey: ['notes', userId] });
      await save({ ...doc, publishedId: result.data.id });
      toast({ title: en ? 'Published to Community' : '已发布到广场' });
    },
  });
  const dismiss = () => {
    if (!changed) return close();
    if (complete) return mutation.mutate(false);
    if (window.confirm(en ? 'Discard incomplete edits?' : '放弃未完成的修改？')) close();
  };
  const editLabel = editing ? en ? 'Preview' : '预览' : en ? 'Edit' : '编辑';
  const tools = (
    <div className="note-editor-tools">
      <button type="button" className="note-edit" onClick={() => {
        if (editing) setPreview(body);
        setEditing(!editing);
      }} aria-label={editLabel} title={editLabel}
        disabled={mutation.isPending || (editing && !complete)}>
        <HugeiconsIcon icon={editing ? Tick02Icon : PencilEdit01Icon} size={17} />
        <span>{editLabel}</span>
      </button>
      <MarkdownDownload note={doc} format={format} onFormatChange={setFormat} disabled={mutation.isPending || !complete} />
    </div>
  );
  return <StudyDialog title={documentName(doc.title, format)} className={`note-dialog note-editor note-editor-${format}`}
    actions={tools} busy={mutation.isPending} dismissOutside={false} close={dismiss} expandable>
    {editing ? <div className="note-fields">
      <label className="note-label">{en ? 'Title' : '标题'}
        <input className="note-input" value={title} readOnly={mutation.isPending} maxLength={80} aria-invalid={title.length > 80}
          onChange={event => setTitle(event.target.value)} />
      </label>
      <label className="note-label">
        <span className="flex justify-between gap-2">Markdown
          <span className="font-normal text-muted-foreground tabular-nums" data-over={body.length > 6000}>{body.length} / 6000</span>
        </span>
        <textarea className="note-input" value={body} readOnly={mutation.isPending} spellCheck={false} aria-invalid={body.length > 6000}
          onChange={event => setBody(event.target.value)} />
      </label>
    </div> : format !== 'md' ? <div className="note-reading document-reading" tabIndex={0}>
      <DocumentPreview note={doc} format={format} />
    </div> : <article className="note-reading" tabIndex={0}>
      <h3><QuestionText text={doc.title} /></h3>
      <AnswerMarkdown text={notePreview(preview)} streaming={false} onFigureChange={changes => setBody(figureSnapshot(preview, changes))} />
    </article>}
    {over && <p role="alert" className="note-error">{en
      ? 'To publish, shorten the title to 80 characters and the note to 6,000.'
      : '发布前请将标题缩短至 80 字以内，正文缩短至 6000 字以内。'}</p>}
    {mutation.isError && <p role="alert" className="note-error">{mutation.error.message === 'session'
      ? t('登录已过期，请重新登录。') : en ? 'Could not publish. Try again.' : '发布失败，请重试。'}</p>}
    <div className="note-publish-bar">
      <CourseSelect value={courseId} onChange={setCourseId} required disabled={mutation.isPending} />
      <button type="button" className="campus-primary note-publish" disabled={!!published || !complete || over || !courseId || mutation.isPending}
        onClick={() => mutation.mutate(true)}>
        {published ? en ? 'Published' : '已发布' : mutation.isPending && mutation.variables ? en ? 'Publishing…' : '发布中…'
          : shared ? en ? 'Publish copy' : '发布副本' : en ? 'Publish' : '发布到广场'}
      </button>
    </div>
    {!published && <p>{en ? 'Anyone signed in can read this note, see your username and search by it. Remove private details before publishing.'
      : '所有登录用户都能看到笔记和你的用户名，也能按用户名搜索。发布前请移除个人信息。'}</p>}
  </StudyDialog>;
}
