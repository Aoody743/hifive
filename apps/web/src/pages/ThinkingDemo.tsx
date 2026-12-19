import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen01Icon, Calculator01Icon, RefreshCcwIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Formula } from '@/components/ui/Formula';
import { HfiLogo } from '@/components/ui/HfiLogo';
import { PlatformTabs } from '@/components/ui/PlatformTabs';
import { useLanguage } from '@/lib/locale';
import './thinking.css';

type Subject = 'calculus' | 'literature';
type CalculusChoice = 'maclaurin-remainder' | 'simpson' | 'u-substitution' | 'geometric'
  | 'series' | 'wrong-series-a' | 'wrong-series-b' | 'wrong-series-c'
  | 'four' | 'three' | 'five' | 'two'
  | 'approx' | 'three-term-value' | 'wrong-rounding' | 'too-large';
type Evidence = 'hidden' | 'departure' | 'display' | 'stopped';

function ResetExercise({ onReset, en }: { onReset: () => void; en: boolean }) {
  const label = en ? 'Start over' : '重新开始';
  return <button type="button" className="thinking-reset" title={label} aria-label={label} onClick={onReset}>
    <HugeiconsIcon icon={RefreshCcwIcon} size={17} aria-hidden />
  </button>;
}

function CalculusExercise({ en }: { en: boolean }) {
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState<CalculusChoice>();
  const [feedback, setFeedback] = useState<string>();
  const [done, setDone] = useState(false);
  const firstOption = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const questions = en ? [
    'To approximate the integral below within 10⁻⁶, which method gives a controllable error bound?',
    'Under the selected method, which termwise-integrated expansion matches the integral?',
    'Using the alternating-series remainder bound, how many terms are needed to guarantee an error below 10⁻⁶?',
    'What is the four-term partial sum S₄, rounded to eight decimal places?',
  ] : [
    '要把下面的积分近似到 10⁻⁶ 以内，哪种方法能给出可控的误差界？',
    '按所选方法逐项积分，哪个级数与原积分相符？',
    '利用交错级数余项估计，要保证误差小于 10⁻⁶，最少需要几项？',
    '前四项部分和 S₄ 四舍五入到小数点后八位是多少？',
  ];
  const guidance = en ? [
    'Match the method to both the function and the accuracy the problem asks you to justify.',
    'Start with sin z = z − z³/3! + z⁵/5! − ⋯, then set z = x² before integrating.',
    'The next omitted term is the error bound. Compare it with 10⁻⁶, not just the current partial sum.',
    'Keep the alternating signs and denominators from the series; the requested accuracy is a bound, not a rounding rule.',
  ] : [
    '计算器给出的一个小数不是误差证明；应选择带余项估计的方法。',
    '先写 sin z = z − z³/3! + z⁵/5! − ⋯，再令 z = x² 并逐项积分。',
    '下一项就是误差界；要和 10⁻⁶ 比较，而不是只看当前和的小数位。',
    '保留级数的交错符号和分母；题目要的是误差保证，不是简单四舍五入。',
  ];
  const options: { value: CalculusChoice; label: ReactNode }[][] = [
    [
      { value: 'maclaurin-remainder', label: en ? 'Maclaurin series with an alternating remainder bound' : '带交错余项估计的 Maclaurin 级数' },
      { value: 'simpson', label: en ? 'Simpson’s rule with no error estimate' : '不带误差估计的辛普森法' },
      { value: 'u-substitution', label: en ? 'u-substitution followed by an elementary antiderivative' : '换元后直接找初等原函数' },
      { value: 'geometric', label: en ? 'Treat the integrand as a geometric series' : '把被积函数当作几何级数' },
    ],
    [
      { value: 'series', label: <Formula tex={String.raw`\displaystyle\sum_{n=0}^{\infty}\frac{(-1)^n}{(4n+3)(2n+1)!}`} /> },
      { value: 'wrong-series-a', label: <Formula tex={String.raw`\displaystyle\sum_{n=0}^{\infty}\frac{(-1)^n}{(2n+1)(2n+1)!}`} /> },
      { value: 'wrong-series-b', label: <Formula tex={String.raw`\displaystyle\sum_{n=0}^{\infty}\frac{(-1)^n}{(4n+3)(2n)!}`} /> },
      { value: 'wrong-series-c', label: <Formula tex={String.raw`\displaystyle\sum_{n=0}^{\infty}\frac{1}{(4n+3)(2n+1)!}`} /> },
    ],
    [
      { value: 'four', label: en ? '4 terms' : '4 项' },
      { value: 'three', label: en ? '3 terms' : '3 项' },
      { value: 'five', label: en ? '5 terms' : '5 项' },
      { value: 'two', label: en ? '2 terms' : '2 项' },
    ],
    [
      { value: 'approx', label: <Formula tex="0.31026816" /> },
      { value: 'three-term-value', label: <Formula tex="0.31028139" /> },
      { value: 'wrong-rounding', label: <Formula tex="0.31029461" /> },
      { value: 'too-large', label: <Formula tex="0.84146825" /> },
    ],
  ];
  const correct: CalculusChoice[] = ['maclaurin-remainder', 'series', 'four', 'approx'];
  const integral = String.raw`\displaystyle\int_0^1\sin(x^2)\,\mathrm{d}x`;
  const sineExpansion = String.raw`\sin z=\sum_{n=0}^{\infty}\frac{(-1)^n z^{2n+1}}{(2n+1)!}`;
  const series = String.raw`\displaystyle\sum_{n=0}^{\infty}\frac{(-1)^n}{(4n+3)(2n+1)!}`;

  useEffect(() => {
    if (done) result.current?.focus({ preventScroll: true });
    else if (step > 0) firstOption.current?.focus({ preventScroll: true });
  }, [step, done]);

  function check() {
    if (!choice) return;
    if (choice !== correct[step]) {
      setFeedback(en
        ? [
          'A numerical rule without an error estimate cannot certify the requested tolerance.',
          'After z = x², the denominator is (2n + 1)! and integration contributes 4n + 3.',
          'With 3 terms, the next-term bound is 1/75600, which is still larger than 10⁻⁶.',
          'The four-term sum is 0.3102681577…, while the next omitted term is already below 10⁻⁶.',
        ][step]
        : [
          '没有误差估计的数值公式不能保证达到题目要求的精度。',
          '令 z = x² 后，分母是 (2n + 1)!，逐项积分还会带来 4n + 3。',
          '取 3 项时下一项界为 1/75600，仍大于 10⁻⁶。',
          '四项和为 0.3102681577……，下一项已经小于 10⁻⁶。',
        ][step]);
      return;
    }
    setFeedback(undefined);
    if (step === correct.length - 1) setDone(true);
    else { setChoice(undefined); setStep(value => value + 1); }
  }

  function reset() {
    setStep(0);
    setChoice(undefined);
    setFeedback(undefined);
    setDone(false);
    firstOption.current?.focus({ preventScroll: true });
  }

  return <div className="thinking-exercise">
    {!done ? <>
      <header className="thinking-question">
        <h3 id="calculus-question">{questions[step]}</h3>
        <p>{en ? 'Target integral' : '目标积分'}<Formula tex={integral} display /></p>
        {step === 1 && <p>{en ? 'Maclaurin expansion' : 'Maclaurin 展开'}<Formula tex={sineExpansion} display /></p>}
        {step >= 2 && <p>{en ? 'Integrated series' : '积分后的级数'}<Formula tex={series} display /></p>}
        {step === 3 && <p>{en ? 'Use the first four terms (n = 0, 1, 2, 3).' : '取前四项（n = 0, 1, 2, 3）。'}</p>}
      </header>
      <div role="group" aria-labelledby="calculus-question" className="thinking-choice-list">
        {options[step].map(({ value, label }, index) => <button key={value} ref={index === 0 ? firstOption : undefined}
          type="button" className="thinking-choice" aria-pressed={choice === value}
          onClick={() => { setChoice(value); setFeedback(undefined); }}>
          {label}
        </button>)}
      </div>
      <div className="thinking-feedback-row">
        <div className="thinking-guidance">
          <HfiLogo variant="mark" />
          <p role="status" aria-live="polite">{feedback ?? guidance[step]}</p>
        </div>
        <button type="button" className="thinking-continue" disabled={!choice} onClick={check}>
          {en ? 'Check' : '检查'}
        </button>
      </div>
    </> : <div className="thinking-result" ref={result} tabIndex={-1}>
      <div>
        <h3>{en ? 'The next omitted term certifies the accuracy.' : '下一项余项给出精度保证。'}</h3>
        <p>{en ? 'Using the Maclaurin series for sin(x²), four terms give an alternating remainder below 10⁻⁶. Three terms are not enough.' : '使用 sin(x²) 的 Maclaurin 级数时，四项的交错级数余项小于 10⁻⁶；三项还不够。'}</p>
      </div>
      <div className="thinking-result-equation">
        <Formula tex={String.raw`\displaystyle\sum_{n=0}^{3}\frac{(-1)^n}{(4n+3)(2n+1)!}=\frac{258019}{831600}\approx0.3102681578`} display />
        <Formula tex={String.raw`\left|R_4\right|\leq\frac{1}{(4\cdot4+3)(9)!}=\frac{1}{6894720}<10^{-6}`} display />
        <Formula tex={String.raw`\boxed{\int_0^1\sin(x^2)\,\mathrm{d}x\approx0.31026816}`} display />
      </div>
      <ResetExercise onReset={reset} en={en} />
    </div>}
  </div>;
}

