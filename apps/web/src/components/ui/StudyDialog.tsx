import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowExpandIcon, ArrowShrinkIcon, Cancel01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { t, useLanguage } from '@/lib/locale';
import '@/pages/study.css';

interface StudyDialogProps {
  title: ReactNode;
  actions?: ReactNode;
  close?: () => void;
  children: ReactNode;
  className?: string;
  busy?: boolean;
  dismissOutside?: boolean;
  expandable?: boolean;
}

export function StudyDialog({
  title, actions, close, children, className = '', busy = false, dismissOutside = true, expandable = false,
}: StudyDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const en = useLanguage() === 'en';
  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(false);
  const fitRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const workspace = dialog.closest('main');
    // Mobile keyboards can shrink and pan the visual viewport without changing dvh.
    const viewport = window.visualViewport;
    const fit = () => {
      const visible = viewport?.scale === 1 ? viewport : null;
      const viewportHeight = visible?.height ?? window.innerHeight;
      const viewportTop = visible?.offsetTop ?? 0;
      const bounds = expandedRef.current ? workspace?.getBoundingClientRect() : undefined;
      const top = Math.max(viewportTop, bounds?.top ?? 0);
      const bottom = Math.min(viewportTop + viewportHeight, bounds?.bottom ?? window.innerHeight);
      const height = Math.max(0, bottom - top);
      dialog.style.insetBlock = `${top}px ${Math.max(0, window.innerHeight - bottom)}px`;
      dialog.style.setProperty('--study-workspace-left', `${Math.max(0, bounds?.left ?? 0)}px`);
      dialog.style.setProperty('--study-workspace-right', `${Math.max(0, window.innerWidth - (bounds?.right ?? window.innerWidth))}px`);
      dialog.style.setProperty('--study-height', `${height}px`);
      dialog.toggleAttribute('data-short', height < 430);
      dialog.querySelector('textarea:focus, input:focus')?.scrollIntoView({ block: 'nearest' });
    };
    fitRef.current = fit;
    fit();
    (viewport ?? window).addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    const resize = new ResizeObserver(fit);
    if (workspace && expandable) resize.observe(workspace);
    dialog.showModal();
    if (!close) dialog.focus({ preventScroll: true });
    if (matchMedia('(pointer: fine)').matches) dialog.querySelector<HTMLInputElement>('input[type=search]')?.focus();
    return () => {
      (viewport ?? window).removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      resize.disconnect();
      dialog.close();
    };
  }, []);
  useLayoutEffect(() => {
    expandedRef.current = expanded;
    fitRef.current();
  }, [expanded]);
  useLayoutEffect(() => {
    // Submitting a form can disable every focusable control at once.
    if (busy) ref.current?.focus({ preventScroll: true });
  }, [busy]);
  const expandLabel = expanded ? en ? 'Restore preview' : '还原预览' : en ? 'Expand preview' : '放大预览';
  return <dialog ref={ref} className={`study-dialog ${className}`} data-expanded={expanded || undefined}
    aria-labelledby={heading} aria-busy={busy || undefined}
    onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
    onCancel={event => { event.preventDefault(); if (!busy) { if (expanded) setExpanded(false); else close?.(); } }}
    onClick={event => { if (!busy && dismissOutside && event.target === event.currentTarget) close?.(); }}>
    <div className="study-panel">
      <header>
        <h2 id={heading}>{title}</h2>
        {actions}
        {expandable && <button type="button" className="study-expand shell-icon" aria-label={expandLabel}
          title={expandLabel} aria-pressed={expanded} disabled={busy} onClick={() => setExpanded(!expanded)}>
          <HugeiconsIcon icon={expanded ? ArrowShrinkIcon : ArrowExpandIcon} size={19} aria-hidden />
        </button>}
        {close && <button type="button" className="study-x" aria-label={t('关闭')} title={t('关闭')} disabled={busy} onClick={close}>
          <HugeiconsIcon icon={Cancel01Icon} size={20} />
        </button>}
      </header>
      {children}
    </div>
  </dialog>;
}
