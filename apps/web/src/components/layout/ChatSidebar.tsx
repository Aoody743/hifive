import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  BubbleChatIcon, Delete02Icon, Edit02Icon, MoreHorizontalIcon, NoteEditIcon, PinIcon, PinOffIcon,
} from '@hugeicons/core-free-icons';
import { SearchField } from '@/components/ui/CourseBrowser';
import { StudyDialog } from '@/components/ui/StudyTools';
import { courseName } from '@/components/ui/CourseSelect';
import { t, useLanguage } from '@/lib/locale';
import type { Chat, ChatEdit } from '@/lib/chatHistory';
import { markdownName } from '@/lib/chatNote';

interface Props {
  chats: Chat[];
  current: string;
  running: boolean;
  select: (chat?: Chat) => void;
  update: (change: ChatEdit) => Promise<boolean>;
  close: () => void;
}

export function ChatSidebar({ chats, current, running, select, update, close }: Props) {
  const locale = useLanguage();
  const [query, setQuery] = useState('');
  const [actions, setActions] = useState('');
  const [edit, setEdit] = useState<'rename' | 'delete' | ''>('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = running || saving;
  function choose(chat?: Chat) {
    close();
    select(chat);
  }

  function reset(id = '') {
    setEdit(''); setActions(id); setFailed(false);
  }

  async function save(change: ChatEdit) {
    if (busy) return;
    setSaving(true);
    const saved = await update(change);
    setSaving(false);
    if (!saved) { setFailed(true); return; }
    reset();
    if (typeof change === 'string' && current === change) choose();
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const labels = [t('已置顶'), t('今天'), t('昨天'), t('更早')];
  const groups: Chat[][] = [[], [], [], []];
  const term = query.trim().toLowerCase();
  const context = (chat: Chat) => courseName(chat.courseId ?? '') || (locale === 'en' ? 'Free chat' : '自由对话');
  for (const chat of chats) {
    if (term && !chat.title.toLowerCase().includes(term) && !context(chat).toLowerCase().includes(term) &&
      !chat.messages.some(m => m.content.toLowerCase().includes(term) ||
        (m.note && markdownName(m.note.title).toLowerCase().includes(term)) ||
        (m.copy && (markdownName(m.copy.title).toLowerCase().includes(term) || m.copy.body.toLowerCase().includes(term))) ||
        m.attachment?.name.toLowerCase().includes(term))) continue;
    groups[chat.pinned ? 0 : chat.updated >= +today ? 1 : chat.updated >= +yesterday ? 2 : 3].push(chat);
  }
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  return <StudyDialog title={<span className="sr-only">{t('搜索对话')}</span>} className="history-dialog" close={close}
    actions={<div className="history-search">
      <SearchField label={t('搜索对话')} value={query} change={value => { setQuery(value); reset(); }} />
      <button type="button" disabled={busy} onClick={() => choose()} aria-label={t('新对话')} title={t('新对话')}>
        <HugeiconsIcon icon={NoteEditIcon} size={19} />
      </button>
    </div>}>
    {failed && <p role="alert">{t('此浏览器无法保存对话记录。')}</p>}
    <div className="study-options history-items" key={query}>
      {groups.every(group => !group.length) && <p role="status">{term ? t('没找到相关对话') : t('还没有对话')}</p>}
      {groups.map((group, i) => !!group.length && <section key={i}>
        <h3>{labels[i]}</h3>
        {group.sort((a,b) => b.updated - a.updated).map(chat => {
          const expanded = actions === chat.id;
          return <div key={chat.id}>
            <div className="history-row" data-current={current === chat.id}>
              <button disabled={busy} aria-current={current === chat.id || undefined} title={chat.title} onClick={() => choose(chat)}>
                <HugeiconsIcon icon={chat.pinned ? PinIcon : BubbleChatIcon} size={17} />
                <span className="min-w-0">
                  <bdi className="block truncate">{chat.title}</bdi>
                  <small className="block truncate">{context(chat)}</small>
                </span>
                <time>{(chat.updated >= +today ? time : date).format(chat.updated)}</time>
              </button>
              <button disabled={busy} aria-label={t('管理 {0}', chat.title)} title={t('管理 {0}', chat.title)} aria-expanded={expanded}
                onClick={() => reset(expanded ? '' : chat.id)}>
                <HugeiconsIcon icon={MoreHorizontalIcon} size={19} />
              </button>
            </div>
            {expanded && (edit ? <form className="history-actions" onSubmit={e => {
              e.preventDefault();
              void save(edit === 'delete' ? chat.id : { id: chat.id, title: title.trim() });
            }}>
              {edit === 'delete' ? <span>{t('删除这段对话？')}</span> :
                <input autoFocus required aria-label={t('对话名称')} value={title} maxLength={80} onChange={e => setTitle(e.target.value)} />}
              <button type="button" onClick={() => reset()}>{t('取消')}</button>
              <button type="submit" className={edit === 'delete' ? 'danger' : ''} disabled={busy || (edit === 'rename' && !title.trim())}>
                {edit === 'delete' ? t('确认删除') : t('保存')}
              </button>
            </form> : <div className="history-actions">
              <button disabled={busy} onClick={() => void save({ id: chat.id, pinned: !chat.pinned })}>
                <HugeiconsIcon icon={chat.pinned ? PinOffIcon : PinIcon} size={16} />{chat.pinned ? t('取消置顶') : t('置顶')}
              </button>
              <button disabled={busy} onClick={() => { setTitle(chat.title); setEdit('rename'); }}>
                <HugeiconsIcon icon={Edit02Icon} size={16} />{t('重命名')}
              </button>
              <button disabled={busy} className="danger" onClick={() => setEdit('delete')}>
                <HugeiconsIcon icon={Delete02Icon} size={16} />{t('删除')}
              </button>
            </div>)}
          </div>;
        })}
      </section>)}
    </div>
  </StudyDialog>;
}
