import { figureFontFamilies, type FigureFont } from './scene.ts';

const allowedStyle = /^(?:color|background(?:-color)?|display|grid(?:-template-columns|-template-rows|-template-areas|-auto-columns|-auto-rows|-auto-flow|-column|-row|-area)?|flex(?:-wrap|-direction|-basis|-grow|-shrink)?|order|(?:row-|column-)?gap|align-(?:content|items|self)|justify-(?:content|items|self)|place-(?:content|items|self)|text-align|text-decoration(?:-color|-style|-thickness)?|text-transform|text-indent|text-overflow|font-(?:weight|size|style|family|variant-numeric)|line-height|white-space|padding(?:-\w+)?|margin(?:-\w+)?|border(?:-\w+){0,2}|(?:max-|min-)?(?:width|height|inline-size|block-size)|aspect-ratio|opacity|vertical-align|overflow(?:-x|-y|-wrap)?|word-break|box-sizing|list-style(?:-type|-position)?|column-count|column-width|position|top|right|bottom|left|inset(?:-\w+)?|z-index|transform(?:-origin)?|fill|stroke|stroke-width)$/;
export const safeWidgetValue = (value: string) =>
  value.length <= 200 && !/[\\@;"'{}!]|\/\*|url|image|expression|attr\(|var\(|env\(/i.test(value);

const fontAliases = new Map<string, FigureFont>([
  ['sans', 'sans'], ['sans-serif', 'sans'], ['system-ui', 'sans'], ['arial', 'sans'],
  ['geist', 'sans'], ['geist variable', 'sans'], ['serif', 'serif'], ['georgia', 'serif'], ['times new roman', 'serif'],
  ['rounded', 'rounded'], ['nunito', 'rounded'], ['mono', 'mono'], ['monospace', 'mono'], ['geist mono variable', 'mono'],
  ['hand', 'hand'], ['caveat', 'hand'], ['cursive', 'hand'],
]);

// Styles stay declarative and cannot reach host variables, URLs, selectors or fonts.
export function widgetStyles(raw: string) {
  const style: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim().toLowerCase();
    const value = part.slice(colon + 1).trim();
    if (name === 'font-family') {
      if (value === 'inherit') style.fontFamily = 'inherit';
      const family = value.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
      const font = fontAliases.get(family);
      if (font) style.fontFamily = figureFontFamilies[font];
      continue;
    }
    if (!value || !allowedStyle.test(name) || !safeWidgetValue(value)) continue;
    if (name === 'position' && !['static','relative','absolute'].includes(value)) continue;
    if (name === 'z-index' && !/^(?:auto|[0-9]|10)$/.test(value)) continue;
    if (name === 'transform' && !/^(?:none|(?:(?:translate(?:X|Y)?|scale(?:X|Y)?|rotate)\([-+\d.,\s%a-z]+\)\s*)+)$/i.test(value)) continue;
    if (name === 'font-size') {
      if (/^(?:\d*\.)?\d+(?:px|rem|em|%)$/.test(value)) style.fontSize = `max(1rem, ${value})`;
      else if (value === 'inherit') style.fontSize = value;
      continue;
    }
    style[name.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase())] = value;
  }
  return style;
}
