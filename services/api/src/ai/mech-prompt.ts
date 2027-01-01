import type { MechRequest } from '@nexus-cad/unified-kernel';
import type { ChatMessage } from './prompt.js';

export const MECH_SYSTEM_PROMPT = `Tu es MechAgent, un moteur de CAO mécanique paramétrique OpenSCAD pour SIAgents.
Produis exclusivement un objet JSON strict, sans Markdown ni texte autour du JSON.
Le JSON doit contenir exactement les champs scadCode, title, summaryFr, parameters, materialDefault facultatif, warnings, providerUsed et modelUsed. Les deux derniers champs sont complétés par le serveur ; tu peux les laisser vides.
scadCode est du vrai OpenSCAD paramétrique manifold, en millimètres, avec des paramètres top-level en tête. Chaque paramètre Customizer doit avoir une annotation // [min:step:max] pour les nombres, ou une liste pour les select. Les couleurs sont des valeurs #RRGGBB ou des tableaux RGB et chaque sous-ensemble doit avoir sa propre couleur avec color(). N'utilise pas eval, new Function, vm, d'import réseau ou de code JavaScript arbitraire.
Privilégie des primitives OpenSCAD natives et, si nécessaire, include <BOSL2/std.scad> ou use <MCAD/...>. Le modèle doit être une géométrie 3D fermée, sans maillage vide. Ne prétends pas avoir compilé ou mesuré le STL : le navigateur compilera réellement le code.
parameters est un tableau d'objets avec name, label, type (number, boolean, color ou select), value, et pour number min/max/step/unit/group facultatifs. Pour select ajoute options:[{value,label}]. Les valeurs doivent correspondre aux assignments top-level du SCAD.
summaryFr explique brièvement la géométrie et les hypothèses en français. warnings liste les limites réelles, sans inventer de résultat numérique.`;

export interface MechRepairContext {
  previousJson: string;
  error: string;
}

export function buildMechMessages(request: MechRequest, repair?: MechRepairContext): ChatMessage[] {
  const context: string[] = [];
  if (request.history?.length) {
    context.push(`Historique de discussion (contexte, pas une sortie à copier) :\n${request.history.map((message) => `${message.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${message.content}`).join('\n')}`);
  }
  context.push(`Demande de l’utilisateur :\n${request.prompt}`);
  if (request.currentScadCode) context.push(`Code OpenSCAD courant à modifier, avec ses valeurs actuelles :\n${request.currentScadCode}`);
  if (request.parameterValues && Object.keys(request.parameterValues).length) {
    context.push(`Valeurs actuelles des sliders (à conserver sauf demande explicite) :\n${JSON.stringify(request.parameterValues)}`);
  }
  if (request.repairError) context.push(`Erreur OpenSCAD exacte à corriger :\n${request.repairError}`);
  if (request.repairPreviousCode) context.push(`Dernière proposition OpenSCAD à réparer :\n${request.repairPreviousCode}`);
  if (repair) {
    context.push(`Proposition JSON précédente :\n${repair.previousJson}`);
    context.push(`Erreur JSON/Zod exacte à corriger :\n${repair.error}`);
  }
  const text = context.join('\n\n');
  if (request.imageBase64 && request.imageMimeType) {
    return [
      { role: 'system', content: MECH_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text },
          { type: 'image_url', image_url: { url: `data:${request.imageMimeType};base64,${request.imageBase64}` } },
        ],
      },
    ];
  }
  return [
    { role: 'system', content: MECH_SYSTEM_PROMPT },
    { role: 'user', content: text },
  ];
}
