import { useState } from 'react';
import { Formula } from '@/components/ui/Formula';
import { t, useLanguage } from '@/lib/locale';

export function Economics() {
  const en = useLanguage() === 'en';
  const [tax, setTax] = useState(9);
  const q = 6 - tax / 3;
  const buyer = 18 - 2 * q;
  const seller = q;
  const x = 42 + 36 * q;
  const top = 236 - 12 * buyer;
  const bottom = 236 - 12 * seller;
  const revenue = tax * q;
  const loss = tax * (6 - q) / 2;
  return <>
    <div className="lesson-figure">
      <svg viewBox="0 0 400 272" role="img" aria-label={en
        ? `Quantity ${q}, buyers pay $${buyer}, sellers keep $${seller}`
        : `成交量 ${q}，买家付 $${buyer}，卖家实收 $${seller}`}>
        <path d="M42 10V236H388" className="axis" />
        <text x="14" y="23">P</text><text x="373" y="258">Q</text>
        <rect x="42" y={top} width={x-42} height={bottom-top} fill="var(--blue)" opacity=".15" />
        <path d={`M${x} ${top}L258 164L${x} ${bottom}Z`} fill="var(--amber)" opacity=".48" />
        <path d={`M42 ${top}H${x}V236 M42 ${bottom}H${x} M258 164V236`} className="axis" strokeDasharray="4 4" />
        <path d="M42 20L366 236" stroke="var(--blue)" strokeWidth="3" />
        <path d="M42 236L366 128" stroke="var(--green)" strokeWidth="3" />
        <text x="372" y="130" fill="var(--green)">S</text><text x="365" y="217" fill="var(--blue)">D</text>
        <path d={`M${x} ${top}V${bottom}`} stroke="var(--blue)" strokeWidth="2" />
        <circle cx="258" cy="164" r="4" />
        {[top, bottom].map((y,i) => <g key={i}>
          <circle cx={x} cy={y} r="5" fill={i ? 'var(--green)' : 'var(--blue)'} />
          <text x="34" y={y+5} textAnchor="end">{i ? seller : buyer}</text>
        </g>)}
        <text x={x} y="258" textAnchor="middle">{q}</text><text x="258" y="258" textAnchor="middle">6</text>
        <text x={(x+42)/2} y={(top+bottom)/2+6} textAnchor="middle" fill="var(--blue)" className="handwriting" style={q === 1 ? {fontSize: 19} : undefined}>${revenue}</text>
        <path d={`M${x+(258-x)/3} ${164-tax}Q250 74 281 59`} stroke="var(--ink)" strokeWidth="1.5" fill="none" />
        <text className="handwriting" x="245" y="48" fill="var(--ink)">DWL = ${loss}</text>
      </svg>
      <label>{t('单位税')}<input type="range" min="3" max="15" step="3" value={tax} onChange={e => setTax(e.target.valueAsNumber)} /><output>${tax}</output></label>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'Why does raising the tax from $9 to $12 per unit bring in less revenue?' : '每件商品的税从 $9 涨到 $12，政府为什么反而少收了钱？'}</h2>
      <p>{en ? 'Buyers pay ' : '买家支付 '}<Formula tex="P_b=18-2Q" />{en ? ' and sellers receive ' : '，卖家实收 '}<Formula tex="P_s=Q" />{en ? '. The difference is the tax ' : '。价差就是单位税 '}<Formula tex="t=18-3Q" />{en ? '.' : '。'}</p>
      <Formula display tex="R(t)=tQ=27-\frac{(t-9)^2}{3}" />
      <p>{en ? 'Revenue peaks at a tax of $9. At $12, sales fall from 3 units to 2, so revenue drops from $27 to $24.' : '单位税为 $9 时，税收达到最高点。涨到 $12 后，成交量从 3 件降到 2 件，税收也从 $27 降到 $24。'}</p>
      <div className="tax-result" aria-live="polite">
        <span>{en ? 'Tax revenue' : '税收'} <Formula tex={`\\$${tax} \\times ${q} = \\$${revenue}`} /></span>
        <span>{en ? 'Deadweight loss' : '无谓损失'} <Formula tex={`\\frac12 \\times \\$${tax} \\times ${6-q} = \\$${loss}`} /></span>
      </div>
    </div>
  </>;
}

