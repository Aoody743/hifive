import { useState } from 'react';
import { LessonDeck } from '@/components/ui/LessonDeck';
import { courses } from '@hfi/shared';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight02Icon, BookOpen01Icon, Calculator01Icon, ChartLineData01Icon, ChatGptIcon, ClaudeIcon, DeepseekIcon, File02Icon, CodeSquareIcon, Atom01Icon, Globe02Icon } from '@hugeicons/core-free-icons';
import { CourseDirectory, CourseIcon } from '@/components/ui/CourseDirectory';
import { courseDocument } from '@/lib/courseLibrary';
import { courseName } from '@/components/ui/CourseSelect';
import '@fontsource/caveat/latin-600.css';
import { HfiLogo } from '@/components/ui/HfiLogo';
import { t, useLanguage } from '@/lib/locale';
import { GuestTools } from './GuestTools';
import { ThinkingDemo } from './ThinkingDemo';
import { Calculus, Economics } from './MathLessons';
import { HistoryNotes } from './HumanitiesLessons';
import { Physics, Java, Literature } from './StudyLessons';
import './home.css';

const models = [
  { name: 'GPT-6.3 Astra', icon: ChatGptIcon },
  { name: 'Claude Opus 5.5', icon: ClaudeIcon },
];

function CampusFeatures() {
  const en = useLanguage() === 'en';
  const [selected, select] = useState(() => courses.find(c => c.id === 'physics-2')?.id ?? courses[0].id);
  const { question, answer, file } = courses.find(c => c.id === selected)!.example[en ? 'en' : 'zh'];
  const ap = courses.filter(c => c.group === 'ap').length;
  return <section className="campus-feature">
    <h2>{en ? <><em>{courses.length}</em> courses at HFI</> : <>覆盖 <em>{courses.length}</em> 门 HFI 课程</>}</h2>
    <p>{en ? `${ap} AP courses and ${courses.length-ap} other courses. Each has a custom preset, plus notes and files from classmates.`
      : `${ap} 门 AP，${courses.length-ap} 门其他课程。每门课都有定制预设，同学分享的笔记和资料也按课程归档。`}</p>
    <div className="campus-columns">
      <CourseDirectory selected={selected} choose={select} />
      <div aria-live="polite" aria-atomic="true">
        <div className="course-preview" key={selected}>
        <h3><CourseIcon id={selected} />{courseName(selected)}</h3>
        <blockquote>{question}</blockquote>
        <div className="sample-response"><HfiLogo variant="mark" /><p>{answer}</p></div>
        <a className="sample-file" href={courseDocument(selected, file.name)} target="_blank" rel="noopener noreferrer">
          <HugeiconsIcon icon={File02Icon} size={30} color="var(--blue)" aria-hidden />
          <div><small>{en ? 'Course material on GitHub' : 'GitHub 课程资料'}</small>{file.title}</div>
          <HugeiconsIcon icon={ArrowRight02Icon} size={18} aria-hidden />
        </a>
        </div>
      </div>
    </div>
  </section>;
}

