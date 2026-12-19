import type { ReactNode } from 'react';
import './hand-status.css';

export function HandStatus({ children, drawing = false }: { children: ReactNode; drawing?: boolean }) {
  return <span className="hand-status" role="status" data-drawing={drawing}>
    <img src="/hifive.svg" alt="" width="24" height="24" draggable={false} />
    {children}
  </span>;
}
