import type { DoomDomain } from '@nexus-cad/unified-kernel';

interface DoomDomainMarkProps {
  domain: DoomDomain;
  size?: number;
}

function DomainGlyph({ domain }: { domain: DoomDomain }) {
  switch (domain) {
    case 'mechanical':
      return <>
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="12" cy="12" r="1.3" />
        <path d="M12 4.8v2.4m0 9.6v2.4M4.8 12h2.4m9.6 0h2.4M7 7l1.7 1.7m6.6 6.6L17 17m0-10-1.7 1.7m-6.6 6.6L7 17" />
      </>;
    case 'electronics':
      return <>
        <path d="M4 6h5v5h6V6h5M9 11v7h6v-7" />
        <circle cx="4" cy="6" r="1.2" /><circle cx="20" cy="6" r="1.2" />
        <circle cx="9" cy="18" r="1.2" /><circle cx="15" cy="18" r="1.2" />
        <rect x="9" y="9" width="6" height="4" rx="1" />
      </>;
    case 'civil':
      return <>
        <path d="M4 20h16M6 20V10h12v10M9 10V6h6v4M9 14h6M9 17h6" />
        <path d="M4 10h16" />
      </>;
    case 'computing':
      return <>
        <path d="m8 7-4 5 4 5m8-10 4 5-4 5M14 4l-4 16" />
        <path d="M5 20h14" />
      </>;
    case 'multi':
      return <>
        <circle cx="6" cy="7" r="2" /><circle cx="18" cy="7" r="2" /><circle cx="12" cy="18" r="2" />
        <path d="M8 7h8m-6.5 2 3 7m3-7-3 7" />
      </>;
  }
}

/** Marque SVG locale : pas de dépendance à une image distante ou à un logo tiers. */
export function DoomDomainMark({ domain, size = 20 }: DoomDomainMarkProps) {
  return <svg
    className="doom-domain-mark"
    data-domain-mark={domain}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.35"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <rect className="doom-domain-mark-frame" x="2" y="2" width="20" height="20" rx="5" />
    <DomainGlyph domain={domain} />
  </svg>;
}
