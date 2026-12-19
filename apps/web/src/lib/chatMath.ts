type Part = { text: string; display?: boolean };

// Skip Markdown code before looking for TeX. Single dollars must hug the
// expression, and a closing dollar cannot start another price ($9 to $12).
const token = new RegExp([
  /^ {0,3}(?<fence>`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\k<fence>[`~]*[ \t]*$|(?![\s\S]))/,
  /^(?: {4}|\t).*|(?<ticks>`+)[^\n]*?\k<ticks>/,
  /\\\[(?<brackets>[\s\S]*?)\\\]|\\\((?<parens>[^\n]*?)\\\)|\\./,
  /\$\$(?<block>[\s\S]*?)\$\$|\$\$/,
  /\$\d[\d,.]*(?=[\p{Script=Han}，。！？、；：])/u,
  /\$(?![\s$])(?<inline>(?:\\.|[^$`\\\n])+?)(?<!\s)\$(?![\d$])/,
].map(pattern => pattern.source).join('|'), 'gmu');

export function mathParts(source: string): Part[] {
  const parts: Part[] = [];
  let start = 0;
  for (const match of source.matchAll(token)) {
    const { brackets, parens, block, inline } = match.groups!;
    const tex = (brackets ?? parens ?? block ?? inline)?.trim();
    if (!tex) continue;
    if (start < match.index) parts.push({ text: source.slice(start, match.index) });
    parts.push({ text: tex, display: brackets !== undefined || block !== undefined });
    start = match.index + match[0].length;
  }
  if (start < source.length) parts.push({ text: source.slice(start) });
  return parts;
}

// remark-math uses double dollars for both forms when singleDollarTextMath
// is disabled. A block has its delimiters on separate lines.
export function mathMarkdown(source: string) {
  return mathParts(source).map(({ text, display }) => display === undefined ? text
    : display ? `\n$$\n${text}\n$$\n` : `$$${text}$$`).join('');
}
