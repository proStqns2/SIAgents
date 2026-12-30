import { Badge } from '@nexus-cad/ui/badge';

interface PendingPanelProps {
  title: string;
  description: string;
  phase: string;
}

/** Information honnête pour une capacité qui n’est pas encore connectée. */
export function PendingPanel({ title, description, phase }: PendingPanelProps) {
  return (
    <section className="pending-panel" aria-label={`${title} — non connecté`}>
      <div className="pending-symbol" aria-hidden="true">◇</div>
      <Badge>Non connecté</Badge>
      <h3>{title}</h3>
      <p>{description}</p>
      <p className="pending-phase">Rattaché à {phase}.</p>
    </section>
  );
}
