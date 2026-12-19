import { memo } from 'react';
import { renderFormula } from '@/lib/formula';
import 'katex/dist/katex.min.css';
import './formula.css';

export const Formula = memo(function Formula({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = renderFormula(tex, display);
  // Incomplete streamed TeX and unsupported commands remain readable as text.
  return html ? <span className={display ? 'math-formula math-block' : 'math-formula'}
    dangerouslySetInnerHTML={{ __html: html }} /> : <span>{tex}</span>;
});
