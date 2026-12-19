// AWS Quick occasionally places its own source list after the answer. This
// isn't general Markdown: XML examples and malformed or mixed markup stay literal.
export function splitSources(text: string, streaming = false) {
  const start = text.lastIndexOf('\n<sources>');
  const at = text.startsWith('<sources>') ? 0 : start >= 0 ? start + 1 : text.lastIndexOf('\n<') + 1;
  const block = text.slice(at).trimEnd();
  const prefix = text.slice(0, at);
  const literal = { body: text, sources: [] as { label: string; href?: string }[] };
  if (!block.startsWith('<') || block.length > 4096 || prefix.includes('\x60') || prefix.includes('~~~')) return literal;
  if (streaming && ('<sources>'.startsWith(block) || (block.startsWith('<sources>') && !block.includes('</sources>')))) {
    return { ...literal, body: prefix.trimEnd() };
  }
  if (!block.startsWith('<sources>') || !block.endsWith('</sources>')) return literal;
  const content = block.slice(9, -10).trim();
  const token = /\[([^\]\r\n]+)\]\(([^()\s<>]+)\)[\s,;]*/y;
  const sources: typeof literal.sources = [];
  let i = 0;
  while (i < content.length) {
    token.lastIndex = i;
    const item = token.exec(content);
    if (!item || !item[1].trim()) return literal;
    const label = item[1].trim();
    const target = item[2];
    if (target.startsWith('mem://')) sources.push({ label });
    else {
      let url: URL;
      try { url = new URL(target); } catch { return literal; }
      if (url.protocol !== 'https:' || url.username || url.password) return literal;
      sources.push({ label, href: url.href });
    }
    i = token.lastIndex;
  }
  return sources.length ? { body: prefix.trimEnd(), sources } : literal;
}
