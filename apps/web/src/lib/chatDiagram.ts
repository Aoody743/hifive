// A drawing is an unfenced, standalone assistant block. Leave examples inside
// Markdown code alone. Do not feed incomplete XML through a browser parser.
export type AnswerPart = { kind: 'markdown' | 'drawing' | 'pending' | 'source' | 'interactive'; text: string };
export const maxVisualBlocks = 12;

export function answerParts(text: string, streaming = false): AnswerPart[] {
  if (!text.includes('<svg') && !/(`{3,}|~{3,})[ \t]*hifi/i.test(text) && !(streaming && /<s?v?$/.test(text))) return [{ kind: 'markdown', text }];
  const parts: AnswerPart[] = [];
  let start = 0, fence = '', ticks = 0, diagrams = 0, figureStart = -1;
  const lines = /^.*$/gm;
  for (let match = lines.exec(text); match; match = lines.exec(text)) {
    const line = match[0];
    if (!line) { lines.lastIndex++; ticks = 0; continue; }
    const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) {
        if (figureStart >= 0) {
          parts.push({ kind: 'interactive', text: text.slice(figureStart, lines.lastIndex) });
          start = lines.lastIndex;
          figureStart = -1;
        }
        fence = '';
      }
      continue;
    }
    if (marker && !ticks) {
      fence = marker;
      if (/^hifi(?:-draw|-ui)?$/i.test(line.trim().slice(marker.length).trim()) && ++diagrams <= maxVisualBlocks) {
        if (match.index > start) parts.push({ kind: 'markdown', text: text.slice(start, match.index) });
        figureStart = start = match.index;
      }
      continue;
    }
    if (ticks || !/^ {0,3}<svg(?:\s|>|$)/.test(line)) {
      if (streaming && !ticks && lines.lastIndex === text.length && /^ {0,3}<(?:s|sv)?$/.test(line)) {
        if (match.index > start) parts.push({ kind: 'markdown', text: text.slice(start, match.index) });
        parts.push({ kind: 'pending', text: '' });
        return parts;
      }
      for (const run of line.matchAll(/\x60+/g)) {
        if (!ticks) ticks = run[0].length;
        else if (run[0].length === ticks) ticks = 0;
      }
      continue;
    }
    const at = match.index + line.indexOf('<');
    if (at > start) parts.push({ kind: 'markdown', text: text.slice(start, at) });
    const close = text.indexOf('</svg>', at);
    if (close < 0) {
      parts.push({ kind: streaming ? 'pending' : 'source', text: text.slice(at) });
      return parts;
    }
    start = close + 6;
    parts.push({ kind: ++diagrams <= maxVisualBlocks && !/<!DOCTYPE|<!ENTITY/i.test(text) ? 'drawing' : 'source', text: text.slice(at, start) });
    lines.lastIndex = start;
  }
  if (figureStart >= 0 && streaming) parts.push({ kind: 'pending', text: '' });
  else if (start < text.length) parts.push({ kind: 'markdown', text: text.slice(start) });
  return parts;
}

const NS = 'http://www.w3.org/2000/svg';
const shapes = new Set(['path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect']);
const textElements = new Set(['text', 'tspan', 'title', 'desc']);
const paint = /^(?:none|transparent|currentColor|black|white|red|green|blue|gray|grey|orange|purple|yellow|teal|navy|brown|pink|#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8})$/i;
const number = /^[+-]?(?:\d{1,5}(?:\.\d{0,6})?|\.\d{1,6})$/;
const finite = (s: string) => number.test(s) && Math.abs(Number(s)) <= 10000;
const list = (s: string) => s.trim().split(/[ ,\t\r\n]+/);
const id = /^[A-Za-z_][\w.-]{0,47}$/;
const font = /^[\w ,'"\-\u3400-\u9fff]{1,100}$/;
const positions = new Set(['x', 'y', 'dx', 'dy', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'refX', 'refY']);
const sizes = new Set(['width', 'height', 'rx', 'ry', 'r']);
const allowedValues: Record<string, RegExp> = {
  'font-weight': /^(?:normal|bold|[1-9]00)$/,
  'font-style': /^(?:normal|italic)$/,
  'font-family': font,
  'stroke-linecap': /^(?:round|square|butt)$/,
  'stroke-linejoin': /^(?:round|bevel|miter)$/,
  'text-anchor': /^(?:start|middle|end)$/,
  'dominant-baseline': /^(?:auto|middle|central|hanging|alphabetic|baseline)$/,
  'baseline-shift': /^(?:sub|super|baseline)$/,
  'fill-rule': /^(?:evenodd|nonzero)$/,
  'markerUnits': /^(?:strokeWidth|userSpaceOnUse)$/,
  orient: /^(?:auto|auto-start-reverse)$/,
  preserveAspectRatio: /^xMidYMid(?: meet)?$/,
};

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Unsupported drawing');
}

function boxNumbers(raw: string, marker = false) {
  const nums = list(raw);
  check(nums.length === 4 && nums.every(finite));
  const [, , w, h] = nums.map(Number);
  check(w >= (marker ? 1 : 8) && h >= (marker ? 1 : 8) && w <= 4096 && h <= 4096 && w/h <= 16 && h/w <= 16);
  return nums;
}

// Strict positive grammar, not an HTML sanitizer. Rebuild an independent SVG
// document from scratch, never mount model elements into the page. No style
// sheets, href/use, scripts, animation, embedded content or external resources.
export function diagramImage(source: string) {
  if (source.length > 32768 || !source.startsWith('<svg') || /&|<\?|<!(?!--)|\\/.test(source)) return null;
  try {
    const input = new DOMParser().parseFromString(source, 'application/xml');
    const original = input.documentElement;
    check(original.tagName === 'svg' && !input.doctype && !input.querySelector('parsererror'));
    const width = original.getAttribute('width')?.replace(/px$/, '') ?? '';
    const height = original.getAttribute('height')?.replace(/px$/, '') ?? '';
    check(!width || width === '100%' || (finite(width) && +width > 0));
    check(!height || height === 'auto' || (finite(height) && +height > 0));
    const box = boxNumbers(original.getAttribute('viewBox') ?? ('0 0 ' + width + ' ' + height));
    const result = document.implementation.createDocument(NS, 'svg', null);
    const svg = result.documentElement;
    svg.setAttribute('viewBox', box.join(' '));
    svg.setAttribute('width', box[2]);
    svg.setAttribute('height', box[3]);
    const markers = new Set<string>(), refs = new Set<string>();
    let nodes = 0, commands = 0, chars = 0, background = '';
    function copy(el: Element, out: Element, depth: number, inMarker: boolean) {
      check(++nodes <= 200 && depth <= 12 && el.attributes.length <= 24);
      check(el.namespaceURI === original.namespaceURI && (!el.namespaceURI || el.namespaceURI === NS) && !el.prefix);
      const tag = el.tagName;
      for (const a of el.attributes) {
        const key = a.name, v = a.value.trim();
        if (!depth && key === 'xmlns' && v === NS) continue;
        check(!a.namespaceURI && !a.prefix && v.length <= 4096);
        if (!depth && ['width', 'height', 'viewBox'].includes(key)) continue;
        if (key === 'style') {
          check(v.length <= 240);
          for (const declaration of v.split(';')) {
            if (!declaration.trim()) continue;
            const [name, value, ...rest] = declaration.split(':').map(s => s.trim());
            check(value && !rest.length);
            if (!depth && (name === 'background' || name === 'background-color') && paint.test(value)) background = value;
            else if (name === 'font-family' && font.test(value)) out.setAttribute(name, value);
            else check(false);
          }
          continue;
        }
        if (key === 'viewBox' && tag === 'marker') boxNumbers(v, true);
        else if (key === 'id' && tag === 'marker') { check(id.test(v) && !markers.has(v)); markers.add(v); }
        else if (key === 'markerWidth' || key === 'markerHeight') check(tag === 'marker' && finite(v) && +v > 0 && +v <= 48);
        else if (key === 'marker-start' || key === 'marker-end') {
          const ref = /^url\(#([A-Za-z_][\w.-]{0,47})\)$/.exec(v);
          check(!inMarker && shapes.has(tag) && ref);
          refs.add(ref[1]);
        } else if (key === 'fill' || key === 'stroke' || key === 'color') check(paint.test(v));
        else if (positions.has(key)) check(finite(v));
        else if (sizes.has(key)) check(finite(v) && +v >= 0);
        else if (key === 'font-size' || key === 'stroke-width') {
          const n = v.replace(/px$/, '');
          check(finite(n) && +n >= 0 && +n <= (key === 'font-size' ? 180 : 24));
        } else if (['opacity', 'fill-opacity', 'stroke-opacity'].includes(key)) check(finite(v) && +v >= 0 && +v <= 1);
        else if (key === 'stroke-dasharray') {
          const values = list(v);
          check(!inMarker && values.length <= 12 && values.every(n => finite(n) && +n >= 1));
        } else if (key === 'points') {
          const values = list(v);
          check(values.length >= 4 && values.length % 2 === 0 && values.every(finite));
          commands += values.length;
        } else if (key === 'd' && tag === 'path') {
          check(/^[Mm][MmLlHhVvQqTtCcSsAaZz0-9+,.\s-]+$/.test(v));
          const values = v.split(/[MmLlHhVvQqTtCcSsAaZz,\s]+/).filter(Boolean);
          check(values.length >= 2 && values.every(finite));
          commands += values.length + (v.match(/[a-z]/gi)?.length ?? 0);
        } else if (key === 'transform') {
          const op = /^(translate|rotate)\(([0-9+.,\s-]+)\)$/.exec(v);
          check(op);
          const values = list(op[2]);
          check((op[1] === 'rotate' ? [1,3] : [1,2]).includes(values.length) && values.every(finite));
        } else check(Object.hasOwn(allowedValues, key) && allowedValues[key].test(v));
        check(commands <= 2000);
        out.setAttribute(key, v);
      }
      for (const node of el.childNodes) {
        if (node.nodeType === Node.COMMENT_NODE) continue;
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent ?? '';
          if (!text.trim() && !textElements.has(tag)) continue;
          chars += text.length;
          check(textElements.has(tag) && chars <= 4096);
          out.appendChild(result.createTextNode(text));
          continue;
        }
        check(node.nodeType === Node.ELEMENT_NODE);
        const child = node as Element, name = child.tagName;
        if (tag === 'defs') check(name === 'marker' && !inMarker);
        else if (tag === 'text' || tag === 'tspan') check(name === 'tspan');
        else {
          check(tag === 'svg' || tag === 'g' || tag === 'marker');
          check(shapes.has(name) || ['g','text','title','desc'].includes(name) || (tag === 'svg' && name === 'defs'));
        }
        const next = result.createElementNS(NS, name);
        copy(child, next, depth + 1, inMarker || name === 'marker');
        out.appendChild(next);
      }
    }
    copy(original, svg, 0, false);
    for (const ref of refs) check(markers.has(ref));
    if (background) {
      const rect = result.createElementNS(NS, 'rect');
      ['x', 'y', 'width', 'height'].forEach((name, i) => rect.setAttribute(name, box[i]));
      rect.setAttribute('fill', background);
      rect.setAttribute('stroke', 'none');
      svg.prepend(rect);
    }
    const xml = new XMLSerializer().serializeToString(svg);
    return {
      src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml),
      width: +box[2], height: +box[3],
      title: svg.querySelector('title')?.textContent?.slice(0, 160),
    };
  } catch { return null; }
}
