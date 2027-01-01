import type { DoomDomain } from '@nexus-cad/unified-kernel';

export interface DoomAgentDomainDefinition {
  id: DoomDomain;
  label: string;
  eyebrow: string;
  description: string;
  capabilities: string[];
  toolHref?: string;
  toolLabel?: string;
}

export const DOOM_AGENT_DOMAINS: readonly DoomAgentDomainDefinition[] = [
  {
    id: 'mechanical',
    label: 'Mécanique',
    eyebrow: 'AGENT MÉCANIQUE',
    description: 'Cinématique, statique, dynamique et dimensionnement avec hypothèses explicites.',
    capabilities: ['Bilan des forces', 'Équations du mouvement', 'Vérification des unités'],
    toolHref: '/studio/mechanics-lab',
    toolLabel: 'Ouvrir Mécanique Lab',
  },
  {
    id: 'electronics',
    label: 'Électronique',
    eyebrow: 'AGENT ÉLECTRONIQUE',
    description: 'Analyse de circuits, netlists, capteurs et instrumentation sans solver fictif.',
    capabilities: ['Analyse DC / AC', 'Conditions initiales', 'Diagnostic de netlist'],
    toolHref: '/studio/engineering?domain=electronics',
    toolLabel: 'Ouvrir l’atelier électronique',
  },
  {
    id: 'civil',
    label: 'Génie civil',
    eyebrow: 'AGENT STRUCTURES',
    description: 'Structures, béton, acier et géotechnique avec réserves de validation humaine.',
    capabilities: ['Hypothèses de calcul', 'Normes à vérifier', 'Checklist de dimensionnement'],
  },
  {
    id: 'computing',
    label: 'Informatique',
    eyebrow: 'AGENT LOGICIEL',
    description: 'Algorithmique, architectures, code et traitement de données exploitables.',
    capabilities: ['Conception d’algorithme', 'Code et dépendances', 'Revue de code'],
  },
  {
    id: 'multi',
    label: 'Multi-domaines',
    eyebrow: 'COORDINATEUR IA',
    description: 'Coordination des dépendances entre mécanique, électronique, structures et logiciel.',
    capabilities: ['Plan multi-agents', 'Interfaces et données', 'Validation croisée'],
    toolHref: '/studio/engineering?domain=multi',
    toolLabel: 'Ouvrir l’atelier multi-domaines',
  },
];

export function parseDoomAgentDomain(value: unknown): DoomDomain | undefined {
  return DOOM_AGENT_DOMAINS.some((domain) => domain.id === value)
    ? value as DoomDomain
    : undefined;
}
