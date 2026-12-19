export interface EquationImage {
  svg: string;
  width: number;
  height: number;
  baseline: number;
}

async function mathEngine() {
  const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }] = await Promise.all([
    import('mathjax-full/js/mathjax.js'),
    import('mathjax-full/js/input/tex.js'),
    import('mathjax-full/js/output/svg.js'),
    import('mathjax-full/js/adaptors/liteAdaptor.js'),
    import('mathjax-full/js/handlers/html.js'),
    import('mathjax-full/js/input/tex/ams/AmsConfiguration.js'),
    import('mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js'),
    import('mathjax-full/js/input/tex/noundefined/NoUndefinedConfiguration.js'),
  ]);
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const input = new TeX({ packages: ['base', 'ams', 'newcommand', 'noundefined'], maxBuffer: 8192, maxMacros: 1000 });
  const output = new SVG({ fontCache: 'none' });
  const document = mathjax.document('', { InputJax: input, OutputJax: output });
  return { adaptor, document };
}

let engine: ReturnType<typeof mathEngine> | undefined;

export async function equationImage(tex: string, display: boolean): Promise<EquationImage | undefined> {
  if (!tex.trim() || tex.length > 8192) return;
  const pending = engine ??= mathEngine();
  try {
    const { adaptor, document } = await pending;
    const node = document.convert(tex, { display, em: 16, ex: 8, containerWidth: 640 });
    const markup = adaptor.outerHTML(node);
    const start = markup.indexOf('<svg');
    const end = markup.lastIndexOf('</svg>');
    if (start < 0 || end < 0 || markup.includes('data-mjx-error')) return;
    let svg = markup.slice(start, end + 6);
    const box = /viewBox="([^"]+)"/.exec(svg)?.[1].split(/\s+/).map(Number);
    if (!box || box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) return;
    const scale = display ? 14 : 12;
    const width = Math.max(1, box[2] / 1000 * scale);
    const height = Math.max(1, box[3] / 1000 * scale);
    // MathJax draws glyph outlines locally; no fonts, URLs, or model HTML enter the SVG.
    svg = svg.replace(/\bwidth="[^"]*"/, `width="${width}"`)
      .replace(/\bheight="[^"]*"/, `height="${height}"`)
      .replace(/currentColor/g, '#202124');
    return { svg, width, height, baseline: Math.max(0, -box[1] / 1000 * scale) };
  } catch {
    if (engine === pending) engine = undefined;
    return;
  }
}

export async function equationPng(image: EquationImage): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([image.svg], { type: 'image/svg+xml' }));
  try {
    const element = new Image();
    element.src = url;
    await element.decode();
    const factor = Math.min(3, 4096 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(image.width * factor));
    canvas.height = Math.max(1, Math.ceil(image.height * factor));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable');
    context.drawImage(element, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result
      ? resolve(result) : reject(new Error('Could not render equation')), 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
