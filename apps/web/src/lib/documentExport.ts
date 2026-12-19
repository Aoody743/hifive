import type { Content, ContentText, TDocumentDefinitions, TFontDictionary } from 'pdfmake/interfaces';
import type { ParagraphChild, IRunOptions, FileChild } from 'docx';
import { documentName, markdownSource, type DocumentFormat, type NoteDocument } from './chatNote.ts';
import { mathMarkdown } from './chatMath.ts';
import { equationImage, equationPng, type EquationImage } from './documentMath.ts';

interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  depth?: number;
  ordered?: boolean;
  start?: number;
  checked?: boolean | null;
  url?: string;
  alt?: string;
}

export async function documentTree(note: NoteDocument): Promise<MarkdownNode> {
  const [{ unified }, { default: parse }, { default: gfm }, { default: math }] = await Promise.all([
    import('unified'), import('remark-parse'), import('remark-gfm'), import('remark-math'),
  ]);
  return unified().use(parse).use(gfm).use(math, { singleDollarTextMath: false })
    .parse(mathMarkdown(markdownSource(note))) as MarkdownNode;
}

function plainText(node: MarkdownNode): string {
  if (node.type === 'image') return node.alt ? `[${node.alt}]` : '';
  if (node.type === 'break') return '\n';
  return node.value ?? node.children?.map(plainText).join('') ?? '';
}

function safeLink(value?: string) {
  if (!value || !/^https?:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url.href;
  } catch { /* Invalid model URLs remain text. */ }
}

function base64(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  }
  return btoa(binary);
}

let fontPromise: Promise<string> | undefined;
async function pdfFont() {
  fontPromise ??= fetch(new URL(`${import.meta.env?.BASE_URL ?? '/'}fonts/NotoSansSC-Regular.otf`, location.href)).then(async response => {
    if (!response.ok) throw new Error('Could not load document font');
    return base64(new Uint8Array(await response.arrayBuffer()));
  }).catch(error => { fontPromise = undefined; throw error; });
  return fontPromise;
}

