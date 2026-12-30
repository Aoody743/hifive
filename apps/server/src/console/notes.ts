import crypto from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import busboy from 'busboy';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { legacyCourses, migrateCourseId, courses, courseSubjects, grades, HFI_ERROR_CODES, matchesCourse } from '@hfi/shared';
import { type NoteRecord, store } from '../db/store.js';
import { AttachmentTooLarge, putNoteFile, readNoteFile, removeNoteFile } from '../db/note-files.js';
import { issueTicket, acceptAttachment, delivery } from '../db/relay.js';
import { saveStore } from '../db/persistence.js';
import { type AuthContextVariables, jsonErr, jsonOk, recordAudit, requireAuth } from './middleware.js';

export const notesRouter = new Hono<{ Variables: AuthContextVariables }>();

const pageSize = 15;
const jsonLimit = bodyLimit({ maxSize: 64 * 1024 });
const fileName = z.string().min(1).max(255)
  .regex(/^[^<>:"/\\|?*\p{Cc}\p{Cf}]+\.(pdf|docx|pptx|xlsx|txt|md|csv|json|png|jpe?g)$/iu);
const byId = new Map(courses.map(c => [c.id, c]));
const course = z.string().transform(id => migrateCourseId(id)).refine(id => byId.has(id));
const noteSchema = z.object({
  courseId: course,
  showAuthor: z.union([z.literal(true), z.literal('true')]).optional(),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(6000),
});
const filters = z.object({
  courseId: course.or(z.literal('')).optional(),
  subject: z.string().refine(id => courseSubjects.some(s => s.id === id)).optional(),
  grade: z.enum(grades).optional(),
  kind: z.enum(['note', 'file']).optional(),
  facets: z.enum(['0', '1']).optional(),
  q: z.string().trim().toLowerCase().optional(),
  mine: z.enum(['0', '1']).optional(),
  page: z.coerce.number().int().positive().safe().default(1),
});

// Legacy posts have no specific language. Keep the language grades, not all of Other.
const legacyLanguage = {
  id: 'second-language', zh: '第二外语', en: 'Second Foreign Language', subject: 'other' as const, group: 'languages' as const,
  grades: grades.filter(grade => courses.some(c => c.group === 'languages' && c.grades.includes(grade))),
};

function visibleNote({ id, courseId, title, body, file, createdAt, userId, author }: NoteRecord, viewer: string) {
  return { id, courseId, title, body, file, createdAt, mine: userId === viewer, author };
}

notesRouter.get('/notes', requireAuth, c => {
  const parsed = filters.safeParse(c.req.query());
  if (!parsed.success) return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '无效的查询条件');
  const { courseId, subject, grade, kind, q, mine, page, facets } = parsed.data;
  const userId = c.get('user').id;
  const matchingIds = q && new Set([...courses, ...legacyCourses, legacyLanguage].filter(c => matchesCourse(c, q)).map(c => c.id));
  const countsBySubject: Record<string, number> = {};
  const countsByCourse: Record<string, number> = Object.create(null);
  const items = [];
  let total = 0;
  for (const note of store.notes) {
    const id = migrateCourseId(note.courseId);
    const entry = id === legacyLanguage.id ? legacyLanguage : byId.get(id) ?? legacyCourses.find(c => c.id === id);
    if (grade && !entry?.grades.includes(grade)) continue;
    if (mine === '1' && note.userId !== userId) continue;
    if (kind && kind !== (note.file ? 'file' : 'note')) continue;
    if (q && !(matchingIds && matchingIds.has(id)) && !note.title.toLowerCase().includes(q)
      && !note.body.toLowerCase().includes(q) && !note.file?.name.toLowerCase().includes(q)
      && !note.author?.toLowerCase().includes(q)) continue;

    // Keep sibling counts visible when narrowing down to a subject or a course.
    if (facets === '1') {
      if (entry) countsBySubject[entry.subject] = (countsBySubject[entry.subject] ?? 0) + 1;
      countsByCourse[id] = (countsByCourse[id] ?? 0) + 1;
    }
    if (subject && subject !== entry?.subject) continue;
    if (courseId && id !== courseId) continue;
    if (total >= (page - 1) * pageSize && items.length < pageSize) items.push(visibleNote(note, userId));
    total++;
  }
  c.header('Cache-Control', 'private, no-store');
  return jsonOk(c, { items, total, ...(facets === '1' && { countsBySubject, countsByCourse }) });
});

notesRouter.get('/notes/:id', requireAuth, c => {
  const id = c.req.param('id');
  const note = store.notes.find(n => n.id === id);
  c.header('Cache-Control', 'private, no-store');
  if (!note) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '资料不存在');
  return jsonOk(c, visibleNote(note, c.get('user').id));
});

