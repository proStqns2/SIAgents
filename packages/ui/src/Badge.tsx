import type { ReactNode } from 'react';

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warning' | 'success' | 'error' }) {
  return <span className={`nexus-badge nexus-badge-${tone}`}>{children}</span>;
}
