import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { RefreshCcwIcon, PlayIcon, PauseIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { diagramImage } from '@/lib/chatDiagram';
import { figureFontFamilies, parseScene, parseWidget, type Frame, type Scene, type Annotation, type Widget } from '@/lib/scene';
import { WidgetBody } from './WidgetBody';
import '@fontsource/caveat/latin-600.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import { useLanguage } from '@/lib/locale';
import { Formula } from './Formula';
import { HandStatus } from './HandStatus';
import { mathParts } from '@/lib/chatMath';
import { figureContentBlocked, figureTextBlocked } from '@/lib/scenePolicy';
import { FigureRefusal } from './FigureRefusal';
import { useLessonActive } from '@/lib/lessonActivity';

type Input = { frame: Frame; patch?: Scene['state']; reset?: boolean; editVersion?: number };

type Lesson = Scene|Widget;
export function SceneFigure({block, saved, change}: {block:string; saved?:Lesson; change:(next: Lesson)=>void}) {
  const active = useLessonActive();
  const [initial] = useState(() => parseWidget(block) ?? parseScene(block));
  const [start] = useState(saved ?? initial);
  const [current, setCurrent] = useState(start);
  const [html,setHtml] = useState('');
  const [image, setImage] = useState('');
  const [notes,setNotes] = useState<Annotation[]>([]);
  const [failed, setFailed] = useState(!initial);
  const [blocked, setBlocked] = useState(() => figureTextBlocked(block) || !!start && figureContentBlocked(start));
  const [playing, play] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [ackVersion, setAckVersion] = useState(0);
  const [resetVersion, setResetVersion] = useState(0);
  const en = useLanguage() === 'en';
  const send = useRef<(input: Input)=>void>(()=>{});
  const changed = useRef(change);
  useEffect(() => { changed.current = change; }, [change]);
  useEffect(() => {
    if (!initial || failed || blocked) return;
    const worker = new Worker(new URL('../../lib/scene.worker.ts', import.meta.url), { type:'module' });
    let restoring = !!start && JSON.stringify(start.state)!==JSON.stringify(initial.state);
    let scene = restoring ? initial : start ?? initial;
    let busy = false, first = true, timer = 0;
    let initialState: string | undefined;
    let activeInput: Input | undefined;
    const queue: Input[] = [];
    const fail = () => { worker.terminate(); setFailed(true); play(false); };
    function pump() {
      if (busy) return;
      const input = queue.shift();
      if (!input) return;
      busy = true;
      activeInput = input;
      if (input.reset) scene = initial!;
      if (input.patch && scene.type==='scene') scene = {...scene,state:{...scene.state,...input.patch}};
      timer = window.setTimeout(fail, first ? 12000 : 1000);
      worker.postMessage({scene, frame:input.frame});
    }
    send.current = input => {
      if (input.reset) queue.length = 0;
      const last = queue.at(-1);
      if (last && input.frame.drag && last.frame.drag) queue.pop();
      else if (last && input.editVersion!==undefined && last.editVersion!==undefined && last.frame.id===input.frame.id) queue.pop();
      if (input.frame.dt && busy) return;
      if (queue.length < 16) queue.push(input);
      pump();
    };
    worker.onerror = fail;
    worker.onmessage = ({data}) => {
      clearTimeout(timer);
      if (!data) return fail();
      if (data.error==='content_policy_blocked') {
        worker.terminate();
        setBlocked(true);
        play(false);
        return;
      }
      if (first && restoring) {
        initialState = JSON.stringify(data.state);
        scene = start!;
        restoring = busy = false;
        send.current({frame:{}});
        return;
      }
      if (scene.type==='ui') setHtml(data.html);
      else {
        const drawing = diagramImage(data.svg);
        if (!drawing) return fail();
        setImage(drawing.src);
        setNotes(data.notes);
      }
      scene = {...scene, state:data.state};
      initialState ??= JSON.stringify(data.state);
      setDirty(JSON.stringify(data.state)!==initialState);
      setCurrent(scene);
      const editVersion = activeInput?.editVersion;
      if (editVersion!==undefined) setAckVersion(version=>Math.max(version,editVersion));
      if (activeInput?.reset) setResetVersion(version=>version+1);
      if (!first) changed.current(scene);
      first = busy = false;
      pump();
    };
    send.current({frame:{}});
    return () => { clearTimeout(timer); worker.terminate(); };
  }, [initial, start, failed, blocked]);
  useEffect(() => {
    if (!playing || !active) return;
    const id = window.setInterval(() => {
      if (!document.hidden) send.current({frame:{dt:.05}});
    }, 50);
    return () => clearInterval(id);
  }, [playing, active]);
  if (blocked) return <FigureRefusal/>;
  if (failed || !current) return <details><summary>{en ? 'Unable to draw · View source' : '图示未能加载，查看源码'}</summary><pre>{block}</pre></details>;
  function point(event: PointerEvent<HTMLImageElement>, action:'down'|'drag'|'up') {
    const el = event.currentTarget;
    if (action === 'down') el.setPointerCapture(event.pointerId);
    else if (!el.hasPointerCapture(event.pointerId)) return;
    const box = el.getBoundingClientRect();
    const x = Math.max(0,Math.min(480,(event.clientX-box.left)*480/box.width));
    const y = Math.max(0,Math.min(300,(event.clientY-box.top)*300/box.height));
    send.current({frame:{x,y,[action]:true}});
  }
  const reset = en ? 'Reset' : '重置';
  const toggle = playing ? (en?'Pause':'暂停') : (en?'Play':'播放');
  function prose(value: string) {
    const filled = value.replace(/\{\{(\w+)\}\}/g, (token,key) => {
      const v=current?.state[key];
      return typeof v==='number' ? String(+v.toPrecision(5)) : token;
    });
    return mathParts(filled).map((part,i) => part.display === undefined ? part.text :
      <Formula key={i} tex={part.text} display={part.display}/>);
  }
  const actions=(current.animate || dirty) && <div className="lesson-switch scene-actions">
    {current.animate && <button type="button" title={toggle} aria-label={toggle} onClick={()=>play(!playing)}>
      <HugeiconsIcon icon={playing ? PauseIcon : PlayIcon} size={17}/>
    </button>}
    {dirty && <button type="button" title={reset} aria-label={reset} onClick={()=>{ play(false); send.current({reset:true,frame:{}}); }}>
      <HugeiconsIcon icon={RefreshCcwIcon} size={16}/>
    </button>}
  </div>;
  if(current.type==='ui') return <>
    {current.title && <div className="lesson-copy"><h2>{prose(current.title)}</h2></div>}
    {html ? <WidgetBody html={html} code={current.code} font={current.font} layout={current.layout} density={current.density}
      ackVersion={ackVersion} resetVersion={resetVersion}
      send={(frame,editVersion)=>send.current({frame,editVersion})}/> : <div><HandStatus drawing>{en?'Loading…':'正在加载…'}</HandStatus></div>}
    {actions && <div className="widget-tools">{actions}</div>}
  </>;
  return <>
    <div className="lesson-figure study-figure">
    {image ? <div className="scene-plot"><img className="figure-plot" src={image} alt={current.title} draggable={false}
      onPointerDown={e=>point(e,'down')} onPointerMove={e=>point(e,'drag')} onPointerUp={e=>point(e,'up')} onPointerCancel={e=>point(e,'up')}/>
      {!!notes.length && <svg className="scene-ink" viewBox="0 0 480 300" data-font={current.font??'sans'}
        style={{fontFamily:figureFontFamilies[current.font??'sans']}}>
        {notes.map(([x,y,value,color],i)=><text key={i} x={x} y={y} textAnchor="middle" fill={`var(--${color})`}>{value}</text>)}
      </svg>}</div>
      : <div className="grid place-items-center" style={{aspectRatio:'8/5'}}><HandStatus drawing>{en?'Drawing…':'正在绘图…'}</HandStatus></div>}
    {current.controls.map(([key,label,min,max],i)=><label key={i}><span>{label}</span>
      <input type="range" min={min} max={max} step="any" value={current.state[key]} aria-label={label}
        onChange={event=>send.current({patch:{[key]:event.target.valueAsNumber},frame:{}})}/>
      <output>{+current.state[key].toPrecision(5)}</output>
    </label>)}
    {actions}
    </div>
    <div className="lesson-copy">
      <h2>{prose(current.title)}</h2>
      {current.intro && <p className="lesson-intro">{prose(current.intro)}</p>}
      {current.formula && <Formula display tex={current.formula}/>}
      {current.conclusion && <p>{prose(current.conclusion)}</p>}
      {current.result && <div className="tax-result">{current.result.split('\n').map((result,i)=>
        <span key={i}>{prose(result)}</span>)}</div>}
    </div>
  </>;
}
