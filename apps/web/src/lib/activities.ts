import type { ActivityAttempt, ActivitySegment } from '@hfi/shared';

export type ActivityGap = Extract<ActivitySegment, { type: 'gap' }>;

export const activityGaps = (passage: ActivitySegment[]) => passage.filter((part): part is ActivityGap => part.type === 'gap');

export function responseSignature(responses: Record<string, string>) {
  return JSON.stringify(Object.entries(responses).filter(([, value]) => value !== '').sort(([a], [b]) => a.localeCompare(b)));
}

export const activityDraftKey = (userId: string, attemptId: string) => `hfi-activity-draft:${userId}:${attemptId}`;

export function restoreActivityDraft(raw: string | null, attempt: ActivityAttempt, passage: ActivitySegment[]) {
  if (!raw || raw.length > 32_768 || attempt.status !== 'in_progress') return null;
  try {
    const cached: unknown = JSON.parse(raw);
    if (!cached || typeof cached !== 'object' || !('baseVersion' in cached) || !('responses' in cached)) return null;
    const { baseVersion, responses } = cached;
    if (!Number.isSafeInteger(baseVersion) || (baseVersion as number) < 0 || !responses || typeof responses !== 'object' || Array.isArray(responses)) return null;
    const gaps = new Map(activityGaps(passage).map(gap => [gap.id, gap.missingLength]));
    if (!Object.entries(responses).every(([id, value]) => gaps.has(id) && typeof value === 'string'
      && /^[a-z]*$/i.test(value) && value.length <= gaps.get(id)!)) return null;
    const draft = { ...responses } as Record<string, string>;
    if (responseSignature(draft) === responseSignature(attempt.responses)) return null;
    return { responses: draft, conflict: baseVersion !== attempt.version };
  } catch {
    return null;
  }
}

export function normalizeGapAnswer(value: string, missingLength: number) {
  return value.replace(/[^a-z]/gi, '').slice(0, missingLength);
}

export function shouldAdvanceGap(previous: string, value: string, missingLength: number) {
  return previous.length < missingLength && value.length === missingLength;
}

export function adjacentGapIndex(key: string, position: number, selectionEnd: number, valueLength: number, index: number, count: number) {
  if (position !== selectionEnd) return null;
  if ((key === 'ArrowRight' && position === valueLength) || key === 'Enter') return index + 1 < count ? index + 1 : null;
  if ((key === 'ArrowLeft' && position === 0) || (key === 'Backspace' && valueLength === 0)) return index > 0 ? index - 1 : null;
  return null;
}

export function activityElapsed(attempt: ActivityAttempt, now: number) {
  const end = attempt.status === 'submitted' ? Date.parse(attempt.result?.submittedAt ?? attempt.updatedAt) : now;
  const duration = Math.floor((end - Date.parse(attempt.startedAt)) / 1000);
  const seconds = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
