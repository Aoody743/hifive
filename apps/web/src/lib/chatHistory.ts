import type { ReplyNotice } from './chatReply';
import type { TextAttachment } from './chatAttachment';
import type { DocumentFormat } from './chatNote';
import { migrateCourseId, type ActivitySummary } from '@hfi/shared';
import { useEffect, useMemo, useState } from 'react';

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachment?: TextAttachment;
  note?: { title: string; courseId: string; format?: DocumentFormat; publishedId?: string };
  activity?: ActivitySummary;
  copy?: { title: string; body: string; courseId: string; format?: DocumentFormat; publishedId?: string };
  meta?: string;
  notice?: ReplyNotice;
}

export interface Chat {
  id: string;
  courseId?: string;
  title: string;
  pinned: boolean;
  renamed?: boolean;
  updated: number;
  messages: ChatMsg[];
}

export type ChatEdit = string | Pick<Chat, 'id' | 'title'> | Pick<Chat, 'id' | 'pinned'>;
type Summary = { id: string; summary: string };
type Turn = { chat: Chat; after?: string };
type NoteEdit = { id: string; original: ChatMsg; replacement: ChatMsg };

// Read and write in one transaction so a stale tab can't replace a newer reply.
function historyStore(user: string, change?: ChatEdit | Turn | NoteEdit | Summary): Promise<{ records: Chat[]; conflict: boolean }> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('hfi-chats', 1);
    request.onupgradeneeded = () => {
      const chats = request.result.createObjectStore('chats', { keyPath: ['user', 'id'] });
      chats.createIndex('user', 'user');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('chats', change ? 'readwrite' : 'readonly');
      const chats = tx.objectStore('chats');
      let conflict = false;
      let records: IDBRequest<Chat[]>;
      const read = () => { records = chats.index('user').getAll(user); };
      if (!change || typeof change === 'string') {
        if (change) chats.delete([user, change]);
        read();
      } else {
        const id = 'chat' in change ? change.chat.id : change.id;
        const lookup = chats.get([user, id]);
        lookup.onsuccess = () => {
          const current: Chat | undefined = lookup.result;
          if ('chat' in change) {
            if (current?.messages.at(-1)?.id !== change.after) conflict = true;
            else chats.put({ ...change.chat, user,
              // An edit in another tab must survive appending the next turn.
              messages: current ? [...current.messages, ...change.chat.messages.slice(current.messages.length)] : change.chat.messages,
              title: current?.title ?? change.chat.title,
              renamed: current?.renamed,
              pinned: current?.pinned ?? change.chat.pinned });
          } else if ('original' in change) {
            const saved = current?.messages.find(m => m.id === change.original.id);
            if (!current || !saved || saved.role !== 'assistant' || saved.content !== change.original.content
              || JSON.stringify(saved.note) !== JSON.stringify(change.original.note)
              || JSON.stringify(saved.copy) !== JSON.stringify(change.original.copy)) conflict = true;
            else chats.put({ ...current, user,
              messages: current.messages.map(m => m.id === saved.id ? change.replacement : m) });
          } else if ('summary' in change) {
            // A delayed title must never resurrect a deleted chat or replace a manual edit.
            if (current && !current.renamed) chats.put({ ...current, title: change.summary, user });
          } else if (!current) conflict = true;
          else if ('title' in change) chats.put({ ...current, ...change, renamed: true, user });
          else chats.put({ ...current, ...change, user });
          read();
        };
      }
      tx.oncomplete = () => resolve({ records: records.result, conflict });
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export function useChatHistory(user?: string, program?: 3 | 4 | '') {
  const [chats, setChats] = useState<Chat[]>([]);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!user) return;
    const read = () => historyStore(user).then(({ records }) => setChats(records))
      .catch(() => setFailed(true)).finally(() => setReady(true));
    void read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, [user]);

  async function write(change: ChatEdit | Turn | NoteEdit | Summary) {
    if (!user) return 'failed';
    try {
      const { records, conflict } = await historyStore(user, change);
      setChats(records);
      setFailed(false);
      return conflict ? 'conflict' : 'saved';
    } catch {
      setFailed(true);
      return 'failed';
    }
  }
  const update = async (edit: ChatEdit) => await write(edit) === 'saved';
  const saveTurn = (chat: Chat, after?: string) => write({ chat, after });
  const saveNote = (id: string, original: ChatMsg, replacement: ChatMsg) => write({ id, original, replacement });
  const saveSummary = (id: string, summary: string) => write({ id, summary });
  const mapped = useMemo(() => chats.map(chat => {
    if (!chat.courseId) return chat;
    const courseId = migrateCourseId(chat.courseId, program);
    return courseId === chat.courseId ? chat : { ...chat, courseId };
  }), [chats, program]);
  return { chats: mapped, failed, ready, update, saveSummary, saveTurn, saveNote };
}
