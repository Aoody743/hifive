import katex from 'katex';
import 'katex/contrib/mhchem';

export function renderFormula(tex: string, display = false): string | undefined {
  if (tex.length > 8192) return;
  try {
    return katex.renderToString(tex, {
      displayMode: display, output: 'htmlAndMathml', trust: false, throwOnError: true,
      strict: 'ignore', maxExpand: 500, maxSize: 20,
    });
  } catch {
    return;
  }
}
