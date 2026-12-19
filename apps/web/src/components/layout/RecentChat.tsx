import { useLayoutEffect, useRef, useState } from 'react';
import { Menu, MenuContent, MenuContextTrigger, MenuItem } from '@ui-sdk/react/menu';
import { HugeiconsIcon } from '@hugeicons/react';
import { Delete02Icon, Edit02Icon, PinIcon } from '@hugeicons/core-free-icons';
import { StudyDialog } from '@/components/ui/StudyDialog';
import type { Chat, ChatEdit } from '@/lib/chatHistory';
import { t } from '@/lib/locale';

type Action = 'rename' | 'delete';
export type EditTarget = { chat: Chat; action: Action };

export function RecentChat({ chat, current, disabled, busy, open, edit }: {
  chat: Chat; current: boolean; disabled: boolean; busy: boolean;
  open: () => void; edit: (target: EditTarget) => void;
}) {
  return <Menu>
    <MenuContextTrigger render={<button type="button" disabled={disabled} />}
      title={chat.title} aria-current={current || undefined} aria-haspopup="menu"
      aria-keyshortcuts="Shift+F10" onClick={open} disabled={disabled}
      onKeyDown={event => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault();
          event.currentTarget.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        }
      }}>
      <bdi className="truncate">{chat.title}</bdi>
      {chat.pinned && <HugeiconsIcon icon={PinIcon} size={14} aria-label={t('已置顶')} />}
    </MenuContextTrigger>
    <MenuContent className="account-options recent-menu" collisionPadding={8} aria-label={t('管理 {0}', chat.title)}>
      <MenuItem onSelect={() => edit({ chat, action: 'rename' })}>
        <HugeiconsIcon icon={Edit02Icon} />{t('重命名')}
      </MenuItem>
      <MenuItem destructive disabled={busy} className="account-logout" onSelect={() => edit({ chat, action: 'delete' })}>
        <HugeiconsIcon icon={Delete02Icon} />{t('删除')}
      </MenuItem>
    </MenuContent>
  </Menu>;
}

export function EditChatDialog({ target, update, close }: {
  target: EditTarget; update: (change: ChatEdit) => Promise<boolean>; close: () => void;
}) {
  const { chat, action } = target;
  const deleting = action === 'delete';
  const [title, setTitle] = useState(chat.title);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      (input.current ?? cancel.current)?.focus();
      input.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <StudyDialog className="edit-chat" title={deleting ? t('删除这段对话？') : t('重命名')}
    busy={saving} close={close}>
    <form onSubmit={async event => {
      event.preventDefault();
      if (saving || (!deleting && !title.trim())) return;
      setSaving(true);
      if (await update(deleting ? chat.id : { id: chat.id, title: title.trim() })) close();
      else { setFailed(true); setSaving(false); }
    }}>
      {deleting ? <bdi className="block wrap-anywhere text-muted-foreground">{chat.title}</bdi>
        : <input ref={input} required maxLength={80} aria-label={t('对话名称')} value={title}
            disabled={saving} onChange={event => setTitle(event.target.value)} />}
      {failed && <p role="alert">{t('此浏览器无法保存对话记录。')}</p>}
      <footer className="mt-5 flex justify-end gap-2">
        <button ref={cancel} type="button" disabled={saving} onClick={close}>{t('取消')}</button>
        <button className={deleting ? "confirm-delete" : "campus-primary"} type="submit" disabled={saving || (!deleting && !title.trim())}>
          {deleting ? t('确认删除') : t('保存')}
        </button>
      </footer>
    </form>
  </StudyDialog>;
}
