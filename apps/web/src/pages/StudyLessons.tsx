import { useState } from 'react';
import { Formula } from '@/components/ui/Formula';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { useLanguage } from '@/lib/locale';

export function Physics() {
  const en = useLanguage() === 'en';
  const [mode, setMode] = useState('squared');
  const squared = mode === 'squared';
  const points = [0.16, 0.36, 0.64, 1];
  return <>
    <div className="lesson-figure">
      <svg viewBox="0 0 400 270" role="img" aria-label={squared ? 'T² ∝ L' : 'T ∝ √L'}>
        <path d="M46 22V224H390" className="axis" />
        <text x="5" y="17">{squared ? 'T² (s²)' : 'T (s)'}</text><text x="336" y="264">L (m)</text>
        {[0,1,2,3,4].map(i => <g key={i}>
          <path d={`M46 ${224-46*i}H358V224`} className="axis" strokeDasharray="3 6" />
          <text x="34" y={230-46*i} textAnchor="end">{squared ? i : i/2}</text>
          <text x={46+78*i} y="245" textAnchor="middle">{i/4}</text>
        </g>)}
        <path d={squared ? 'M46 224L358 40' : 'M46 224Q46 132 358 40'} stroke="var(--blue)" strokeWidth="3" fill="none" />
        {points.map(l => <circle key={l} cx={46+312*l} cy={224-184*(squared ? l : Math.sqrt(l))} r="5" fill="var(--green)" />)}
        <text x="90" y="51" fill="var(--ink)" className="handwriting">{squared ? 'T² ≈ 4L' : 'T ≈ 2√L'}</text>
      </svg>
      <div className="lesson-switch"><PlatformTabs aria-label={en ? 'Vertical axis' : '纵轴'} value={mode} onValueChange={setMode}
        options={[{value:'period',label:'T'}, {value:'squared',label:'T²'}]} /></div>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'How can we measure gravity with a pendulum and a stopwatch?' : '只有单摆和秒表，怎么用图像测出重力加速度？'}</h2>
      <p>{en ? 'Use several known string lengths, measured to the center of the bob. At each length, time 20 small swings and divide by 20.' : '选几组已知摆长，从悬点量到摆球中心。每次小角度释放，测出 20 次完整摆动的总时间，再除以 20 得到周期。'}</p>
      <Formula display tex="T=2\pi\sqrt{\frac{L}{g}}\quad\Rightarrow\quad T^2=\frac{4\pi^2}{g}L" />
      <p aria-live="polite">{squared ? (en ? 'Squaring the period gives a straight line. The slope in this example is 4.0 s²/m. Divide the constant by this slope to find gravity.' : '把周期平方，曲线就变成直线。示例数据的斜率约为 4.0 秒²/米，用这个斜率就能反求重力加速度。') : (en ? 'Period grows with the square root of length. Quadruple the length and the period only doubles. The slope changes along the curve.' : '摆长增加到四倍，周期只变成两倍。曲线各处斜率不同，不能直接拿一个斜率去算重力加速度。')}</p>
      {squared && <strong><Formula tex="g\approx\frac{4\pi^2}{4.0}\approx9.9\,\mathrm{m/s^2}" /></strong>}
    </div>
  </>;
}

export function Java() {
  const en = useLanguage() === 'en';
  const [direction, setDirection] = useState('forward');
  const reverse = direction === 'back';
  const trace = reverse ? [[3,[3,0,0,5]], [2,[3,0,0,5]], [1,[3,0,5]], [0,[3,5]]] as const
    : [[0,[3,0,0,5]], [1,[3,0,0,5]], [2,[3,0,5]]] as const;
  return <>
    <div className="lesson-figure">
      <div className="java-trace">
        {trace.map(([i,values]) => <div key={i}><code>i = {i}</code>{values.map((v,index) => <span key={index} data-active={index===i}>{v}</span>)}</div>)}
        <div><b>{en ? 'Result' : '结果'}</b><code>{reverse ? '[3, 5]' : '[3, 0, 5]'}</code></div>
      </div>
      <div className="lesson-switch"><PlatformTabs aria-label={en ? 'Loop direction' : '遍历方向'} value={direction} onValueChange={setDirection}
        options={[{value:'forward',label:en ? 'Forward' : '正序遍历'}, {value:'back',label:en ? 'Backward' : '倒序遍历'}]} /></div>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'Why does this loop leave a zero in the ArrayList?' : '明明遍历了整个列表，为什么还漏删了一个 0？'}</h2>
      <pre className="lesson-code"><code>{`for (int i = ${reverse ? 'a.size() - 1; i >= 0; i--' : '0; i < a.size(); i++'}) {\n    if (a.get(i) == 0) {\n        a.remove(i);\n    }\n}`}</code></pre>
      <p aria-live="polite">{reverse ? (en ? 'Remove index 2 first. The next zero is still at index 1. Only the values already checked can shift, so neither zero is skipped.' : '先删除下标 2 处的零，另一个零仍在下标 1。删除操作只会移动已经检查过的元素，因此两个零都能被删掉。') : (en ? 'At index 1, removing the first zero slides the second one into its place. The loop advances to index 2, where it finds 5.' : '下标 1 处的零被删除后，第二个零左移到下标 1。循环却把下标加到了 2，下一次检查的是 5。')}</p>
      <strong>{reverse ? (en ? 'All remaining values have been checked.' : '倒序删除，未检查的元素位置不变。') : (en ? 'The list shrinks as the index advances.' : '列表缩短了，下标却继续向前。')}</strong>
    </div>
  </>;
}

export function Literature() {
  const en = useLanguage() === 'en';
  const [detail, setDetail] = useState('water');
  const hands = detail === 'hands';
  return <>
    <div className="lesson-figure">
      <blockquote className="close-reading" lang="en">Will all great Neptune’s {hands ? 'ocean' : <mark>ocean</mark>} wash this blood<br />Clean from my hand? No, this my {hands ? <mark>hand</mark> : 'hand'} will rather<br />The multitudinous seas incarnadine.</blockquote>
      <cite>Macbeth · Act II, Scene II</cite>
      <div className="lesson-switch"><PlatformTabs aria-label={en ? 'Image' : '意象'} value={detail} onValueChange={setDetail}
        options={[{value:'water',label:en ? 'Ocean' : '海洋'}, {value:'hands',label:en ? 'Hand' : '手'}]} /></div>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'Why does Macbeth picture an entire ocean turning red?' : '为什么麦克白觉得，自己的一只手能把整片海染红？'}</h2>
      <p aria-live="polite">{hands ? (en ? 'At first the hand needs cleaning. After “No”, it becomes the subject that acts on the sea. The shift in grammar gives the guilty hand a terrifying power.' : '开头，手是等待被洗净的对象。“No” 之后，手成了主动染红海洋的主语。语法上的主客互换，让负罪感有了改变世界的力量。') : (en ? 'The sea belongs to Neptune, the Roman god of the sea. Calling up a god makes the scale of the cleansing seem limitless, so the abrupt “No” hits harder.' : '海神尼普顿的整个海洋，已经是麦克白能想象到最强的洗涤力量。前半句把希望推到极致，接下来一个短促的 “No” 就把它打破了。')}</p>
      <blockquote lang="en">{hands ? <>The hand shifts from the object of cleansing to <mark>the source of contamination</mark>.</> : <>The ocean’s vastness reveals <mark>the scale of Macbeth’s guilt</mark>.</>}</blockquote>
    </div>
  </>;
}
