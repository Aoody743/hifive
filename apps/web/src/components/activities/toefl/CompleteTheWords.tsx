import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { ActivityResult, ActivitySegment } from '@hfi/shared';
import { activityGaps, adjacentGapIndex, normalizeGapAnswer, shouldAdvanceGap, type ActivityGap } from '@/lib/activities';

export interface CompleteTheWordsHandle { focus: (id: string) => void }

function GapInput({ gap, position, count, value, disabled, current, en, register, onFocus, onChange, move }: {
  gap: ActivityGap; position: number; count: number; value: string; disabled: boolean; current: boolean; en: boolean;
  register: (node: HTMLInputElement | null) => void; onFocus: () => void;
  onChange: (value: string) => void; move: (position: number) => void;
}) {
  const composing = useRef(false);
  const latest = useRef(value);
  const [composition, setComposition] = useState<string | null>(null);
  if (!composing.current) latest.current = value;
  function commit(raw: string) {
    const next = normalizeGapAnswer(raw, gap.missingLength);
    const advance = shouldAdvanceGap(latest.current, next, gap.missingLength);
    latest.current = next;
    onChange(next);
    if (advance && position + 1 < count) move(position + 1);
  }
  return <input ref={register} lang={en ? 'en' : 'zh-CN'}
    aria-label={en ? `Question ${position + 1}, ${gap.prefix}, ${gap.missingLength} missing letters`
      : `第 ${position + 1} 空，词首 ${gap.prefix}，缺失 ${gap.missingLength} 个字母`}
    autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} inputMode="text"
    maxLength={gap.missingLength} value={composition ?? value} disabled={disabled}
    onFocus={onFocus}
    onCompositionStart={event => { composing.current = true; setComposition(event.currentTarget.value); }}
    onCompositionEnd={event => {
      composing.current = false;
      setComposition(null);
      commit(event.currentTarget.value);
    }}
    onBlur={event => {
      if (!composing.current) return;
      composing.current = false;
      setComposition(null);
      const next = normalizeGapAnswer(event.currentTarget.value, gap.missingLength);
      latest.current = next;
      onChange(next);
    }}
    onChange={event => {
      if (composing.current || (event.nativeEvent as InputEvent).isComposing) setComposition(event.currentTarget.value);
      else commit(event.currentTarget.value);
    }}
    onKeyDown={event => {
      if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const input = event.currentTarget;
      const next = adjacentGapIndex(event.key, input.selectionStart ?? 0, input.selectionEnd ?? 0, input.value.length, position, count);
      if (next !== null) { event.preventDefault(); move(next); }
    }} style={{ width: `max(2.1ch, ${gap.missingLength}ch)` }} className="activity-gap-input" data-current={current} />;
}

export function CompleteTheWords({ passage, result, answers, disabled, activeGap, onFocus, onChange, en, ref }: {
  passage: ActivitySegment[]; result?: ActivityResult; answers: Record<string, string>; disabled: boolean;
  activeGap: string; onFocus: (id: string) => void; onChange: (id: string, value: string) => void; en: boolean;
  ref?: Ref<CompleteTheWordsHandle>;
}) {
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const gaps = activityGaps(passage);
  function focus(id: string) {
    const input = inputs.current.get(id);
    if (!input || input.disabled) return;
    onFocus(id);
    input.focus({ preventScroll: true });
    input.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
  }
  useImperativeHandle(ref, () => ({ focus }));
  return <article className="activity-passage" lang="en" aria-label={en ? 'Reading passage' : '阅读短文'}>
    {passage.map((segment, index) => {
      if (segment.type === 'text') return <span key={`text-${index}`}>{segment.value}</span>;
      const position = gaps.findIndex(gap => gap.id === segment.id);
      const graded = result?.items.find(item => item.gapId === segment.id);
      return <span className="activity-gap" data-state={graded ? graded.correct ? 'correct' : 'incorrect' : 'ungraded'} key={segment.id}>
        <span className="activity-prefix">{segment.prefix}</span>
        {graded ? <span className="activity-answer">{graded.answer.slice(segment.prefix.length)}</span> : <GapInput gap={segment}
          position={position} count={gaps.length} value={answers[segment.id] ?? ''} disabled={disabled} current={activeGap === segment.id} en={en}
          register={node => { if (node) inputs.current.set(segment.id, node); else inputs.current.delete(segment.id); }}
          onFocus={() => onFocus(segment.id)} onChange={value => onChange(segment.id, value)} move={index => focus(gaps[index].id)} />}
      </span>;
    })}
  </article>;
}