async function pdfDocument(note: NoteDocument, tree: MarkdownNode) {
  const [{ default: pdfMake }, font] = await Promise.all([import('pdfmake/build/pdfmake.js'), pdfFont()]);
  const fontName = 'NotoSansSC-Regular.otf';
  const fonts: TFontDictionary = { NotoSansSC: { normal: fontName, bold: fontName, italics: fontName, bolditalics: fontName } };
  const pageWidth = 499;
  const metrics = pdfMake.createPdf({ content: [{ text: 'M', font: 'NotoSansSC' }],
    defaultStyle: { font: 'NotoSansSC', fontSize: 11 } }, undefined, fonts, { [fontName]: font }).getStream({});
  metrics.on('data', () => {});
  metrics.end();
  const measure = (text: string, size: number) => metrics.fontSize(size).widthOfString(text);
  const escapeXml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

  function inlineParts(node: MarkdownNode, style: Partial<ContentText> = {}): { node: MarkdownNode; style: Partial<ContentText> }[] {
    const next = { ...style };
    if (node.type === 'strong') next.bold = true;
    if (node.type === 'emphasis') next.italics = true;
    if (node.type === 'delete') next.decoration = 'lineThrough';
    if (node.type === 'inlineCode') next.background = '#f0f1f3';
    if (node.type === 'link') { next.link = safeLink(node.url); if (next.link) next.color = '#2764a8'; }
    return node.children ? node.children.flatMap(child => inlineParts(child, next)) : [{ node, style: next }];
  }

  function inline(node: MarkdownNode): ContentText[] {
    return inlineParts(node).map(part => ({ ...part.style, text: plainText(part.node) }));
  }

  async function paragraph(node: MarkdownNode, maxWidth = pageWidth, fontSize = 11): Promise<Content[]> {
    maxWidth = Math.max(1, maxWidth);
    const parts = inlineParts(node, node.type === 'heading' ? { bold: true } : {});
    if (!parts.some(part => part.node.type === 'inlineMath')) return [{ text: inline(node), margin: [0, 0, 0, 6] }];
    interface Piece { text?: string; image?: EquationImage; style: Partial<ContentText>; width: number }
    const lines: Piece[][] = [[]];
    let used = 0;
    const newline = () => { lines.push([]); used = 0; };
    function append(piece: Piece) {
      if (piece.text === '\n') { newline(); return; }
      if (used && used + piece.width > maxWidth) newline();
      if (!used && piece.text && !piece.text.trim()) return;
      lines.at(-1)!.push(piece);
      used += piece.width;
    }
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
    for (const { node: child, style } of parts) {
      const image = child.type === 'inlineMath' ? await equationImage(child.value ?? '', false) : undefined;
      if (image) {
        const scale = Math.min(fontSize / 11, maxWidth / image.width);
        append({ image: { ...image, width: image.width * scale, height: image.height * scale, baseline: image.baseline * scale },
          width: image.width * scale, style });
      } else {
        for (const { segment } of segmenter.segment(plainText(child))) {
          const width = measure(segment, fontSize);
          if (width <= maxWidth) append({ text: segment, width, style });
          else for (const char of segment) append({ text: char, width: measure(char, fontSize), style });
        }
      }
    }
    // SVG text uses the same embedded font as PDFKit, remaining selectable beside vector math.
    const visibleLines = lines.filter(line => line.length);
    return visibleLines.map((line, index) => {
      const baseline = Math.max(fontSize * 12 / 11, ...line.map(piece => piece.image?.baseline ?? 0));
      const descent = Math.max(fontSize * 4 / 11, ...line.map(piece => piece.image ? piece.image.height - piece.image.baseline : 0));
      const height = baseline + descent + 3;
      let x = 0;
      const fragments = line.map(piece => {
        const start = x;
        x += piece.width;
        if (piece.image) return piece.image.svg.replace('<svg ', `<svg x="${start}" y="${baseline - piece.image.baseline}" `)
          .replace(/\bwidth="[^"]*"/, `width="${piece.image.width}"`)
          .replace(/\bheight="[^"]*"/, `height="${piece.image.height}"`);
        const color = typeof piece.style.color === 'string' && /^#[\da-f]{3,8}$/i.test(piece.style.color) ? piece.style.color : '#202124';
        return `<text x="${start}" y="${baseline}" font-family="NotoSansSC" font-size="${fontSize}" fill="${color}"` +
          `${piece.style.bold ? ' font-weight="bold"' : ''}${piece.style.italics ? ' font-style="italic"' : ''}` +
          ` xml:space="preserve">${escapeXml(piece.text ?? '')}</text>`;
      }).join('');
      const width = Math.max(1, x);
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${fragments}</svg>`,
        width, margin: [0, 0, 0, index === visibleLines.length - 1 ? 6 : 0] };
    });
  }

  async function blocks(nodes: MarkdownNode[], indent = 0): Promise<Content[]> {
    const output: Content[] = [];
    for (const node of nodes) {
      switch (node.type) {
        case 'heading': {
          const fontSize = [22, 17, 14, 12, 11, 11][(node.depth ?? 1) - 1];
          output.push(inlineParts(node).some(part => part.node.type === 'inlineMath')
            ? { stack: await paragraph(node, pageWidth - indent, fontSize), margin: [0, node.depth === 1 ? 0 : 10, 0, 10] }
            : { text: inline(node), fontSize, bold: true, margin: [0, node.depth === 1 ? 0 : 10, 0, 10], headlineLevel: node.depth });
          break;
        }
        case 'paragraph': output.push(...await paragraph(node, pageWidth - indent)); break;
        case 'math': {
          const image = await equationImage(node.value ?? '', true);
          output.push(image ? { svg: image.svg, width: Math.min(image.width, pageWidth - indent), margin: [0, 6, 0, 12] }
            : { text: node.value ?? '', italics: true, margin: [0, 6, 0, 12] });
          break;
        }
        case 'list': {
          const items = await Promise.all((node.children ?? []).map(async item => {
            const children = item.children ?? [];
            const checked = item.checked === true ? '[x] ' : item.checked === false ? '[ ] ' : '';
            const first = children[0];
            const content = checked ? [first?.type === 'paragraph'
              ? { ...first, children: [{ type: 'text', value: checked }, ...(first.children ?? [])] }
              : { type: 'paragraph', value: checked }, ...children.slice(first?.type === 'paragraph' ? 1 : 0)] : children;
            return { stack: await blocks(content, indent + 16) };
          }));
          output.push(node.ordered ? { ol: items, start: node.start ?? 1, margin: [0, 2, 0, 8] }
            : { ul: items, margin: [0, 2, 0, 8] });
          break;
        }
        case 'blockquote':
          output.push({ stack: await blocks(node.children ?? [], indent + 12), margin: [12, 4, 0, 8], color: '#53565a' });
          break;
        case 'code':
          output.push({ text: node.value ?? '', fontSize: 9, preserveLeadingSpaces: true, background: '#f3f4f6', margin: [0, 4, 0, 10] });
          break;
        case 'table': {
          const rows = node.children ?? [];
          const body = await Promise.all(rows.map(async (row, index) => Promise.all((row.children ?? []).map(async cell => ({
            stack: await paragraph(cell, (pageWidth - indent) / (row.children?.length || 1) - 12, 10),
            bold: index === 0, fillColor: index === 0 ? '#f0f2f4' : undefined,
          })))));
          if (body.length && body[0].length) output.push({ table: { headerRows: 1, widths: body[0].map(() => '*'), body },
            layout: 'lightHorizontalLines', margin: [0, 4, 0, 12], fontSize: 10 });
          break;
        }
        case 'thematicBreak': output.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: pageWidth - indent, y2: 0,
          lineWidth: .5, lineColor: '#d8dadd' }], margin: [0, 8, 0, 12] }); break;
        default:
          if (node.children) output.push(...await blocks(node.children, indent));
          else if (node.value) output.push({ text: node.value, margin: [0, 0, 0, 8] });
      }
    }
    return output;
  }

  const definition: TDocumentDefinitions = {
    info: { title: note.title, creator: 'HiFive' }, pageSize: 'A4', pageMargins: [48, 48, 48, 48],
    defaultStyle: { font: 'NotoSansSC', fontSize: 11, lineHeight: 1.35, color: '#202124' },
    content: await blocks(tree.children ?? []),
    footer: page => ({ text: String(page), alignment: 'center', fontSize: 9, color: '#777777', margin: [0, 12, 0, 0] }),
  };
  return new Promise<Blob>((resolve, reject) => {
    try {
      // The synchronous stream API propagates layout/font errors to this promise.
      const stream = pdfMake.createPdf(definition, undefined, fonts, { [fontName]: font }).getStream({});
      const chunks: ArrayBuffer[] = [];
      stream.on('data', chunk => chunks.push(new Uint8Array(chunk).buffer));
      stream.on('error', reject);
      stream.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })));
      stream.end();
    } catch (error) { reject(error); }
  });
}

async function wordDocument(note: NoteDocument, tree: MarkdownNode) {
  const word = await import('docx');
  async function inline(node: MarkdownNode, style: IRunOptions = {}): Promise<ParagraphChild[]> {
    const next = { ...style };
    if (node.type === 'strong') next.bold = true;
    if (node.type === 'emphasis') next.italics = true;
    if (node.type === 'delete') next.strike = true;
    if (node.type === 'inlineCode') next.shading = { fill: 'F0F1F3' };
    if (node.type === 'inlineMath' || node.type === 'math') {
      const image = await equationImage(node.value ?? '', node.type === 'math');
      if (image) {
        const factor = Math.min(4 / 3, 620 / image.width);
        return [new word.ImageRun({ type: 'svg', data: new TextEncoder().encode(image.svg),
          fallback: { type: 'png', data: await equationPng(image) },
          transformation: { width: image.width * factor, height: image.height * factor },
          altText: { title: 'Equation', description: node.value ?? '', name: 'Equation' } })];
      }
    }
    if (node.type === 'break') return [new word.TextRun({ break: 1 })];
    const children = node.children ? (await Promise.all(node.children.map(child => inline(child, next)))).flat()
      : [new word.TextRun({ ...next, text: plainText(node) })];
    const link = node.type === 'link' && safeLink(node.url);
    return link ? [new word.ExternalHyperlink({ link, children })] : children;
  }

  async function blocks(nodes: MarkdownNode[], level = 0): Promise<FileChild[]> {
    const output: FileChild[] = [];
    for (const node of nodes) {
      switch (node.type) {
        case 'heading': output.push(new word.Paragraph({ children: await inline(node),
          heading: [word.HeadingLevel.HEADING_1, word.HeadingLevel.HEADING_2, word.HeadingLevel.HEADING_3,
            word.HeadingLevel.HEADING_4, word.HeadingLevel.HEADING_5, word.HeadingLevel.HEADING_6][(node.depth ?? 1) - 1] })); break;
        case 'paragraph': output.push(new word.Paragraph({ children: await inline(node) })); break;
        case 'math': output.push(new word.Paragraph({ children: await inline(node), alignment: word.AlignmentType.CENTER })); break;
        case 'code': output.push(new word.Paragraph({ children: (node.value ?? '').split('\n').map((line, index) =>
          new word.TextRun({ text: line, break: index ? 1 : undefined, font: 'Consolas', size: 19 })),
        shading: { fill: 'F3F4F6' }, spacing: { before: 100, after: 180 } })); break;
        case 'list':
          for (const [index, item] of (node.children ?? []).entries()) {
            const childNodes = item.children ?? [];
            for (const [part, child] of childNodes.entries()) {
              if (child.type === 'paragraph') output.push(new word.Paragraph({
                children: [...(node.ordered && part === 0 ? [new word.TextRun(`${(node.start ?? 1) + index}. `)] : []),
                  ...(item.checked !== undefined && item.checked !== null && part === 0 ? [new word.TextRun(item.checked ? '[x] ' : '[ ] ')] : []),
                  ...await inline(child)],
                bullet: !node.ordered && part === 0 ? { level: Math.min(level, 8) } : undefined,
                indent: node.ordered || part > 0 ? { left: (level + 1) * 360 } : undefined,
              }));
              else output.push(...await blocks([child], level + 1));
            }
          }
          break;
        case 'blockquote':
          for (const child of node.children ?? []) output.push(new word.Paragraph({ children: await inline(child, { color: '53565A', italics: true }),
            indent: { left: 240 }, border: { left: { style: word.BorderStyle.SINGLE, color: 'D8DADD', size: 12, space: 8 } } }));
          break;
        case 'table': {
          const rows = await Promise.all((node.children ?? []).map(async (row, index) => new word.TableRow({
            tableHeader: index === 0, children: await Promise.all((row.children ?? []).map(async cell => new word.TableCell({
              children: [new word.Paragraph({ children: await inline(cell, { bold: index === 0 }) })],
              shading: index === 0 ? { fill: 'F0F2F4' } : undefined,
            }))),
          })));
          if (rows.length) output.push(new word.Table({ width: { size: 100, type: word.WidthType.PERCENTAGE }, rows }));
          break;
        }
        case 'thematicBreak': output.push(new word.Paragraph({ border: { bottom: { color: 'D8DADD', style: word.BorderStyle.SINGLE, size: 4 } } })); break;
        default:
          if (node.children) output.push(...await blocks(node.children, level));
          else if (node.value) output.push(new word.Paragraph({ children: [new word.TextRun(node.value)] }));
      }
    }
    return output;
  }
  const document = new word.Document({ title: note.title, creator: 'HiFive',
    styles: { default: { document: { run: { font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei', hAnsi: 'Calibri' }, size: 22, color: '202124' },
      paragraph: { spacing: { after: 140, line: 300 } } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 960, right: 960, bottom: 960, left: 960 } } },
      children: await blocks(tree.children ?? []) }],
  });
  return word.Packer.toBlob(document);
}

const documents = new Map<string, Promise<Blob>>();

export function documentBlob(note: NoteDocument, format: DocumentFormat): Promise<Blob> {
  const key = JSON.stringify([format, note.title, note.body]);
  const cached = documents.get(key);
  if (cached) return cached;
  const pending = (async () => {
    if (format === 'md') return new Blob([markdownSource(note)], { type: 'text/markdown;charset=utf-8' });
    const tree = await documentTree(note);
    return format === 'pdf' ? pdfDocument(note, tree) : wordDocument(note, tree);
  })();
  documents.set(key, pending);
  while (documents.size > 8) documents.delete(documents.keys().next().value!);
  void pending.catch(() => { if (documents.get(key) === pending) documents.delete(key); });
  return pending;
}

export async function downloadDocument(note: NoteDocument, format: DocumentFormat) {
  const blob = await documentBlob(note, format);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = documentName(note.title, format);
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
