import { memo, useRef } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { mathMarkdown, mathParts } from '@/lib/chatMath';
import { Formula } from './Formula';
import { HandStatus } from './HandStatus';
import { answerParts, diagramImage } from '@/lib/chatDiagram';
import type { FigureSpec } from '@/lib/chatFigure';
import { StudyFigure } from './StudyFigure';
import { SceneFigure } from './SceneFigure';
import { LessonDeck } from './LessonDeck';
import { parseScene, parseWidget } from '@/lib/scene';
import { figureContentBlocked, figureTextBlocked } from '@/lib/scenePolicy';
import { FigureRefusal } from './FigureRefusal';
import { Atom01Icon, ChartLineData01Icon, Calculator01Icon, BookOpen01Icon, CodeSquareIcon } from '@hugeicons/core-free-icons';
import { t, useLanguage } from '@/lib/locale';
import './answer-markdown.css';

// Only explicit web destinations. Never load remote images, local paths or
// custom URL schemes from a model response. Raw HTML stays escaped by default.
function webUrl(input: string) {
  if (!/^https?:\/\//i.test(input)) return '';
  try {
    const url = new URL(input);
    return url.username || url.password ? '' : url.href;
  } catch { return ''; }
}

const components: Components = {
  pre: ({ node, children }) => {
    const code = node?.children[0];
    const classes = code?.type === 'element' && code.properties.className;
    return Array.isArray(classes) && classes.includes('math-display') ? <>{children}</> : <pre>{children}</pre>;
  },
  code: ({ className, children }) => {
    if (/language-(?:hifi(?:-ui|-draw)?|svg)\b/i.test(className??'') && figureTextBlocked(String(children))) {
      return <FigureRefusal inline/>;
    }
    if (className?.includes('math-inline') || className?.includes('math-display')) {
      return <Formula tex={String(children).trim()} display={className.includes('math-display')} />;
    }
    return <code className={className}>{children}</code>;
  },
  a: ({ href, children }) => href
    ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>
    : <>{children}</>,
  img: ({ alt }) => alt ? <span>[{alt}]</span> : null,
  table: ({ children }) => (
    <div className="answer-table" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
};

export const QuestionText = memo(function QuestionText({ text }: { text: string }) {
  return <>{mathParts(text).map((part, i) => part.display === undefined ? part.text :
    <Formula key={i} tex={part.text} display={part.display} />)}</>;
});

function Source({ text }: { text: string }) {
  if (figureTextBlocked(text)) return <FigureRefusal/>;
  return <pre><code className="language-svg">{text}</code></pre>;
}

const Diagram = memo(function Diagram({ text }: { text: string }) {
  useLanguage();
  if (figureTextBlocked(text)) return <FigureRefusal/>;
  const image = diagramImage(text);
  if (!image) return <Source text={text} />;
  return <figure className="answer-diagram">
    <img src={image.src} width={image.width} height={image.height} alt={image.title || t('示意图')} />
    <details>
      <summary>{t('查看 SVG 源码')}</summary>
      <Source text={text} />
    </details>
  </figure>;
});

export const AnswerMarkdown = memo(function AnswerMarkdown({ text, streaming, onFigureChange }: {
  text: string; streaming: boolean; onFigureChange?: (changes: Map<number, FigureSpec>) => void;
}) {
  useLanguage();
  const changes = useRef(new Map<number, FigureSpec>());
  const parts = answerParts(text, streaming);
  let counter = 0, through = -1;
  return <div className="answer-markdown">
    {parts.map((part, i) => {
      if (i <= through) return null;
      if (part.kind === 'interactive') {
        const items = [];
        for (let j=i; parts[j]?.kind==='interactive'; j++) {
          const index = counter++;
          const block = parts[j].text;
          const scene = parseWidget(block) ?? parseScene(block);
          const restricted = figureTextBlocked(block) || !!scene && figureContentBlocked(scene);
          const saved = changes.current.get(index);
          const change = (next:FigureSpec) => {
            changes.current.set(index,next);
            onFigureChange?.(changes.current);
          };
          const label: string = restricted ? t('示意图') :
            scene?.tab || scene?.title.slice(0,14) || `${t('示意图')} ${items.length+1}`;
          const icon = /代码|编程|code|java|python/i.test(label) ? CodeSquareIcon :
            /物理|波|光|physics/i.test(label) ? Atom01Icon : /数学|面积|函数|单位圆|math/i.test(label)
            ? Calculator01Icon : /经济|税|econ/i.test(label) ? ChartLineData01Icon : BookOpen01Icon;
          items.push({label,icon,content:restricted ? <FigureRefusal key={block}/> : scene
            ? <SceneFigure key={block} block={block} saved={saved?.type==='scene'||saved?.type==='ui'?saved:undefined} change={change}/>
            : <StudyFigure key={block} block={block} change={change}/>});
          through=j;
          if (parts[j+1]?.kind==='markdown' && !parts[j+1].text.trim()) j++;
        }
        return <div className="home generated-lessons" key={i}><LessonDeck items={items}/></div>;
      }
      if (part.kind === 'drawing') return <Diagram key={i} text={part.text} />;
      if (part.kind === 'source') return <Source key={i} text={part.text} />;
      if (part.kind === 'pending') return <HandStatus key={i} drawing>{t('正在绘图…')}</HandStatus>;
      return <Markdown key={i} remarkPlugins={[[remarkGfm, { singleTilde: false }], [remarkMath, { singleDollarTextMath: false }]]} urlTransform={webUrl} components={components}>
        {mathMarkdown(part.text)}
      </Markdown>;
    })}
  </div>;
});
