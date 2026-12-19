import { useState } from 'react';
import { Formula } from '@/components/ui/Formula';
import { useLanguage } from '@/lib/locale';
import './humanities.css';

export function HistoryNotes() {
  const en = useLanguage() === 'en';
  const [england, setEngland] = useState(false);
  const examples = [
    {
      region: en ? 'Mexico' : '墨西哥',
      date: en ? '1520' : '1520 年',
      steps: en ? ['Smallpox spreads', 'Fewer people can prepare food', 'Hunger adds to the death toll']
        : ['天花流行', '病倒的人多了，做饭的人少了', '饥饿加剧人口损失'],
      evidence: en ? 'The Spanish text of the Florentine Codex describes people too sick to move. Some residents of Tenochtitlan starved because no one could cook for them.'
        : '手抄本的西班牙语记述提到，特诺奇蒂特兰的许多病人无法动弹，有人因无人准备食物而饿死。',
      answer: 'In Tenochtitlan, smallpox increased mortality both directly and by disrupting food preparation.',
      source: en ? 'Florentine Codex, Book 12, ch. 29' : '《佛罗伦萨手抄本》第 12 卷第 29 章',
      url: 'https://florentinecodex.getty.edu/en/book/12/folio/53r?nhTexts=0',
    },
    {
      region: en ? 'England' : '英格兰',
      date: en ? '18th century' : '18 世纪',
      steps: en ? ['Potatoes spread', 'More calories per acre', 'More people can be fed']
        : ['马铃薯推广', '同样面积的土地能产出更多热量', '可供养的人口增加'],
      evidence: en ? 'On English farms surveyed in the 1760s, potatoes yielded about 31,900 megajoules per acre, compared with 8,900 for wheat.'
        : '18 世纪 60 年代的英格兰农场调查显示，每英亩马铃薯可提供约 31,900 兆焦的能量，小麦约为 8,900 兆焦。',
      answer: 'Potatoes from the Americas helped sustain population growth in England by providing more calories per acre than wheat.',
      source: en ? 'Nunn & Qian, Table 1' : 'Nunn 与 Qian，表 1',
      url: 'https://www.nber.org/system/files/working_papers/w15157/w15157.pdf#page=9',
    },
  ];
  const selected = examples[Number(england)];
  return <>
    <div className="lesson-figure">
      <div className="exchange-paths">
        {examples.map(example => <div className="exchange-path" key={example.region}>
          <div><b>{example.region}</b><small>{example.date}</small></div>
          {example.steps.map(step => <span key={step}>{step}</span>)}
        </div>)}
      </div>
      <div className="lesson-switch" role="group" aria-label={en ? 'Evidence for the SAQ' : 'SAQ 史料'}>
        {examples.map((example, index) => <button key={example.region} aria-pressed={example === selected}
          onClick={() => setEngland(index === 1)}>{example.region}</button>)}
      </div>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'How did the Columbian Exchange affect populations across the Atlantic?' : '哥伦布大交换如何影响了大西洋两岸的人口？'}</h2>
      <div className="history-evidence" aria-live="polite">
        <p>{selected.evidence}</p>
        <a href={selected.url} target="_blank" rel="noopener noreferrer">{selected.source}</a>
        <blockquote lang="en"><b>SAQ</b> {selected.answer}</blockquote>
      </div>
    </div>
  </>;
}

export function Writing() {
  const en = useLanguage() === 'en';
  const [equal, setEqual] = useState(false);
  const rows = [
    { label: en ? 'Beginner' : '基础组', rates: [40, 30], counts: ['36/90', '3/10'] },
    { label: en ? 'Advanced' : '进阶组', rates: [90, 80], counts: ['9/10', '72/90'] },
    equal ? { label: en ? 'Weighted' : '等权结果', rates: [65, 55], counts: ['50:50', '50:50'] }
      : { label: en ? 'Overall' : '总体', rates: [45, 75], counts: ['45/100', '75/100'] },
  ];
  const groups = en ? ['Tutored', 'Self-study'] : ['参加辅导', '自主学习'];
  return <>
    <div className="lesson-figure">
      <div className="pass-rates">
        <div className="pass-legend">
          <b>{en ? 'Pass rates' : '通过率'}</b>
          {groups.map(group => <span key={group}>{group}</span>)}
        </div>
        {rows.map(row => <div className="pass-row" key={row.label}>
          <span>{row.label}</span>
          {row.rates.map((rate, index) => <div className="pass-series" key={index}>
            <span className="sr-only">{groups[index]}</span>
            <div aria-hidden="true"><i style={{ width: `${rate}%` }} /></div>
            <b>{rate}%</b><span>{row.counts[index]}</span>
          </div>)}
        </div>)}
      </div>
      <div className="lesson-switch" role="group" aria-label={en ? 'Level weights' : '组别权重'}>
        <button aria-pressed={!equal} onClick={() => setEqual(false)}>{en ? 'Actual mix' : '按实际人数'}</button>
        <button aria-pressed={equal} onClick={() => setEqual(true)}>{en ? 'Equal weights' : '两组各占一半'}</button>
      </div>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'Can we write “Tutoring lowers pass rates”?' : '能说“辅导降低了通过率”吗？'}</h2>
      <p aria-live="polite">{equal ? (en
        ? 'Give each level equal weight. The two averages are (40% + 90%)/2 = 65% and (30% + 80%)/2 = 55%. The ranking flips.'
        : '把两个水平组的权重都设为 50%。辅导组的平均通过率为 (40% + 90%)/2 = 65%，自学组为 55%，排名反转。')
        : (en ? 'In this example, 90% of tutored students are beginners, versus 10% of self-study students. The overall comparison reverses the pattern at each level. This is Simpson’s paradox.'
          : '在这组模拟数据里，参加辅导的学生有 90% 来自基础组，自学的学生只有 10%。合并后，通过率的高低关系反转了。这就是辛普森悖论。')}</p>
      <blockquote lang="en">In this sample, tutored students had higher pass rates <mark>at each level</mark> but a lower pass rate overall. These data alone cannot establish causation.</blockquote>
    </div>
  </>;
}

