import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight01Icon, StarIcon } from '@hugeicons/core-free-icons';
import { toast } from '@/components/liquid-glass/glass-toast';
import { CampusHeading } from '@/components/ui/CourseBrowser';
import { migrateCourseId, type Course } from '@hfi/shared';
import { byId, catalog, courseName } from '@/components/ui/CourseSelect';
import { CoursePicker } from '@/components/ui/StudyTools';
import { useAuthStore } from '@/lib/auth';
import type { Chat } from '@/lib/chatHistory';
import { inPlan, type CoursePlan } from '@/lib/coursePlan';
import { useLanguage } from '@/lib/locale';
import { navigate } from '@/lib/router';
import { LearnDashboard } from './LearnDashboard';
import './learn.css';

export function LearnPage({ plan, open, chats, historyFailed }: {
  plan: CoursePlan; open: (id: string, chat?: Chat, question?: string) => void;
  chats: Chat[]; historyFailed: boolean;
}) {
  const en = useLanguage() === 'en';
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const next = new Date(today);
    next.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setToday(new Date()), next.getTime() - Date.now());
    return () => window.clearTimeout(timer);
  }, [today]);
  const key = `hfi-stars:${useAuthStore(s => s.user!.id)}`;
  const [stars, setStars] = useState<string[]>(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(ids) ? ids.filter(id => typeof id === 'string').map(id => migrateCourseId(id, plan.grade === 'Y10' ? plan.program : '')).filter(id => byId.has(id)) : [];
    } catch { return []; }
  });
  const [browsing, setBrowsing] = useState(false);
  const available = catalog.filter(c => inPlan(c, plan))
    .sort((a, b) => Number(stars.includes(b.id)) - Number(stars.includes(a.id)));
  const toggleStar = (id: string) => {
    const updated = stars.includes(id) ? stars.filter(s => s !== id) : [...stars, id];
    setStars(updated);
    try { localStorage.setItem(key, JSON.stringify(updated)); }
    catch { toast({ title: en ? 'Could not save stars in this browser.' : '当前浏览器无法保存星标。' }); }
  };
  const editPlan = () => navigate('/preferences', { tab: 'courses' });
  return <div className="campus-page learn-page">
    <CampusHeading title={en ? 'My courses' : '我的课程'}>
      <button className="browse-courses" aria-haspopup="dialog" onClick={() => setBrowsing(true)}>
        {en ? 'More courses' : '查看更多课程'}<HugeiconsIcon icon={ArrowRight01Icon} size={15} aria-hidden />
      </button>
    </CampusHeading>
    {available.length ? <ul className="my-courses">
      {available.map(course => {
        const active = stars.includes(course.id);
        const star = active ? (en ? 'Unstar' : '取消星标') : (en ? 'Star' : '添加星标');
        const name = courseName(course.id);
        return <li key={course.id}>
          <button className="course-enter" data-course={course.id} aria-label={name}
            onClick={() => open(course.id)} title={course.en}>
            <span className="course-cover" aria-hidden data-art={coverArt(course)} />
            <span>{name}</span>
          </button>
          <button className="course-star" aria-pressed={active} aria-label={`${star} ${name}`}
            title={star} onClick={() => toggleStar(course.id)}>
            <HugeiconsIcon size={16} icon={StarIcon} strokeWidth={1.7} fill={active ? 'currentColor' : 'none'} />
          </button>
        </li>;
      })}
    </ul> : <div className="course-empty">
      <button className="campus-secondary" onClick={editPlan}>{en ? 'Choose courses' : '选择课程'}</button>
    </div>}
    {browsing && <CoursePicker selected="" ongoing={false} close={() => setBrowsing(false)}
      choose={id => { setBrowsing(false); open(id); }} />}
    <LearnDashboard today={today} courses={available} chats={chats} historyFailed={historyFailed} open={open} />
  </div>;
}

const courseArt: Record<string, string> = {
  'ap-english-literature': 'quill', 'ap-english-language': 'typewriter',
  'english-literature': 'classics', 'chinese-literature': 'scroll',
  'english-11': 'classics', 'english-12': 'analysis',
  eap: 'academic', ecc: 'mic', cp: 'analysis',
  'ap-physics-c-em': 'magnet', 'ap-physics-c-mechanics': 'cradle',
  'ap-environmental-science': 'leaves', 'ap-statistics': 'chart',
  'ap-psychology': 'brain', 'ap-music-theory': 'music', 'ap-calculus-ab': 'calculator',
  'ap-seminar': 'mic', 'ap-research': 'analysis',
};

function coverArt({ id, subject, group }: Course) {
  const art = courseArt[id.replace(/^y\d+-/, '')];
  if (art) return art;
  if (id.includes('physics')) return 'atom';
  if (id.includes('biology')) return 'dna';
  if (/computer|cybersecurity/.test(id)) return 'computer';
  if (/economics|business/.test(id)) return 'economics';
  if (id === 'ap-art-history') return 'art';
  if (/geography|world-history/.test(id) || group === 'languages') return 'globe';
  if (subject === 'math' || subject === 'science' || subject === 'society') return subject;
  return 'book';
}