notesRouter.get('/notes/:id/file', requireAuth, async c => {
  const id = c.req.param('id');
  const note = store.notes.find(n => n.id === id);
  const mode=c.req.query('delivery');
  if(note?.file && (mode==='auto'||mode==='stream')){
    const route=await delivery(note.id,note.file.size,mode==='auto');
    if(route)return new Response(route.body,{headers:{'Content-Type':route.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Accel-Buffering':'no'}});
  }
  const bytes = note?.file && await readNoteFile(note.id, note.file.size);
  if (!note?.file || !bytes) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '文件不存在');
  const name = encodeURIComponent(note.file.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
  return c.body(bytes, 200, {
    'Content-Length': String(note.file.size),
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename*=UTF-8''${name}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
});

async function receiveFile(id: string, request: Request) {
  const fields: Record<string, string> = Object.create(null);
  let valid = true;
  let write: Promise<number> | undefined;
  let name = '';
  let storageError: unknown;
  try {
    const parser = busboy({
      headers: { 'content-type': request.headers.get('content-type')! },
      defParamCharset: 'utf8', preservePath: true,
      limits: { files: 1, fields: 4, fieldSize: 32 * 1024 },
    });
    parser.on('fieldsLimit', () => { valid = false; });
    parser.on('filesLimit', () => { valid = false; });
    parser.on('field', (field, value, info) => {
      if (info.valueTruncated || !['courseId', 'title', 'body', 'showAuthor'].includes(field) || field in fields) valid = false;
      else fields[field] = value;
    });
    parser.on('file', (field, stream, info) => {
      if (field !== 'file' || !fileName.safeParse(info.filename).success || !valid) {
        valid = false;
        stream.resume();
        return;
      }
      name = info.filename;
      write = putNoteFile(id, stream).catch(error => {
        if (!parser.destroyed) storageError = error;
        if (stream.destroyed) parser.destroy(error);
        else stream.resume();
        return 0;
      });
    });
    await pipeline(Readable.fromWeb(request.body! as import('node:stream/web').ReadableStream), parser);
  } catch { valid = false; }
  const size = await write;
  if (valid && size) return { file: { name, size }, fields: { body: '', ...fields } };
  if (write) await removeNoteFile(id);
  if (storageError instanceof AttachmentTooLarge) return storageError;
  if (storageError) throw storageError;
}

const uploadSize = z.number().int().min(1).max(50 * 1024 * 1024);
const hexSecret = z.string().regex(/^[a-f0-9]{64}$/);
const finishSchema = noteSchema.extend({
  body: z.string().trim().max(6000), id: z.string().uuid(), name: fileName,
  size: uploadSize, key: hexSecret, digest: hexSecret,
});

notesRouter.post('/notes/ticket', requireAuth, jsonLimit, async c => {
  const request = z.object({ size: uploadSize }).safeParse(await c.req.json().catch(() => null));
  if (!request.success) return jsonErr(c,400,HFI_ERROR_CODES.VALIDATION_ERROR,'无效的文件大小');
  c.header('Cache-Control','no-store');
  return jsonOk(c, await issueTicket(c.get('user').id, request.data.size) ?? null);
});

notesRouter.post('/notes/finish', requireAuth, jsonLimit, async c => {
  const input = finishSchema.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return jsonErr(c,400,HFI_ERROR_CODES.VALIDATION_ERROR,'请检查文件或课程信息');
  const { id, name, size, key, digest, showAuthor, ...fields } = input.data;
  const user = c.get('user');
  const existing = store.notes.find(n => n.id === id && n.userId === user.id);
  if (existing) return jsonOk(c, visibleNote(existing, user.id));
  if (!await acceptAttachment(user.id,id,size,key,digest)) {
    return jsonErr(c,409,HFI_ERROR_CODES.VALIDATION_ERROR,'上传过期或文件校验失败，请重试');
  }
  const note = { ...fields, id, userId:user.id, createdAt:new Date().toISOString(),
    file:{name,size}, author:showAuthor ? user.username : undefined };
  store.notes.unshift(note);
  recordAudit(c,user,'note.create','note',id);
  return jsonOk(c,visibleNote(note,user.id),undefined,201);
});

notesRouter.post('/notes', requireAuth, (c, next) =>
  c.req.header('content-type')?.toLowerCase().startsWith('multipart/form-data') ? next() : jsonLimit(c, next), async c => {
  const id = crypto.randomUUID();
  let file: NoteRecord['file'];
  let fields: unknown;
  if (c.req.header('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    const upload = await receiveFile(id, c.req.raw);
    if (upload instanceof AttachmentTooLarge) {
      return jsonErr(c, 413, HFI_ERROR_CODES.VALIDATION_ERROR, '文件不能超过 50 MiB');
    }
    if (!upload) {
      return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '请选择一个支持的非空文件');
    }
    file = upload.file;
    fields = upload.fields;
  } else {
    fields = await c.req.json().catch(() => null);
  }
  const schema = file ? noteSchema.extend({ body: z.string().trim().max(6000) }) : noteSchema;
  const parsed = schema.safeParse(fields);
  if (!parsed.success) {
    if (file) await removeNoteFile(id);
    return jsonErr(c, 400, HFI_ERROR_CODES.VALIDATION_ERROR, '请检查课程、标题和正文');
  }
  const user = c.get('user');
  if (!file) {
    // A lost response or a retry from another tab must not duplicate a note.
    const { courseId, title, body } = parsed.data;
    const existing = store.notes.find(n => !n.file && n.userId === user.id
      && n.courseId === courseId && n.title === title && n.body === body);
    if (existing) return jsonOk(c, visibleNote(existing, user.id));
  }
  const { showAuthor, ...content } = parsed.data;
  const note = {
    ...content, id, userId: user.id, createdAt: new Date().toISOString(), file,
    author: showAuthor ? user.username : undefined,
  };
  store.notes.unshift(note);
  recordAudit(c, user, 'note.create', 'note', note.id);
  return jsonOk(c, visibleNote(note, user.id), undefined, 201);
});

notesRouter.delete('/notes/:id', requireAuth, async c => {
  const noteId = c.req.param('id');
  const user = c.get('user');
  const i = store.notes.findIndex(n => n.id === noteId);
  if (i === -1) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '资料不存在');
  if (store.notes[i].userId !== user.id && user.role !== 'admin' && user.role !== 'super_admin') {
    return jsonErr(c, 403, HFI_ERROR_CODES.FORBIDDEN, '无权撤下这份资料');
  }
  const [{ id, file }] = store.notes.splice(i, 1);
  recordAudit(c, user, 'note.delete', 'note', id);
  if (file) {
    // Persist the withdrawal before freeing its bytes so crashes cannot leave a broken listing.
    await saveStore();
    await removeNoteFile(id);
  }
  return jsonOk(c, { deleted: true, id });
});
