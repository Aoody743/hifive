import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowRight01Icon, BookOpen01Icon } from '@hugeicons/core-free-icons';
import { t, useLanguage } from '@/lib/locale';
import { LessonActivityContext, useLessonActive } from '@/lib/lessonActivity';
import '@/pages/home.css';

type Item = {label:string; icon:typeof BookOpen01Icon; content:ReactNode};

export function LessonDeck({items}: {items:Item[]}) {
  const en = useLanguage() === 'en';
  const parentActive = useLessonActive();
  const id = useId();
  const [index, select] = useState(0);
  const [visited, visit] = useState(() => new Set([0]));
  const selected = Math.max(0,Math.min(index,items.length-1));
  const [overflow, setOverflow] = useState(false);
  const tabs = useRef<HTMLDivElement>(null);
  const showTabs = items.length > 1;
  useLayoutEffect(() => {
    const list = tabs.current;
    if (!list) return;
    const active = list.children[selected] as HTMLElement;
    if (!active) return;
    const fit = () => {
      const scrollable = list.scrollWidth > list.clientWidth;
      setOverflow(scrollable);
      if (scrollable) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
    };
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    observer.observe(active);
    fit();
    return () => observer.disconnect();
  }, [selected, en, showTabs, items.length]);
  function choose(i: number) {
    select(i);
    visit(current => current.has(i) ? current : new Set([...current,i]));
  }
  function move(i: number) {
    if (!items.length) return;
    const next = (i + items.length) % items.length;
    choose(next);
    (tabs.current?.children[next] as HTMLButtonElement | undefined)?.focus({preventScroll:true});
  }
  if (!items.length) return null;
  const previous = en ? 'Previous example' : '上一个示例';
  const next = en ? 'Next example' : '下一个示例';
  return <section className="lesson-demo" aria-label={t('学习示例')}>
    {showTabs && <div className="lesson-nav">
      <div className="home-choices" ref={tabs} role="tablist" aria-label={t('学习示例')}
        onKeyDown={event => {
          const target = { ArrowLeft:selected-1, ArrowRight:selected+1, Home:0, End:items.length-1 };
          if (!Object.hasOwn(target,event.key)) return;
          event.preventDefault();
          move(target[event.key as keyof typeof target]);
        }}>
        {items.map(({label,icon},i) => <button type="button" key={i} role="tab" id={`${id}-${i}`} aria-controls={`${id}-panel-${i}`}
          aria-selected={selected===i} tabIndex={selected===i ? 0 : -1} onClick={()=>choose(i)}>
          <HugeiconsIcon icon={icon} size={19} aria-hidden />{label}
        </button>)}
      </div>
      {overflow && <>
        <button type="button" className="lesson-prev" title={previous} aria-label={previous} tabIndex={-1} onClick={()=>move(selected-1)}><HugeiconsIcon icon={ArrowLeft01Icon} size={20}/></button>
        <button type="button" className="lesson-next" title={next} aria-label={next} tabIndex={-1} onClick={()=>move(selected+1)}><HugeiconsIcon icon={ArrowRight01Icon} size={20}/></button>
      </>}
    </div>}
    {items.map(({content},i) =>
      <article key={i} id={`${id}-panel-${i}`} role={showTabs?'tabpanel':undefined}
        aria-labelledby={showTabs?`${id}-${i}`:undefined} tabIndex={showTabs && selected===i ? 0 : undefined}
        hidden={selected!==i} style={selected!==i ? {display:'none'} : undefined}>
        <LessonActivityContext.Provider value={parentActive && selected===i}>
          {visited.has(i) || selected===i ? content : null}
        </LessonActivityContext.Provider>
      </article>)}
  </section>;
}
