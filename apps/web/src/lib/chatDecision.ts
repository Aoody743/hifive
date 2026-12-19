// Only recognize a standalone, final decision in an assistant reply. The wire
// response and saved transcript stay unchanged. Never parse general HTML.
export function displayReply(text: string, streaming = false) {
  const start = text.indexOf('<');
  if (start < 0) return text;
  const prefix = text.slice(0, start);
  // Inline examples, fenced code, indented code and mixed markup stay literal.
  if ((prefix && !prefix.endsWith('\n')) || prefix.includes('\x60') || prefix.includes('~~~')) return text;
  const block = text.slice(start).trimEnd();
  const lead = prefix.trimEnd();
  if (streaming && ('<decision'.startsWith(block) || /^<decision[ \t]/.test(block))
      && !block.includes('</decision>')) return lead;

  const opening = /^<decision[ \t]+question=(?:"([^"<>\r\n]+)"|'([^'<>\r\n]+)')[ \t]*>\s*/.exec(block);
  if (!opening || !block.endsWith('</decision>')) return text;
  const question = (opening[1] ?? opening[2]).trim();
  if (!question) return text;

  const options: string[] = [];
  const option = /<option>([^<>]+)<\/option>\s*/y;
  let at = opening[0].length;
  while (block.startsWith('<option>', at)) {
    option.lastIndex = at;
    const match = option.exec(block);
    if (!match || !match[1].trim()) return text;
    options.push(match[1].trim());
    at = option.lastIndex;
  }
  if (!options.length || block.slice(at) !== '</decision>') return text;
  return { lead, question, options };
}
