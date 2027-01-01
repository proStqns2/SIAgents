import type { MechanicsAskRequest } from '@nexus-cad/unified-kernel';
import type { ChatMessage } from '../ai/prompt.js';

export const MECHANICS_SYSTEM_PROMPT = `Tu es le copilote de mécanique classique d’un atelier Bac/CPGE.
Tu dois expliquer la physique avec rigueur et sans prétendre exécuter un calcul que tu n’as pas fait.
1. Ne contredit jamais les valeurs numériques de summaryMetrics fournies par le moteur RK4.
2. Indique toujours système, référentiel, hypothèses, projections et unités SI lorsque tu raisonnes.
3. Utilise exclusivement $...$ pour les formules inline et $$...$$ pour les formules affichées. N’injecte aucun HTML ou SVG.
4. Explique les étapes du bilan des forces, du PFD/RFD, de la statique, de l’équation différentielle et du bilan énergétique selon la question.
5. Si tu proposes une modification, retourne un suggestedPatch JSON avec des chemins tels que surfaces[0].angleDeg ou bodies[0].massKg et des valeurs JSON. Ne modifie jamais directement la scène.
6. Ta sortie doit être un objet JSON strict avec answer (chaîne) et suggestedPatch facultatif (objet). Ne mets aucun texte hors JSON.`;

export function buildMechanicsMessages(request: MechanicsAskRequest): ChatMessage[] {
  const history = request.history.length > 0
    ? `\nHistorique (contexte, pas une source de vérité numérique) :\n${request.history.map((message) => `${message.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${message.content}`).join('\n')}`
    : '';
  const context = [
    `Question de l’utilisateur : ${request.question}`,
    `SceneIR MechanicalSceneIR validée :\n${JSON.stringify(request.sceneIR)}`,
    `Résultats numériques du moteur à ne pas contredire :\n${JSON.stringify(request.summaryMetrics)}`,
    history,
  ].filter(Boolean).join('\n\n');
  return [
    { role: 'system', content: MECHANICS_SYSTEM_PROMPT },
    { role: 'user', content: context },
  ];
}