function LiteratureExercise({ en }: { en: boolean }) {
  const [step, setStep] = useState(0);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [inference, setInference] = useState<'ambivalence' | 'utility' | 'rejection'>();
  const [feedback, setFeedback] = useState<string>();
  const [done, setDone] = useState(false);
  const firstOption = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const isEvidence = (item: Evidence) => evidence.includes(item);

  useEffect(() => {
    if (done) result.current?.focus({ preventScroll: true });
    else if (step > 0) firstOption.current?.focus({ preventScroll: true });
  }, [step, done]);

  function toggle(item: Evidence) {
    setEvidence(current => current.includes(item) ? current.filter(value => value !== item) : [...current, item]);
    setFeedback(undefined);
  }

  function check() {
    if (step === 0) {
      const valid = evidence.length === 2 && isEvidence('hidden') && isEvidence('display');
      if (!valid) {
        setFeedback(en
          ? 'Follow the clock from where it was kept through the moment it became visible to the town.'
          : '沿着时钟的位置变化读下去：它最初被放在哪里，后来又出现在什么地方？');
        return;
      }
      setStep(1);
      setFeedback(undefined);
      return;
    }
    if (!inference) return;
    if (inference !== 'ambivalence') {
      setFeedback(en
        ? inference === 'utility'
          ? 'The display might advertise the brass, but it does not explain why Vale leaves the hands fixed at the town’s last departure.'
          : 'A finished repair would restore the clock’s movement; Vale displays it while leaving its most telling feature untouched.'
        : inference === 'utility'
          ? '展示或许能凸显黄铜的价值，却解释不了 Vale 为什么让指针停在小镇最后一班列车离开的时刻。'
          : '修好时钟本该让它重新走动；Vale 把它挂出来，却保留了最耐人寻味的细节。');
      return;
    }
    setFeedback(undefined);
    setDone(true);
  }

  function reset() {
    setStep(0);
    setEvidence([]);
    setInference(undefined);
    setFeedback(undefined);
    setDone(false);
    firstOption.current?.focus({ preventScroll: true });
  }

  const selectedPrompt = step === 0
    ? en ? 'Which details best reveal the shift from concealment to display?' : '哪组细节最清楚地呈现了时钟从被藏起到公开展示的变化？'
    : en ? 'What does that shift suggest about Vale, alongside his explanation?' : '结合 Vale 给出的理由，这种变化暗示了他怎样的态度？';
  const evidenceOptions: { value: Evidence; label: string }[] = [
    { value: 'hidden', label: '“lay face down in his repair shop”' },
    { value: 'departure', label: '“the minute the last train had left town”' },
    { value: 'display', label: '“it hung above his door”' },
    { value: 'stopped', label: '“never reset the hands”' },
  ];

  return <div className="thinking-exercise">
    {!done && <h3 id="literature-question" className="thinking-literature-question">{selectedPrompt}</h3>}
    <blockquote className="thinking-passage" lang="en">
      <p>When the town sold the old station, Mr. Vale bought its clock. “For the brass,” he told us. All summer it {isEvidence('hidden') ? <mark>lay face down in his repair shop</mark> : 'lay face down in his repair shop'}, its hands fixed at 4:17, {isEvidence('departure') ? <mark>the minute the last train had left town</mark> : 'the minute the last train had left town'}.</p>
      <p>By October, {isEvidence('display') ? <mark>it hung above his door</mark> : 'it hung above his door'}. He polished the rim until it caught the streetlight but {isEvidence('stopped') ? <mark>never reset the hands</mark> : 'never reset the hands'}. Whenever we asked why, he tightened a screw in another clock. “A clock is only a box of gears,” he said.</p>
    </blockquote>
    {!done ? <>
      {step === 0 && <div role="group" aria-labelledby="literature-question" className="thinking-evidence-list">
        {evidenceOptions.map(({ value, label }, index) => <button key={value} ref={index === 0 ? firstOption : undefined}
          type="button" className="thinking-evidence-choice" aria-pressed={isEvidence(value)} onClick={() => toggle(value)}>{label}</button>)}
      </div>}
      {step === 1 && <div role="group" aria-labelledby="literature-question" className="thinking-choice-list">
        <button type="button" ref={firstOption} className="thinking-choice" aria-pressed={inference === 'ambivalence'}
          onClick={() => { setInference('ambivalence'); setFeedback(undefined); }}>
          {en ? 'He keeps the last departure visible while calling the clock mere brass, leaving his attachment unspoken.' : '他把小镇最后一班列车的时刻留在众人眼前，却只说自己看中黄铜；这份牵挂始终没有被说破。'}
        </button>
        <button type="button" className="thinking-choice" aria-pressed={inference === 'utility'}
          onClick={() => { setInference('utility'); setFeedback(undefined); }}>
          {en ? 'He displays the clock chiefly to advertise the brass and attract customers to his repair shop.' : '他把时钟挂出来，主要是为了展示黄铜并吸引顾客来修理铺。'}
        </button>
        <button type="button" className="thinking-choice" aria-pressed={inference === 'rejection'}
          onClick={() => { setInference('rejection'); setFeedback(undefined); }}>
          {en ? 'By leaving it stopped above his door, Vale makes an unmistakable public protest against the town’s decision.' : 'Vale 把停住的时钟挂在门上，是在明确公开抗议小镇卖掉车站。'}
        </button>
      </div>}
      <div className="thinking-feedback-row">
        <div className="thinking-guidance">
          <HfiLogo variant="mark" />
          <p role="status" aria-live="polite">{feedback ?? (step === 0
          ? en ? 'Trace where the clock is kept, then where Vale chooses to display it.' : '先找出时钟被藏起的位置，再找出 Vale 后来主动展示它的地方。'
            : en ? 'Read the display alongside Vale’s claim that he bought the clock for its brass.' : '把公开展示的动作与 Vale 所说的“为了黄铜”放在一起理解。')}</p>
        </div>
        <button type="button" className="thinking-continue" disabled={step === 0 ? evidence.length !== 2 : !inference} onClick={check}>
          {en ? 'Check' : '检查'}
        </button>
      </div>
    </> : <div className="thinking-result" ref={result} tabIndex={-1}>
      <div>
        <h3>{en ? 'The shift makes the object speak.' : '位置的变化让物件有了言外之意。'}</h3>
        <p>{en
          ? 'The clock moves from face down in the shop to a place above Vale’s door, yet its hands remain fixed at the town’s last departure. The public display and private refusal to reset it complicate his claim that he wanted only the brass: he preserves a moment of local history without admitting what it means to him.'
          : '时钟从修理铺里被扣着，变成 Vale 门上的展示物；可指针仍停在小镇最后一班列车离开的时刻。公开展示与拒绝校准并置，让“只为了黄铜”的说法变得不完整：他保留了小镇的一段历史，却没有说出它对自己的意义。'}</p>
      </div>
      <ResetExercise onReset={reset} en={en} />
    </div>}
  </div>;
}

