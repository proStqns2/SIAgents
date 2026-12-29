export const designTokens = {
  color: {
    canvas: '#1B2028',
    panel: '#171E27',
    text: '#D9E3EE',
    muted: '#8796A8',
    accent: '#4EA1FF',
    danger: '#FF7A59',
  },
  spacing: { rail: '56px', drawerMin: '240px', drawerMax: '280px' },
  motion: { fast: '120ms', atomic: '0ms' },
} as const;

export const cssVar = (group: 'color' | 'spacing' | 'motion', name: string): string =>
  `var(--nexus-${group}-${name})`;
