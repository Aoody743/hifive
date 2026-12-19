import { inspectAssistantText } from '@hfi/shared';
import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { mathParts } from './chatMath.ts';
import { renderFormula } from './formula.ts';
import type { Annotation, Scene, Widget } from './scene.ts';

export class FigureContentPolicyError extends Error {
  constructor() {
    super('Figure content is restricted');
    this.name = 'FigureContentPolicyError';
  }
}

type MathBudget = { count: number; length: number; exceeded: boolean };
type HtmlNode = DefaultTreeAdapterTypes.ChildNode;
const visualContext = { language:'zh' as const, allowChinaOpinion:false };

function formulaText(tex: string, display: boolean, budget: MathBudget, spaces: boolean): string {
  if (++budget.count > 64 || (budget.length += tex.length) > 32768 || tex.length > 8192) {
    budget.exceeded = true;
    return '';
  }
  const html = renderFormula(tex, display);
  if (!html) return tex;
  function visible(node: HtmlNode): string {
    if ('value' in node) return node.value;
    if (!('tagName' in node)) return '';
    const classes = node.attrs.find(attr=>attr.name==='class')?.value.split(' ') ?? [];
    if (classes.includes('katex-mathml')) return '';
    if (classes.includes('mspace')) return spaces ? ' ' : '';
    return node.childNodes.map(visible).join('');
  }
  return parseFragment(html).childNodes.map(visible).join('');
}

function renderedText(text: string, budget: MathBudget, spaces: boolean) {
  let expanded = text;
  if (/<tex\b/i.test(text)) {
    function visible(node: HtmlNode): string {
      if ('value' in node) return node.value;
      if (!('tagName' in node)) return '';
      if (node.tagName==='tex') return formulaText(
        node.childNodes.map(child=>'value' in child ? child.value : '').join(''),
        node.attrs.some(attr=>attr.name==='display'), budget, spaces);
      const contents = node.childNodes.map(visible).join('');
      return /^(?:p|div|section|article|li|tr|br|h[1-6])$/.test(node.tagName) ? `${contents} ` : contents;
    }
    expanded = parseFragment(text).childNodes.map(visible).join('');
  }
  return mathParts(expanded).map(part=>part.display===undefined ? part.text :
    formulaText(part.text, part.display, budget, spaces)).join('');
}

export function figureTextBlocked(text: string) {
  if (inspectAssistantText(text, visualContext)) return true;
  if (!/(?:<tex\b|\\\[|\\\(|\$)/i.test(text)) return false;
  // Match KaTeX's actual output, not only its source, before it reaches React.
  for (const spaces of [true, false]) {
    const budget = { count:0, length:0, exceeded:false };
    if (inspectAssistantText(renderedText(text, budget, spaces), visualContext) || budget.exceeded) return true;
  }
  return false;
}

// Stored figures cannot carry a trusted per-turn exception. Review every frame
// with the default policy, including labels constructed only after interaction.
export function figureContentBlocked(scene: Scene | Widget, output?: {
  html?: string; svg?: string; notes?: Annotation[];
}) {
  const labels = [scene.title, scene.tab,
    ...(scene.type === 'scene' ? [scene.intro, scene.formula, scene.conclusion,
      scene.result, ...scene.controls.map(control => control[1])] : []),
  ].filter((text): text is string => !!text);
  const notes=output?.notes?.map(note=>note[2]) ?? [];
  if (scene.type==='scene' && scene.formula) {
    for (const spaces of [true, false]) {
      const budget = { count:0, length:0, exceeded:false };
      if (inspectAssistantText(formulaText(scene.formula, true, budget, spaces), visualContext) || budget.exceeded) return true;
    }
  }
  return [scene.code, output?.html, output?.svg, ...labels, labels.join(' '), ...notes, notes.join(' ')]
    .some(text => !!text && figureTextBlocked(text));
}