function GraphLabel({ x, y, tex, width = 50 }: { x: number; y: number; tex: string; width?: number }) {
  return <foreignObject x={x - width / 2} y={y - 20} width={width} height="40">
    <div style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 16 }}><Formula tex={tex} /></div>
  </foreignObject>;
}

export function Calculus() {
  const en = useLanguage() === 'en';
  const [integral, setIntegral] = useState(false);
  return <>
    <div className="lesson-figure">
      <svg viewBox="0 0 400 274" role="img" aria-label={integral ? 'F(0) = F(3) = 0, F(1) = F(4) = 4/3' : 'F′(x) = (x − 1)(x − 3)'}>
        <path d={`M46 12V238 M26 ${integral ? 224 : 164}H384`} className="axis" />
        <text x="14" y="25">{integral ? 'F' : 'F′'}</text><text x="376" y={integral ? 211 : 150}>x</text>
        {integral ? <>
          <path d="M46 60H358V224 M124 60V224 M202 142V224" className="axis" strokeDasharray="4 5" />
          <GraphLabel x={23} y={60} tex="\frac43" />
          {/* Cubic Bezier control points from F(0), F(4) and the endpoint slopes. */}
          <path d="M46 224C150 -268 254 552 358 60" stroke="var(--blue)" strokeWidth="3" fill="none" />
          {[224,60,142,224,60].map((y,i) => <circle key={i} cx={46+78*i} cy={y} r="5" fill={i === 2 ? 'var(--ink)' : 'var(--blue)'} />)}
          <GraphLabel x={250} y={123} width={84} tex="\left(2,\frac23\right)" />
        </> : <>
          <path d="M46 26Q85 118 124 164H46Z M280 164Q319 118 358 26V164Z" fill="var(--blue)" opacity=".18" />
          <path d="M124 164Q202 256 280 164Z" fill="var(--amber)" opacity=".35" />
          <path d="M46 26Q202 394 358 26" stroke="var(--blue)" strokeWidth="3" fill="none" />
          <GraphLabel x={71} y={137} tex="+\frac43" />
          <GraphLabel x={202} y={185} tex="-\frac43" />
          <GraphLabel x={333} y={137} tex="+\frac43" />
          <circle cx="202" cy="210" r="4" fill="var(--ink)" />
          <GraphLabel x={202} y={76} width={214} tex="F'(x)=(x-1)(x-3)" />
        </>}
        {[0,1,2,3,4].map(i => <text key={i} x={!integral && i === 0 ? 32 : 46+78*i} textAnchor="middle" y={integral || i===2 ? 251 : 186}>{i}</text>)}
      </svg>
      <div className="lesson-switch" role="group" aria-label={en ? 'Graph' : '函数图像'}>
        <button aria-pressed={!integral} onClick={() => setIntegral(false)}>{en ? 'Derivative' : '导函数'} F′</button>
        <button aria-pressed={integral} onClick={() => setIntegral(true)}>{en ? 'Integral' : '积分函数'} F</button>
      </div>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'F′ has only two zeros. How can F reach its extreme values at four points?' : '导数只有两个零点，为什么有四个位置能取到最大值或最小值？'}</h2>
      <Formula display tex="F(x)=\int_{0}^{x}(t-1)(t-3)\,\mathrm{d}t" />
      <p>{en ? 'On ' : '在闭区间 '}<Formula tex="[0,4]" />{en ? ', compare both endpoints with the two turning points. Starting at zero, add the three signed areas under ' : ' 上，还要把两个端点和两个极值点一起比较。从零开始，依次累加导函数 '}
        <Formula tex="F'" />{en ? '.' : ' 图中三块区域的有向面积。'}</p>
      <strong><Formula display tex="\begin{aligned}F(0)&=F(3)=0\\F(1)&=F(4)=\frac{4}{3}\end{aligned}" /></strong>
      <p><Formula tex="F''(x)=2x-4" />{en ? ' changes sign at ' : ' 在 '}<Formula tex="x=2" />{en ? ', so the inflection point is ' : ' 处变号，所以拐点是 '}<Formula tex="\left(2,\frac23\right)" />{en ? '.' : '。'}</p>
    </div>
  </>;
}

