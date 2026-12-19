import { HugeiconsIcon } from '@hugeicons/react';
import { File01Icon, PlayIcon } from '@hugeicons/core-free-icons';
import { useQuery } from '@tanstack/react-query';
import type { ActivitySummary, PublicActivity } from '@hfi/shared';
import { navigateActivity } from '@/lib/router';
import { useLanguage } from '@/lib/locale';
import { useAuthStore } from '@/lib/auth';
import { apiRequest } from '@/lib/api';
import { activityGaps } from '@/lib/activities';

export function ActivityFileCard({ activity, sourceChatId, disabled = false }: { activity: ActivitySummary; sourceChatId?: string; disabled?: boolean }) {
  const en = useLanguage() === 'en';
  const userId = useAuthStore(state => state.user?.id);
  const { data } = useQuery({
    queryKey: ['activity-status', userId, activity.id],
    queryFn: async () => (await apiRequest<PublicActivity>(`/api/v1/activities/${encodeURIComponent(activity.id)}`)).data,
    enabled: !!userId && !disabled,
    staleTime: 0,
    retry: false,
  });
  const attempt = data?.latestAttempt;
  const gaps = data ? activityGaps(data.spec.passage) : [];
  const completed = gaps.filter(gap => (attempt?.responses[gap.id] ?? '').length === gap.missingLength).length;
  const status = attempt?.status === 'submitted' && attempt.result ? `${en ? 'Completed' : '已完成'} ${attempt.result.correct}/${attempt.result.total}`
    : attempt?.status === 'in_progress' ? `${en ? 'Continue' : '继续'} ${completed}/${gaps.length}` : '';
  return <a className="activity-file" href={disabled ? undefined : `/activities/${encodeURIComponent(activity.id)}`} aria-disabled={disabled || undefined}
    onClick={event => {
      if (disabled) { event.preventDefault(); return; }
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigateActivity(activity.id, undefined, { chatId: sourceChatId });
    }}>
    <span className="activity-file-mark" aria-hidden="true"><HugeiconsIcon icon={File01Icon} size={22} /></span>
    <span className="activity-file-copy">
      <span className="activity-file-title">{activity.title}</span>
      <span className="activity-file-meta">TOEFL · {en ? 'Original practice' : '原创练习'}{status ? ` · ${status}` : ''}</span>
    </span>
    <span className="activity-file-open"><HugeiconsIcon icon={PlayIcon} size={18} aria-hidden="true" />
      <span>{attempt?.status === 'in_progress' ? en ? 'Continue' : '继续' : en ? 'Open' : '打开'}</span></span>
  </a>;
}