export function ThinkingDemo() {
  const en = useLanguage() === 'en';
  const [subject, setSubject] = useState<Subject>('calculus');
  return <section className="thinking-demo" data-thinking-subject={subject} id="thinking" aria-labelledby="thinking-heading">
    <header className="thinking-intro">
      <div className="thinking-brand-story">
        <div className="thinking-brand-copy">
          <p className="thinking-brand-lead">{en
            ? 'HiFive is your AI study copilot, helping you find clues, clarify ideas, and test your thinking;'
            : 'HiFive 是你的 AI 学习副驾，陪你找线索，理清思路，验证想法；'}</p>
          <h2 id="thinking-heading" className="thinking-brand-promise">
            <img className="thinking-brand-sticker" src="/hifive.svg" alt="" aria-hidden="true" />
            <span>{en ? 'Keep the joy of figuring it out.' : '把想出答案的快乐留给你。'}</span>
          </h2>
        </div>
        <PlatformTabs<Subject> size="lg" aria-label={en ? 'Choose an exercise' : '选择练习'} value={subject} onValueChange={setSubject}
          highlightClassName="bg-[var(--surface)] shadow-sm"
          options={[
            { value: 'calculus', label: en ? 'AP Calculus BC' : 'AP 微积分 BC', icon: <HugeiconsIcon icon={Calculator01Icon} aria-hidden /> },
            { value: 'literature', label: 'AP Lit', icon: <HugeiconsIcon icon={BookOpen01Icon} aria-hidden /> },
          ]} />
      </div>
    </header>
    <article className="thinking-post">
      {subject === 'calculus' ? <CalculusExercise key={subject} en={en} /> : <LiteratureExercise key={subject} en={en} />}
    </article>
    <p className="thinking-settings-note">{en ? 'Hint-first guidance is in Settings.' : '学科对话的提示引导可在设置中自由开关。'}</p>
  </section>;
}