function Comparison() {
  const en = useLanguage() === 'en';
  const [other, setOther] = useState(0);
  const products = [
    {name: 'ChatGPT', icon: ChatGptIcon},
    {name: 'DeepSeek', icon: DeepseekIcon},
  ];
  const rows = en ? [
    ['Find a course', `Browse ${courses.length} courses by grade and subject`, 'Create and name a project', 'Describe the course in chat'],
    ['Course instructions', 'Selecting a course applies its custom preset', 'Set instructions for each project', 'Give instructions in chat'],
    ['Class materials', 'Find classmates’ files by course', 'Join a shared project', 'Upload files to a chat'],
    ['Ask about notes', 'Start a course chat from a note in one click', 'Ask about a file in the project', 'Paste or upload the note'],
  ] : [
    ['选择课程', `按年级和学科筛选 ${courses.length} 门课`, '创建项目并命名', '在对话中说明课程背景'],
    ['课程要求', '选课后自动带入定制预设', '为每个项目设置指令', '在对话中说明要求'],
    ['同学的资料', '按课程查找同学分享的原文件', '加入同学共享的项目', '将文件上传到对话'],
    ['笔记追问', '从广场笔记一键进入对应课程追问', '针对项目中的文件提问', '粘贴或上传笔记后提问'],
  ];
  return <section className="home-comparison" data-other={other}>
    <h2 id="compare-heading">{en ? 'Why HiFive for HFI?' : '在 HFI，为什么用 HiFive？'}</h2>
    <div className="compare-choice" role="group" aria-label={en ? 'Compare with' : '选择对比产品'}>
      {products.map(({name}, i) => <button key={name} aria-pressed={other === i} onClick={() => setOther(i)}>{name}</button>)}
    </div>
    <table aria-labelledby="compare-heading">
      <thead><tr>
        <td />
        <th scope="col"><HfiLogo /></th>
        {products.map(({name, icon}) => <th key={name} scope="col"><span>
          <HugeiconsIcon icon={icon} size={24} color={name === 'DeepSeek' ? 'var(--blue)' : 'currentColor'} aria-hidden />
          {name}
        </span></th>)}
      </tr></thead>
      <tbody>
        <tr>
          <th scope="row">{en ? 'Model lineup' : '模型配置'}</th>
          <td>
            <div className="model-benefit">{en ? 'Two flagship models' : 'GPT 与 Claude 双旗舰'}</div>
            {models.map(({name}) => <div key={name}>{name}</div>)}
          </td>
          <td>GPT-5.6 Luna</td>
          <td>DeepSeek V4.1 Flash<br />DeepSeek V4 Pro</td>
        </tr>
        {rows.map(([task, ...cells]) => <tr key={task}>
          <th scope="row">{task}</th>{cells.map((text, i) => <td key={i}>{text}</td>)}
        </tr>)}
        <tr>
          <th scope="row">{en ? 'Pricing' : '费用'}</th>
          <td>{en ? 'Permanently free' : '永久免费'}</td>
          <td>{en ? 'Some advanced features require a paid plan' : '部分高级功能需付费'}</td>
          <td>{en ? 'Free plan has usage limits' : '免费版额度有限'}</td>
        </tr>
      </tbody>
    </table>
    <StartChat />
  </section>;
}

function StartChat() {
  return <a href="/login" className="guest-primary">{t('开始对话')}<HugeiconsIcon icon={ArrowRight02Icon} size={19} /></a>;
}

function LessonDemo() {
  const en = useLanguage() === 'en';
  const examples = [
    {label:t('AP 微观经济'), icon:ChartLineData01Icon, content:Economics},
    {label:en ? 'Physics lab' : '物理实验', icon:Atom01Icon, content:Physics},
    {label:en ? 'Close reading' : '英文精读', icon:BookOpen01Icon, content:Literature},
    {label:t('AP 微积分'), icon:Calculator01Icon, content:Calculus},
    {label:en ? 'Java tracing' : 'Java 纠错', icon:CodeSquareIcon, content:Java},
    {label:en ? 'World history' : '世界史史料', icon:Globe02Icon, content:HistoryNotes},
  ];
  return <LessonDeck items={examples.map(({content: Lesson,...tab}) => ({...tab,content:<Lesson />}))} />;
}

export function HomePage() {
  useLanguage();
  return <main className="guest home">
    <GuestTools />
    <div className="home-intro">
      <h1><img src="/hifive.svg" width="100" height="100" alt="" />HiFive</h1>
      <p>{t('HFI专有的AI助手')}</p>
      <StartChat />
    </div>
    <LessonDemo />
    <CampusFeatures />
    <ThinkingDemo />
    <Comparison />
    <footer><HfiLogo size="sm" /><span>For HFI students</span></footer>
  </main>;
}