export function Translation() {
  const en = useLanguage() === 'en';
  const [supply, setSupply] = useState(false);
  // Qs = P, Qd = 12 - P. Shift one curve right by two at the fixed price P = 4.
  const qs = supply ? 6 : 4;
  const qd = supply ? 8 : 10;
  const x = (q: number) => 44 + 23 * q;
  return <>
    <div className="lesson-figure">
      <svg viewBox="0 0 400 274" role="img" aria-label={`P = 4, Qs = ${qs}, Qd = ${qd}`}>
        <path d="M44 12V234H384" className="axis" />
        <text x="17" y="20">P</text><text x="372" y="260">Q</text>
        <path d={supply ? 'M44 234L320 66' : 'M44 66L320 234'} className="axis" strokeDasharray="6 5" />
        <path d={supply ? 'M90 234L366 66' : 'M44 234L320 66'} stroke="var(--green)" strokeWidth="3" />
        <path d={supply ? 'M44 66L320 234' : 'M44 38L366 234'} stroke="var(--blue)" strokeWidth="3" />
        <text x={supply ? 371 : 325} y="68" fill="var(--green)">{supply ? 'S₂' : 'S'}</text>
        <text x="54" y={supply ? 56 : 31} fill="var(--blue)">{supply ? 'D' : 'D₂'}</text>
        <text x="195" y="37" textAnchor="middle" className="handwriting" fill="var(--ink)">Qd − Qs = {qd-qs}</text>
        <path d={`M${x(qs)} 234V178 M${x(qd)} 234V178`} className="axis" strokeDasharray="4 4" />
        <path d="M44 178H375" stroke="var(--ink)" strokeWidth="1.5" />
        <text x="36" y="183" textAnchor="end" fill="var(--ink)">$4</text>
        <path d={`M${x(qs)} 178H${x(qd)}`} stroke="var(--amber)" strokeWidth="6" />
        <circle cx={x(qs)} cy="178" r="5" fill="var(--green)" />
        <circle cx={x(qd)} cy="178" r="5" fill="var(--blue)" />
        <text x={x(qs)} y="257" textAnchor="middle">{qs}</text><text x={x(qd)} y="257" textAnchor="middle">{qd}</text>
      </svg>
      <div className="lesson-switch" role="group" aria-label={en ? 'Market shift' : '市场变化'}>
        <button aria-pressed={!supply} onClick={() => setSupply(false)}>{en ? 'Demand rises' : '需求增加'}</button>
        <button aria-pressed={supply} onClick={() => setSupply(true)}>{en ? 'Supply rises' : '供给增加'}</button>
      </div>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'How would you translate and answer this FRQ?' : '这道 FRQ 怎么翻译和作答？'}</h2>
      <blockquote lang="en">With a <mark>binding price ceiling</mark> fixed at $4, how does an increase in {supply ? 'supply' : 'demand'} affect the shortage? Explain.</blockquote>
      <p lang="zh-CN">若<mark>有约束力的价格上限</mark>固定在 4 美元，{supply ? '供给' : '需求'}增加会怎样影响短缺？请解释。</p>
      <p>{en ? (supply
        ? 'At $4, sellers now offer 6 units instead of 4. Demand has not shifted, so buyers still want 8 units.'
        : 'At $4, buyers now want 10 units instead of 8. Supply has not shifted, so sellers still offer 4 units.')
        : (supply ? '限价仍低于均衡价。在 4 美元处，供给量从 4 增至 6。需求曲线没动，需求量仍为 8。'
          : '限价仍低于均衡价。在 4 美元处，需求量从 8 增至 10。供给曲线没动，供给量仍为 4。')}</p>
      <strong aria-live="polite">{en ? 'Shortage' : '短缺量'} <Formula tex={`Q_d-Q_s=${qd}-${qs}=${qd-qs}`} /> {en ? (supply ? '(down 2)' : '(up 2)') : (supply ? '（减少 2）' : '（增加 2）')}</strong>
    </div>
  </>;
}
