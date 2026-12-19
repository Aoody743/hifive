type State = Record<string, number>;
export const figureFonts = ['sans', 'serif', 'rounded', 'mono', 'hand'] as const;
export type FigureFont = typeof figureFonts[number];
export const widgetLayouts = ['stack', 'split', 'compare', 'grid'] as const;
export const widgetDensities = ['comfortable', 'compact'] as const;
export const widgetLimits = { source:65536, state:32768, html:262144 } as const;
export const figureFontFamilies: Record<FigureFont, string> = {
  sans: '"Geist Variable", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
  serif: '"Iowan Old Style", "Palatino Linotype", "Songti SC", "Noto Serif CJK SC", Georgia, serif',
  rounded: 'Nunito, "Hiragino Maru Gothic ProN", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
  mono: '"Geist Mono Variable", "SF Mono", Consolas, "PingFang SC", monospace',
  hand: 'Caveat, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
};
export type Annotation = [number,number,string,'blue'|'green'|'ink'];
export type Scene = {
  type: 'scene'; title: string; state: State; code: string; animate?: boolean;
  font?: FigureFont;
  tab?: string; intro?: string; formula?: string; conclusion?: string; result?: string;
  controls: [string, string, number, number][];
};
export type Frame = { x?: number; y?: number; down?: boolean; drag?: boolean; up?: boolean; dt?: number; id?: string; value?: string|number|boolean; type?: string };
export type Widget = {
  type:'ui'; title:string; tab?:string; animate?:boolean; state:Record<string,unknown>; code:string;
  mode?:'static'|'interactive';
  font?: FigureFont; layout?: typeof widgetLayouts[number]; density?: typeof widgetDensities[number];
};

const isOption = <T extends string>(value: unknown, options: readonly T[]): value is T =>
  typeof value === 'string' && options.includes(value as T);

export function validWidgetState(state:unknown): state is Widget['state'] {
  return !!state && typeof state==='object' && !Array.isArray(state) && JSON.stringify(state).length<=widgetLimits.state;
}

export function parseWidget(block:string): Widget | undefined {
  if (block.length>widgetLimits.source) return;
  const [fence,header,...lines]=block.trim().split(/\r?\n/);
  if (!/^(`{3,}|~{3,})\s*hifi-ui$/i.test(fence) || !lines.pop()?.trim().startsWith(fence.slice(0,3))) return;
  try {
    const {title='',tab,state={},animate,font,layout,density,mode}=JSON.parse(header);
    const code=lines.join('\n').trim();
    if (!code || typeof title!=='string' || title.length>120 || !validWidgetState(state) ||
      (tab!==undefined && (typeof tab!=='string' || tab.length>48)) ||
      (animate!==undefined && typeof animate!=='boolean') ||
      (mode!==undefined && mode!=='static' && mode!=='interactive')) return;
    return {type:'ui',title,tab,state,animate:mode==='static'?false:animate,code,...(mode && {mode}),
      ...(isOption(font,figureFonts) && {font}),...(isOption(layout,widgetLayouts) && {layout}),
      ...(isOption(density,widgetDensities) && {density})};
  } catch { return; }
}

function validState(state: State) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  const keys = Object.keys(state);
  return keys.length > 0 && keys.length <= 24 && keys.every(k =>
    /^[a-zA-Z]\w{0,31}$/.test(k) && Number.isFinite(state[k]) && Math.abs(state[k]) <= 1e9);
}

export function parseScene(block: string): Scene | undefined {
  if (block.length > 16000) return;
  const [fence, header, ...lines] = block.trim().split(/\r?\n/);
  if (!/^(`{3,}|~{3,})\s*hifi-draw$/i.test(fence) || !lines.pop()?.trim().startsWith(fence.slice(0,3))) return;
  const code = lines.join('\n').trim();
  try {
    const { title, state, controls, animate, tab, intro, formula, conclusion, result, font } = JSON.parse(header);
    for (const field of [tab, intro, formula, conclusion, result]) {
      if (field !== undefined && (typeof field !== 'string' || field.length > 1200)) return;
    }
    if (!code || !validState(state) || typeof title !== 'string' || !title.trim() || title.length > 90 ||
        !Array.isArray(controls) || !controls.length || controls.length > 6 ||
        (animate !== undefined && typeof animate !== 'boolean') ||
        (font !== undefined && !isOption(font,figureFonts))) return;
    for (const c of controls) {
      if (!Array.isArray(c) || c.length !== 4) return;
      const [k, label, lo, hi] = c;
      if (typeof k !== 'string' || !Object.hasOwn(state,k) || typeof label !== 'string' || label.length > 40 ||
        !Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi || state[k] < lo || state[k] > hi) return;
    }
    return { type:'scene', title, state, controls, animate, code, tab, intro, formula, conclusion, result, ...(font && {font}) };
  } catch { return; }
}

export function frameResult(json: string, scene: Scene) {
  if (typeof json !== 'string' || json.length > 34000) throw Error('Invalid frame');
  const { state, svg, notes=[] } = JSON.parse(json);
  if (!Array.isArray(notes) || notes.length>8 || !notes.every(n=>Array.isArray(n) && n.length===4 &&
    Number.isFinite(n[0]) && Number.isFinite(n[1]) && typeof n[2]==='string' && n[2].length<=48 &&
    ['blue','green','ink'].includes(n[3]))) throw Error('Invalid annotation');
  if (!validState(state) || typeof svg !== 'string' || !svg ||
      !scene.controls.every(([key,,lo,hi]) => Object.hasOwn(state,key) && state[key] >= lo && state[key] <= hi)) {
    throw Error('Invalid scene state');
  }
  return { state: state as State, notes:notes as Annotation[], svg: `<svg viewBox="0 0 480 300">${svg}</svg>` };
}
