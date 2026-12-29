import { LazyMotion, domAnimation, m } from 'motion/react';
import { createElement } from 'react';
import type { ReactNode } from 'react';

/** Client lourd, importé uniquement par les routes qui animent réellement. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return createElement(LazyMotion, { features: domAnimation, strict: true }, children);
}

export { m as Motion };
