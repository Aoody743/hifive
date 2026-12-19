import type { Course } from '@hfi/shared';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Atom01Icon, BookOpenTextIcon, BookSearchIcon, BrainIcon, BubbleChatIcon, ChartColumnIcon,
  ChartIncreaseIcon, CodeIcon, DnaIcon, FeatherIcon, Flag01Icon, FlaskConicalIcon, FunctionOfXIcon,
  GlobeIcon, Leaf01Icon, Legal01Icon, Magnet01Icon, MapsIcon, MusicNote01Icon, PaintBoardIcon,
  PendulumIcon, PencilLineIcon, PiIcon, PieChartIcon, QuillWrite01Icon, Search01Icon, ShieldCheckIcon,
  TextIcon, UserGroupIcon, Wallet01Icon,
} from '@hugeicons/core-free-icons';
import { SubjectGlyph } from './CourseBrowser';

const icons: Record<string, typeof PiIcon> = {
  Mathematics: PiIcon, Physics: Atom01Icon, Biology: DnaIcon, Chemistry: FlaskConicalIcon,
  'English Literature': BookOpenTextIcon, EAP: Search01Icon, 'General English': TextIcon, 'Chinese Literature': QuillWrite01Icon,
  'English 11': BookSearchIcon, 'English 12': PencilLineIcon,
  cp: BookSearchIcon, ecc: BubbleChatIcon,
  'ap-calculus-ab': FunctionOfXIcon, 'ap-calculus-bc': FunctionOfXIcon, 'ap-statistics': ChartColumnIcon,
  'ap-physics-2': Atom01Icon, 'ap-physics-c-em': Magnet01Icon, 'ap-physics-c-mechanics': PendulumIcon,
  'ap-biology': DnaIcon, 'ap-chemistry-ken': FlaskConicalIcon, 'ap-chemistry-cj': FlaskConicalIcon, 'ap-environmental-science': Leaf01Icon,
  'ap-computer-science-a': CodeIcon, 'ap-cybersecurity': ShieldCheckIcon,
  'ap-english-language': PencilLineIcon, 'ap-english-literature': FeatherIcon,
  'ap-european-history': Legal01Icon, 'ap-human-geography': MapsIcon, 'ap-psychology': BrainIcon,
  'ap-us-history': Flag01Icon, 'ap-world-history': GlobeIcon, 'ap-seminar': UserGroupIcon, 'ap-research': Search01Icon,
  'ap-business': Wallet01Icon, 'ap-macroeconomics': ChartIncreaseIcon, 'ap-microeconomics': PieChartIcon,
  'ap-art-history': PaintBoardIcon, 'ap-music-theory': MusicNote01Icon,
};
const languageMarks: Record<string, string> = { french: 'Fr', german: 'De', spanish: 'Es', japanese: 'あ' };

export function CourseMark({ course, size = 20 }: { course: Course; size?: number }) {
  const glyph = icons[course.id] ?? icons[course.en.replace(/^Y\d+ /, '').replace(/ \([34]-year\)$/, '')];
  return <span className="course-mark" aria-hidden data-subject={course.subject}>
    {languageMarks[course.id] ?? (glyph ? <HugeiconsIcon icon={glyph} size={size} strokeWidth={1.7} />
      : <SubjectGlyph subject={course.subject} size={size} />)}
  </span>;
}
