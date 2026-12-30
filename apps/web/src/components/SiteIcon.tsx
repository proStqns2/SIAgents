export const SITE_ICON_NAMES = [
  'mechanical', 'workflow', 'diagnostics', 'assembly', 'cad-2d', 'settings',
  'copilot', 'missions', 'electronics', 'profile', 'cad-3d', 'agents', 'simulation',
] as const;

export type SiteIconName = typeof SITE_ICON_NAMES[number] | 'robot-logo';

/** Local, transparent icons supplied with the Doom Solutions visual direction. */
export function SiteIcon({ name, size = 18, className = '' }: { name: SiteIconName; size?: number; className?: string }) {
  const src = name === 'robot-logo' ? '/robotics/robot-logo.png' : `/icons/${name}.png`;
  return <img src={src} width={size} height={size} className={`site-icon ${className}`.trim()} alt="" aria-hidden="true" draggable={false} />;
}
