import { Badge } from '@nexus-cad/ui/badge';

interface PendingPanelProps {
  title: string;
  description: string;
  phase: string;
}

/** Panneau d’attente volontairement explicite — aucune donnée factice. */
export function PendingPanel({ title, description, phase }: PendingPanelProps) {
  return (
    <section className="pending-panel" aria-label={`${title} — Bientôt`}>
      <div className="pending-symbol" aria-hidden="true">◇</div>
      <Badge tone="warning">Bientôt</Badge>
      <h3>{title}</h3>
      <p>{description}</p>
      <p className="pending-phase">Rattaché à {phase}.</p>
    </section>
  );
}
