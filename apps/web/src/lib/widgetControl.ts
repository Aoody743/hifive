import type { DefaultTreeAdapterTypes } from 'parse5';

const localName = /^[\w.-]{1,80}$/;
export const widgetInputTypes = new Set(['text','search','number','range','checkbox','radio','color','date','time','datetime-local','month','week']);

export function widgetDomId(scope: string, value: string | undefined) {
  return value && localName.test(value) ? `${scope}-${value}` : undefined;
}

export function widgetIdList(scope: string, value: string | undefined) {
  const ids = value?.trim().split(/\s+/).map(id=>widgetDomId(scope,id)).filter(Boolean);
  return ids?.length ? ids.join(' ') : undefined;
}

// Only fragment references in this widget; no links to host IDs or remote SVGs.
export function widgetSvgReference(scope: string, value: string) {
  const name = /^url\(\s*#([\w.-]{1,80})\s*\)$/.exec(value)?.[1];
  return name ? `url(#${widgetDomId(scope,name)})` : undefined;
}

export function widgetInputType(type: string | undefined) {
  return type && widgetInputTypes.has(type) ? type : 'text';
}

export function widgetInputValue(input: { type: string; value: string; checked: boolean; valueAsNumber: number }) {
  if (input.type==='checkbox') return input.checked;
  if (input.type==='number'||input.type==='range') return Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : '';
  return input.value;
}

function optionText(children: DefaultTreeAdapterTypes.ChildNode[]) {
  const pending = [...children].reverse();
  let text = '', count = 0;
  while (pending.length && count++ < 2400) {
    const node = pending.pop()!;
    if ('value' in node) text += node.value;
    else if ('childNodes' in node) pending.push(...[...node.childNodes].reverse());
  }
  return text.replace(/\s+/g, ' ').trim();
}

// Generated HTML may use either a controlled select value or native option[selected].
export function widgetSelectValue(select: DefaultTreeAdapterTypes.Element, explicit?: string) {
  if (explicit !== undefined) return explicit;
  const pending = select.childNodes.map(node => ({node,disabled:false})).reverse();
  let first: string | undefined, selected: string | undefined, count = 0;
  while (pending.length && count++ < 2400) {
    const {node,disabled} = pending.pop()!;
    if (!('tagName' in node)) continue;
    const attrs = Object.fromEntries(node.attrs.map(({name,value}) => [name,value]));
    const unavailable = disabled || 'disabled' in attrs;
    if (node.tagName === 'option') {
      const value = attrs.value ?? optionText(node.childNodes);
      if (first === undefined && !unavailable) first = value;
      if ('selected' in attrs) selected = value;
    } else {
      pending.push(...node.childNodes.map(child => ({node:child,disabled:unavailable})).reverse());
    }
  }
  return selected ?? first ?? '';
}
