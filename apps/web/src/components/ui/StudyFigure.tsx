import { useId, useMemo, useState, type PointerEvent } from 'react';
import { RefreshCcwIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { parseFigure, type Preset as FigureSpec } from '@/lib/chatFigure';
import { useLanguage } from '@/lib/locale';
import { Formula } from './Formula';
import { figureTextBlocked } from '@/lib/scenePolicy';
import { FigureRefusal } from './FigureRefusal';
import './study-figure.css';

const number = (value: number) => Number.isFinite(value) ? String(+value.toPrecision(5)) : '—';
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const ticks = [0, .25, .5, .75, 1];
const left = 56, top = 16, width = 340, height = 184;
const bottom = top + height;
const sample = (min: number, max: number, t: number) => min + (max - min) * t;

export function StudyFigure({ block, change }: { block: string; change: (next: FigureSpec) => void }) {
  const parsed = useMemo(() => parseFigure(block), [block]);
  if (figureTextBlocked(block)) return <FigureRefusal/>;
  if (!parsed) return <pre><code>{block}</code></pre>;
  return <Graph initial={parsed.spec} evaluate={parsed.evaluate} tex={parsed.tex} change={change} />;
}

function Graph({ initial, evaluate, tex, change }: {
  initial: FigureSpec; evaluate?: (x: number, a: number) => number; tex?: string; change: (next: FigureSpec) => void;
}) {
  const en = useLanguage() === 'en';
  const [spec, setSpec] = useState(initial);
  const clip = useId();
  const update = (next: FigureSpec) => { setSpec(next); change(next); };
  const tax = spec.type === 'tax';
  const swing = spec.type === 'pendulum';
  const a = spec.type === 'plot' ? spec.a : undefined;
  const { at } = spec;
  const [xmin,xmax] = spec.type === 'plot' ? spec.x : [0, tax ? 9 : 2];
  const value = (x: number) => {
    if (tax) return 18 - 2*x;
    if (swing) {
      const square = 4 * Math.PI ** 2 * x / spec.g;
      return spec.squared ? square : Math.sqrt(square);
    }
    return evaluate!(x, a?.[2] ?? 0);
  };
  const [ymin,ymax] = spec.type === 'plot' ? spec.y : [0, tax ? 18 : value(2) * 1.05];
  const X = (x: number) => left + (x-xmin) / (xmax-xmin) * width;
  const Y = (y: number) => bottom - (y-ymin) / (ymax-ymin) * height;
  const x = tax ? (18-at)/3 : at;
  const y = value(x);
  const shown = y >= ymin && y <= ymax;
  const h = (xmax-xmin) * 1e-5;
  const slope = spec.type === 'plot' && spec.tangent ? (value(x+h)-value(x-h))/(2*h) : NaN;
  const tangent = Number.isFinite(slope) && shown;
  const lower = swing ? .05 : xmin;
  const upper = tax ? 18 : xmax;
  const step = tax ? .1 : swing ? .01 : (upper-lower)/500;
  const xName = swing ? 'L (m)' : tax ? 'Q' : 'x';
  const yName = swing ? spec.squared ? 'T² (s²)' : 'T (s)' : tax ? 'P' : 'y';
  const control = tax ? en ? 'Unit tax' : '单位税' : swing ? en ? 'Length' : '摆长' : 'x';
  const title = tax ? en ? 'Supply and demand' : '供给与需求' : swing ? en ? 'Simple pendulum' : '单摆' : `f(x) = ${spec.fn}`;
  const reset = en ? 'Reset graph' : '重置图示';
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const svg = event.currentTarget;
    if (!svg.hasPointerCapture(event.pointerId)) return;
    const transform = svg.getScreenCTM();
    if (!transform) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    const pos = sample(xmin, xmax, (point.x-left)/width);
    const v = tax ? 18-3*pos : pos;
    update({ ...spec, at: +clamp(lower + Math.round((v-lower)/step)*step, lower,upper).toPrecision(12) });
  };
  // Break at undefined values and jumps across the viewport (e.g. 1/x).
  let path = '', previous = NaN;
  for (let i = 0; i <= 340; i++) {
    const py = Y(value(sample(xmin,xmax,i/340)));
    if (Number.isFinite(py)) {
      path += `${Math.abs(py-previous) <= height ? 'L' : 'M'}${left+i},${clamp(py,-500,700).toFixed(2)}`;
    }
    previous = py;
  }
  return <>
    <div className="study-figure lesson-figure" data-type={spec.type}>
    <div className="lesson-switch scene-actions">
      {swing && <div className="figure-modes">
        {[false,true].map(squared => <button key={String(squared)} type="button" aria-pressed={spec.squared === squared}
          onClick={() => update({ ...spec, squared })}>{squared ? 'T²' : 'T'}</button>)}
      </div>}
      <button type="button" className="figure-reset" title={reset} aria-label={reset} onClick={() => update(initial)}>
        <HugeiconsIcon icon={RefreshCcwIcon} size={16} aria-hidden />
      </button>
    </div>
    <svg className="figure-plot" viewBox="0 0 448 234" role="img" aria-label={`${title}, ${xName} = ${number(x)}, ${yName} = ${number(y)}`}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }} onPointerMove={move}>
      <defs><clipPath id={clip}><rect x={left} y={top} width={width} height={height} /></clipPath></defs>
      {ticks.map(t => {
        const dx = left+width*t, dy = bottom-height*t;
        return <g key={t}>
          <path d={`M${dx} ${top}v${height} M${left} ${dy}h${width}`} stroke="var(--border)" />
          <text x={dx} y={bottom+23} textAnchor="middle">{number(sample(xmin,xmax,t))}</text>
          <text x={left-9} y={dy+5} textAnchor="end">{number(+sample(ymin,ymax,t).toPrecision(3))}</text>
        </g>;
      })}
      <path d={`M${X(clamp(0,xmin,xmax))} ${top}v${height} M${left} ${Y(clamp(0,ymin,ymax))}h${width}`} stroke="currentColor" opacity=".5" />
      <text x="444" y={bottom+5} textAnchor="end">{xName}</text>
      <text x="444" y={top+4} textAnchor="end">{yName}</text>
      {tax && <>
        <rect x={left} y={Y(y)} width={X(x)-left} height={Math.max(0,Y(x)-Y(y))} fill="var(--plot-blue)" opacity=".16" />
        <path d={`M${X(x)} ${Y(y)}L${X(6)} ${Y(6)}L${X(x)} ${Y(x)}Z`} fill="#efad3d" opacity=".5"/>
        <path d={`M${left} ${bottom}L${X(9)} ${Y(9)}`} stroke="var(--plot-green)" strokeWidth="3" />
        <text x="405" y={Y(9)+5} fill="var(--plot-green)">S</text>
        <text x="366" y={bottom-35} fill="var(--plot-blue)">D</text>
        <circle cx={X(x)} cy={Y(x)} r="5" fill="var(--plot-green)" />
      </>}
      <g clipPath={`url(#${clip})`} fill="none">
        <path d={path} stroke="var(--plot-blue)" strokeWidth="3" />
        {tangent && <path d={`M${X(x)-width} ${clamp(Y(y-slope*(xmax-xmin)),-1e6,1e6)}L${X(x)+width} ${clamp(Y(y+slope*(xmax-xmin)),-1e6,1e6)}`}
          stroke="var(--plot-green)" strokeWidth="2.5" />}
        <path d={`M${X(x)} ${top}V${bottom}`} stroke="currentColor" opacity=".55" strokeDasharray="4 4" />
      </g>
      {shown && <g transform={`translate(${X(x)} ${Y(y)})`} fill="var(--plot-blue)">
        <circle r="14" opacity=".16"/><circle r="7" stroke="var(--surface)" strokeWidth="2.5"/>
      </g>}
    </svg>
    <label><span>{control}</span><input type="range" min={lower} max={upper} step="any" value={at}
      aria-label={control} onChange={e => update({ ...spec, at: e.target.valueAsNumber })} />
      <output>{tax && '$'}{number(at)}{swing && ' m'}</output></label>
    {spec.type === 'plot' && a && <label><span>a</span><input type="range" min={a[0]} max={a[1]} step="any"
      aria-label="a" value={a[2]} onChange={e => update({ ...spec, a: [a[0],a[1],e.target.valueAsNumber] })} />
      <output>{number(a[2])}</output></label>}
    </div>
    <div className="lesson-copy">
    <h2>{tex ? <Formula tex={`f(x)=${tex}`} /> : title}</h2>
    <div className="figure-readout">
      {tax ? <>
        <span>{en ? 'Quantity' : '成交量'} <b>{number(x)}</b></span>
        <span>{en ? 'Revenue' : '税收'} <b>${number(at*x)}</b></span>
        <span>{en ? 'Deadweight loss' : '无谓损失'} <b>${number(at*at/6)}</b></span>
      </> : swing ? <Formula tex={spec.squared
        ? `T^2=\\frac{4\\pi^2 L}{g}\\approx ${number(y)}\\,\\mathrm{s^2}`
        : `T=2\\pi\\sqrt{\\frac{L}{g}}\\approx ${number(y)}\\,\\mathrm{s}`} /> :
        <><span>f(x) = <b>{number(y)}</b></span>{tangent && <span>f′(x) ≈ <b>{number(slope)}</b></span>}</>}
    </div>
    </div>
  </>;
}
