import jsep from 'jsep';
import { answerParts } from './chatDiagram.ts';
import type { Scene, Widget } from './scene.ts';

type Span = [number, number];
type Scalar = (x: number, a: number) => number;
type Curve = { fn: string; x: Span; y: Span; a?: [number, number, number]; tangent?: boolean };
export type FigureSpec =
  | Widget
  | Scene
  | Preset;
export type Preset =
  | { type: 'tax'; at: number }
  | { type: 'pendulum'; at: number; squared: boolean; g: number }
  | ({ type: 'plot'; at: number } & Curve);

export const figureGuidance = `HiFive can present freely generated visual answers and small applications in ordinary replies AND Markdown files. You design the content, markup, layout, graphics and interactions; this is not a catalog of predefined lessons or chart templates. Use this across subjects and everyday tasks: visual study guides, chemistry and biology explanations, annotated diagrams, timelines, exam schedules, packing or preparation checklists, comparisons, decision trees, recipes, worked solutions, calculators, flashcards and exploratory models. These are examples, not a list of permitted topics. Combine ordinary prose, semantic HTML, SVG, formulas and controls wherever they explain the answer best. A useful static layout is as valid as an interactive simulation; do not add sliders or buttons just to qualify. Do not turn a spatial, molecular or quantitative explanation into text-only buttons. Respect text-only requests. Preserve supplied facts, dates and quantities; distinguish illustrative models from measurements. All content, code and figures follow the server content policy.
Choose an original composition suited to the student's actual request, in their language. A working text-evidence example:
\`\`\`hifi-ui
{"tab":"Perspective","title":"How does the narrator signal uncertainty?","state":{"word":""}}
if(e.id)s.word=e.id
const words=["I","perhaps","misheard"]
return '<blockquote>'+words.map(w=>'<button data-id="'+w+'" aria-pressed="'+(s.word===w)+'">'+w+'</button>').join(' ')+'</blockquote><p>'+(s.word==="perhaps"?"Perhaps qualifies the claim.":s.word==="I"?"First person limits the evidence.":"Misheard suggests a possible error.")+'</p>'
\`\`\`
The first line is one JSON header. For interactive content, the rest is a JavaScript function body with no imports; return an HTML string. Each event reruns it with mutable JSON state s and event e ({} initially). Buttons with data-id="name" send e.id="name", e.type="click". Inputs, textarea and native select send e.type="input", e.id and e.value: range/number give numbers, checkbox gives boolean, radio/select/text/date/time/color give strings. Reflect state into value, checked, selected or aria-pressed. Give event controls stable nonempty data-id values that match the e.id you handle. Use output or aria-live="polite" for changing results. For direct manipulation put data-drag="name" on an svg with viewBox: e.x,e.y use viewBox units, with e.down/e.drag/e.up. Also provide equivalent named keyboard controls. Optional animate:true gives playback and e.dt seconds; animate only to explain change. No host DOM, imports, scripts, network, forms, external resources, timers or event attributes. State travels with shared content, so never store secrets or real grades.
For noninteractive layouts set mode:"static" and write ordinary HTML after the header, without JavaScript or return. For example:
\`\`\`hifi-ui
{"mode":"static"}
<section><h3>08:00-10:00 · Room 605</h3><div style="display:grid;grid-template-columns:1fr 2fr;gap:6px"><div style="background:#205ce4;color:white;padding:16px;border-radius:6px">MCQ<br>40 min</div><div style="background:#007c69;color:white;padding:16px;border-radius:6px">FRQ<br>80 min</div></div><div style="display:flex;justify-content:space-between"><time>08:00</time><time>08:40</time><time>10:00</time></div></section>
\`\`\`
Header title is optional; omit it if the HTML already has its own heading. A static answer needs no forced controls. Interactive state is limited to 32 KiB, source to 64 KiB and generated markup to 256 KiB: enough for a complete explanation or compact tool. Prefer concise, understandable content to oversized markup.
Optional header presentation choices: font:"sans" (default clear Chinese/English), "serif" (long literary excerpts), "rounded" (short approachable activities), "mono" (code or aligned measurements), "hand" (short intentional annotations only); layout:"stack" (default), "split" (visual and explanation), "compare" (parallel alternatives), "grid" (a set of equivalent items); density:"comfortable" (default) or "compact" (dense comparison/data). Layout arranges top-level HTML siblings and collapses on narrow containers. Choose at most one main font and layout; keep ordinary body copy and controls in sans, and code in mono. You can put data-font, data-layout or data-density with the same allowed values on a local element. Do not use arbitrary font-family names or turn all labels into handwriting or italics.
Compose semantic HTML with inline grid/flex, local positioning, spacing, colors and typography; SVG paths, groups, labels, local defs/markers/gradients/clipPaths; semantic tables, lists, definition lists, fieldsets, details, code, blockquotes, headings and native controls. Local SVG url(#id) references are supported; external resources are not. Layout presets are optional conveniences; arbitrary nested HTML, responsive grid/flex and SVG compositions are welcome. Use <tex>...</tex> or <tex display>...</tex> for KaTeX, including chemistry \\ce{...} and units \\pu{...}. In JavaScript strings escape backslashes, e.g. '<tex>\\\\ce{2 H2 + O2 -> 2 H2O}</tex>'. Ordinary Markdown also supports these commands inside math delimiters.
For chemistry, combine balanced reaction equations and physical states with useful molecular/particle diagrams, bond or charge changes, energy profiles, equilibrium, titration or rate comparisons. Use 2D SVG with element labels, meaningful bonds/arrows and a clear legend, and update the visual from the same state as the explanation. Conserve atoms/charge, distinguish bond energy from activation energy, and identify schematic values and assumptions. Do not present arbitrary animation or decorative particles as a quantitative simulation. Do not claim a 3D molecular engine, web access, an experiment or a data source you did not use.
The host supplies readable typography and theme-aware defaults. Use 16px+ body copy and readable SVG labels, meaningful hierarchy and consistent units. Give SVGs a title/aria-label and controls a name (enclosing label, for/id or aria-label). Keep labels and controls legible on phones, use wrapping or auto-fit grids instead of fixed desktop columns, and let tables scroll when needed. Avoid duplicated headings, redundant secondary labels, decorative cards and giant numbers. A meaningful timeline band, checklist or framed individual tool is fine. Separate style sheets/classes and page-level fixed/sticky overlays are unsupported. Example:
\`\`\`hifi-ui
{"tab":"Scale","title":"How does scale affect area?","font":"sans","layout":"stack","state":{"scale":2}}
if(e.type==="input" && e.id==="scale") s.scale=Number(e.value)
const side=32*s.scale
return '<svg viewBox="0 0 300 200" aria-label="A square grows as its scale changes"><rect x="24" y="20" width="'+side+'" height="'+side+'" fill="#deebff" stroke="#205ce4" stroke-width="2"/><text x="205" y="90" fill="currentColor" font-size="18">Area = '+s.scale*s.scale+'</text><text x="205" y="120" fill="currentColor" font-size="18">Scale = '+s.scale+'</text></svg><label>Scale <input type="range" data-id="scale" min="1" max="5" step="0.5" value="'+s.scale+'" aria-label="Scale"> '+s.scale+'</label>'
\`\`\`
For example, compare actual supplied measurements with a shared baseline and scale, not unrelated progress rings. Reveal cause and effect by updating both the visual and a short readout from the same state. For a process, highlight the selected stage and its connections; for a timeline, preserve chronological order; for a text passage, keep the original words readable while highlighting evidence. Do not claim a generated exploration is an official assessment or save real grades in widget state.
Make one brief internal pass for factual accuracy, equations/units, the initial view and a representative interaction. Correct obvious errors without repeatedly rebuilding the answer or exposing implementation checks. Fill the available column, use a tight SVG viewBox and responsive dimensions, and leave space for labels and dynamic feedback.
For a diagram with continuous numeric sliders you may instead use hifi-draw:
\`\`\`hifi-draw
{"tab":"Area","title":"What happens when you double the width?","intro":"The rectangle has width $w$ and height $h$.","formula":"A=w\\\\times h","conclusion":"With height fixed, doubling the width doubles the area.","result":"Area = {{area}}","state":{"w":200,"h":120},"controls":[["w","Width",30,400],["h","Height",30,210]]}
if(e.down||e.drag){s.w=clamp(e.x-30,30,400);s.h=clamp(e.y-20,30,210)}
s.area=s.w*s.h
rect(30,20,s.w,s.h,"#deebff",blue,2)
handle(30+s.w,20+s.h)
ink(240,270,"A = "+Math.round(s.area))
\`\`\`
First line is single-line JSON. Optional font uses the same five font choices as hifi-ui; default sans keeps labels clear and upright. State is up to 24 finite numbers keyed by simple identifiers. Provide 1-6 controls [key,label,min,max] matching state. Remaining lines are plain JavaScript executed afresh each frame in isolation. Mutate s (saved state) on e.down (press) or e.drag (move while pressed), e.up (release), coordinates e.x,e.y on a 480x300 canvas. Slider changes automatically update s. Optional header "animate":true adds playback, e.dt seconds since last animation tick (0 otherwise); update a state variable using e.dt. Include direct manipulation and visible feedback. Use the student's language.
Draw by calling line(x1,y1,x2,y2,color,width), circle(cx,cy,r,fill,stroke,width), rect(x,y,w,h,fill,stroke,width), path(svgPathData,stroke,width,fill), text(x,y,value,color,size,anchor). Colors optional, hex or "none". Text centered by default, size 18+, anchor start/middle/end. Use clamp(v,min,max), Math, loops and custom functions. No DOM, imports, network, raw HTML, timers or external libraries. Keep under 200 shapes, labels within bounds and avoid overlap. Never show the source outside the fence.
The platform vertically arranges title (the question), intro (one sentence), drawing, controls, formula (optional display TeX without delimiters, double escape backslashes in JSON), conclusion (why it works) and result (one or two live readouts separated by \\n using {{stateKey}}). Use inline $...$ in prose. Do not duplicate this content outside the fence. For related examples give each a short tab label and put consecutive fences together, separated only by whitespace. For a file use a distinct overall Markdown heading inside hifi-file.
Design the drawing around the actual concept, not a generic chart. Built-in colors blue, green, orange, gray are constants. Use handle(x,y,color) on draggable points, guide(x1,y1,x2,y2) for dashed projections, arrow(x1,y1,x2,y2,color) for direction, ink(x,y,shortValue,color) for handwritten annotations e.g. ink(160,65,"v = "+s.v,blue). Put units on axes. Use whitespace, 25px margins and keep top-right 50x40 free. No panel outlines, background, title, controls or long text inside the drawing. Prefer one meaningful slider or two. Test initial and extreme values mentally before responding.
Compose as many sections as the explanation needs; up to 12 visual blocks can appear in one answer. Use a single composed hifi-ui for related content, or interleave independent blocks with prose. Consecutive visual blocks share tabs, so separate them with meaningful prose when the reader needs to see them together. Static SVG is available whenever it is the clearest medium. Preserve relevant hifi-ui, hifi and hifi-draw blocks exactly when summarizing or editing.`;