export function Algebra() {
  const en = useLanguage() === 'en';
  const [k, setK] = useState(5);
  const determinant = 4-k;
  const x = 38+38*k;
  const orientation = k === 4 ? (en ? 'Collapsed to a line' : '压成线段')
    : k < 4 ? (en ? 'Orientation preserved' : '方向保持') : (en ? 'Orientation reversed' : '方向翻转');
  return <>
    <div className="lesson-figure">
      <svg viewBox="0 0 400 274" role="img" aria-label={`u = (2, 1), v = (${k}, 2), ${orientation}`}>
        <path d="M38 20V228H386" className="axis" />
        <path d="M38 190H342 M38 152H342 M38 114H342 M76 228V114 M114 228V114 M152 228V114 M190 228V114 M228 228V114 M266 228V114 M304 228V114 M342 228V114" className="axis" strokeDasharray="2 6" />
        <path d="M38 228h38v-38H38Z" className="axis" strokeDasharray="4 3" />
        <path d={`M38 228L114 190L${x+76} 114L${x} 152Z`} fill="var(--blue)" fillOpacity=".22" stroke="var(--blue)" strokeWidth="2" />
        <path d={`M38 228L${x} 152`} stroke="var(--green)" strokeWidth="3" />
        <path d="M38 228L114 190" stroke="var(--blue)" strokeWidth="3" />
        <circle cx="114" cy="190" r="5" fill="var(--blue)" /><circle cx={x} cy="152" r="5" fill="var(--green)" />
        <text x="119" y="210" fill="var(--blue)">u = (2, 1)</text>
        <text x={x-6} y="132" textAnchor="end" fill="var(--green)">v = ({k}, 2)</text>
        <text x="21" y="245">0</text><text x="72" y="250">1</text><text x="18" y="196">1</text>
        <text x="376" y="250">x</text><text x="16" y="32">y</text>
        <text x="210" y="57" textAnchor="middle" className="handwriting" fill="var(--ink)">det A = 4 − {k} = {determinant}</text>
      </svg>
      <label>{en ? 'Parameter k' : '参数 k'}<input type="range" min="2" max="6" step="0.5" value={k} onChange={e => setK(e.target.valueAsNumber)} /><output>{k}</output></label>
    </div>
    <div className="lesson-copy">
      <h2>{en ? 'Why do k = 3 and k = 5 give equal areas but opposite orientations?' : 'k 取 3 和 5 时，为什么图形面积相同，方向却相反？'}</h2>
      <p>{en ? 'The two columns of the matrix give the new edges of the unit square. The determinant gives its signed area.' : '矩阵的两列分别给出单位正方形变换后的两条邻边，行列式就是变换后的有向面积。'}</p>
      <Formula display tex="A=\begin{pmatrix}2&k\\1&2\end{pmatrix},\quad\det A=4-k" />
      <p>{en ? 'At ' : '当 '}<Formula tex="k=4" />{en ? ', ' : ' 时，'}<Formula tex="\mathbf v=2\mathbf u" />{en ? ' and the square collapses to a segment. As k increases from 3 to 5, the determinant changes from +1 to −1. Both have absolute value 1.' : '，正方形压成一条线段。参数从 3 增至 5 的过程中，行列式从 +1 变为 −1，符号相反，绝对值都是 1。'}</p>
      <strong aria-live="polite">{en ? 'Area' : '面积'} <Formula tex={`= |${determinant}| = ${Math.abs(determinant)}`} /> · {orientation}</strong>
    </div>
  </>;
}
