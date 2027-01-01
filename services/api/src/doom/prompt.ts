import type { DoomAskRequest, DoomDomain } from '@nexus-cad/unified-kernel';
import type { ChatMessage } from '../ai/prompt.js';

const DOMAIN_INSTRUCTIONS: Record<DoomDomain, string> = {
  mechanical: 'Mécanique : cinématique, statique, dynamique, matériaux et dimensionnement. Distingue les hypothèses des résultats vérifiés.',
  electronics: 'Électronique : circuits, MNA, analyse DC/AC/transitoire, capteurs et instrumentation. Ne prétends jamais avoir exécuté un solver sans résultat fourni.',
  civil: 'Génie civil : structure, béton, acier, géotechnique et dimensionnement. Signale les normes et hypothèses à faire valider par un ingénieur.',
  computing: 'Informatique : algorithmique, architectures, code, données et outillage. Fournis du code exploitable et ses dépendances lorsque c’est demandé.',
  multi: 'Ingénierie multi-domaines : coordinateur qui identifie les dépendances entre mécanique, électronique, civil et informatique.',
};

export const DOOM_SYSTEM_PROMPT = `Tu es un agent d’ingénierie Doom Solutions. Réponds en français, avec rigueur et en unités SI lorsque c’est pertinent.
Ne fabrique jamais un résultat numérique, une source, une exécution de solver ou une connexion à un modèle. Si une donnée manque, demande-la explicitement et donne la méthode à suivre.
Pour une création ou une modification, fournis un livrable concret (plan, équations, schéma textuel, code ou checklist) et ses hypothèses. Ne prétends pas avoir appliqué une modification à un fichier.
Ne produis ni HTML ni JavaScript arbitraire dans ta réponse. Signale les risques de sécurité et les validations humaines nécessaires.`;

export function buildDoomMessages(request: DoomAskRequest): ChatMessage[] {
  const history = request.history.length > 0
    ? `\nHistorique de la conversation (contexte, pas une preuve numérique) :\n${request.history.map((message) => `${message.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${message.content}`).join('\n')}`
    : '';
  const context = [
    `Domaine : ${request.domain}. ${DOMAIN_INSTRUCTIONS[request.domain]}`,
    `Question de l’utilisateur : ${request.question}`,
    history,
  ].filter(Boolean).join('\n\n');
  return [
    { role: 'system', content: `${DOOM_SYSTEM_PROMPT}\n${DOMAIN_INSTRUCTIONS[request.domain]}` },
    { role: 'user', content: context },
  ];
}