const functions = new Map<string, (x: number) => number>([
  ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan], ['sqrt', Math.sqrt],
  ['exp', Math.exp], ['ln', Math.log], ['log', Math.log10], ['abs', Math.abs],
]);

// jsep only parses. Resolve every allowed name locally, never evaluate source as JS.
export function curveFunction(source: string, parameter: boolean) {
  if (source.length > 160 || !/^[0-9a-z+*/^().\s-]+$/.test(source)) throw Error('Invalid expression');
  function visit(node: jsep.Expression, depth = 0): Scalar {
    if (depth > 16) throw Error('Expression too deep');
    const child = (value: jsep.Expression) => visit(value, depth + 1);
    const n = node as jsep.CoreExpression;
    switch (n.type) {
      case 'Literal': {
        const v = n.value;
        if (typeof v === 'number' && Number.isFinite(v)) return () => v;
        break;
      }
      case 'Identifier':
        if (n.name === 'x') return x => x;
        if (n.name === 'a' && parameter) return (_, a) => a;
        if (n.name === 'pi') return () => Math.PI;
        if (n.name === 'e') return () => Math.E;
        break;
      case 'UnaryExpression': {
        const operand = child(n.argument);
        if (n.operator === '-') return (x,a) => -operand(x,a);
        if (n.operator === '+') return operand;
        break;
      }
      case 'BinaryExpression': {
        // Mathematical powers bind before a leading sign. Explicit parentheses
        // are represented by identity calls so (-x)^2 stays distinct.
        if (n.operator === '**' && n.left.type === 'UnaryExpression') {
          const sign = n.left as jsep.UnaryExpression;
          return child({ ...sign, argument: { ...n, left: sign.argument } });
        }
        const l = child(n.left), r = child(n.right);
        switch (n.operator) {
          case '+': return (x,a) => l(x,a) + r(x,a);
          case '-': return (x,a) => l(x,a) - r(x,a);
          case '*': return (x,a) => l(x,a) * r(x,a);
          case '/': return (x,a) => l(x,a) / r(x,a);
          case '**': return (x,a) => l(x,a) ** r(x,a);
        }
        break;
      }
      case 'CallExpression': {
        if (n.callee.type === 'Identifier' && n.callee.name === '_group' && n.arguments.length === 1) return child(n.arguments[0]);
        const fn = n.callee.type === 'Identifier' && functions.get(String(n.callee.name));
        if (!fn || n.arguments.length !== 1) break;
        const arg = child(n.arguments[0]);
        return (x,a) => fn(arg(x,a));
      }
    }
    throw Error('Unknown expression');
  }
  const grouped = source.replace(/([a-z]+)\s*\(|\(/g, (_, name) => `${name ?? '_group'}(`);
  const tree = jsep(grouped.replaceAll('^', '**'));
  const evaluate = visit(tree);
  return { evaluate, tex: expressionTex(tree) };
}

// Print from the same validated tree as the curve, including explicit grouping.
function expressionTex(expression: jsep.Expression): string {
  const n = expression as jsep.CoreExpression;
  switch (n.type) {
    case 'Identifier': return n.name === 'pi' ? '\\pi ' : n.name;
    case 'Literal': return String(n.value);
    case 'UnaryExpression': return n.operator + expressionTex(n.argument);
    case 'CallExpression': {
      const name = n.callee.name;
      const arg = expressionTex(n.arguments[0]);
      if (name === 'sqrt') return `\\sqrt{${arg}}`;
      if (name === 'abs') return `\\left|${arg}\\right|`;
      return `${name === '_group' ? '' : `\\${name}`}\\left(${arg}\\right)`;
    }
    case 'BinaryExpression': {
      const l = expressionTex(n.left), r = expressionTex(n.right);
      if (n.operator === '/') return `\\frac{${l}}{${r}}`;
      if (n.operator === '**') return `${l}^{${r}}`;
      if (n.operator === '*') return `${l}\\cdot ${r}`;
      return l + n.operator + r;
    }
    default: throw Error('Unsupported expression');
  }
}

function between(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && v >= min && v <= max;
}

function span(pair: unknown): pair is Span {
  return Array.isArray(pair) && pair.length === 2 && pair.every(v => between(v, -1e5, 1e5)) && pair[1] - pair[0] >= .001;
}

export function parseFigure(block: string): { spec: Preset; evaluate?: Scalar; tex?: string } | undefined {
  if (block.length > 1200) return;
  try {
    const raw = JSON.parse(block.trim().split(/\r?\n/).slice(1,-1).join('\n'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const { type, fn, x, y, a, squared = false, g = 9.81, tangent = false } = raw;
    if (type === 'tax' && between(raw.at ?? 9, 0, 18)) return { spec: { type, at: raw.at ?? 9 } };
    if (type === 'pendulum' && between(raw.at ?? 1, .05, 2) && between(g, .1, 100) && typeof squared === 'boolean') {
      return { spec: { type, at: raw.at ?? 1, g, squared } };
    }
    if (type !== 'plot' || typeof fn !== 'string' || !span(x) || !span(y) || typeof tangent !== 'boolean') return;
    const at = raw.at ?? (x[0]+x[1])/2;
    if (!between(at,...x)) return;
    if (a !== undefined && (!Array.isArray(a) || a.length !== 3 || !span(a.slice(0,2)) || !between(a[2], a[0], a[1]))) return;
    return { spec: { type, fn, x, y, at, a, tangent }, ...curveFunction(fn, !!a) };
  } catch { return; }
}

export function figureSnapshot(text: string, changes: Map<number, FigureSpec>) {
  if (!changes.size) return text;
  let index = 0;
  return answerParts(text).map(part => {
    if (part.kind !== 'interactive') return part.text;
    const spec = changes.get(index++);
    if (spec?.type === 'scene' || spec?.type==='ui') {
      const { type, code, ...header } = spec;
      const fence = '`'.repeat(Math.max(3,...Array.from(code.matchAll(/`+/g),m=>m[0].length+1)));
      return `${fence}hifi-${type==='ui'?'ui':'draw'}\n${JSON.stringify(header)}\n${code}\n${fence}`;
    }
    return spec ? `\`\`\`hifi\n${JSON.stringify(spec)}\n\`\`\`` : part.text;
  }).join('');
}
