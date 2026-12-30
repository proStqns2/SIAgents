import type { EngineeringRequest } from '@nexus-cad/unified-kernel';

export const ENGINEERING_SYSTEM_PROMPT = `Tu es un moteur d’ingénierie neuro-symbolique (CAO 3D paramétrique @jscad/modeling, cinématique ISO 3952 et électronique MNA).
À partir du texte du chat, produis un blueprint géométrique 3D paramétrique exploitable par JSCAD ; ne prétends pas avoir généré un maillage ou une image.
Ta seule sortie autorisée est un objet JSON strict conforme au schéma EngineeringBlueprint.
1. Aucun texte hors JSON, aucun bloc Markdown, aucun SVG/HTML brut.
2. Ne calcule jamais m, h, Vth, Rth ou la masse : fournis uniquement la topologie, les cotes en mm/SI, les liaisons et la netlist.
3. Pour cad3d, génère du JavaScript pur compatible @jscad/modeling avec function main(params), une liste parameters typée (name, label, default, min, max, unit) et un matériau PBR réaliste. Les primitives et transformations sont injectées comme globaux (cuboid, cube, union, subtract, translate, etc.) : n’ajoute aucun import ou require. cube prend un scalaire ; cuboid prend un tableau de trois dimensions. N’utilise que des primitives et transformations déterministes.
4. Pour mechanical, définis les classes d’équivalence (isGround: true pour le bâti), le repère (O,x,y,z) et chaque liaison ISO 3952 avec point et axis. Ne fournis aucun résultat de solver.
5. Pour electronics, utilise impérativement le nœud "0" pour la masse (GND), et fournis les dipôles avec nodeA, nodeB, value et unit.
6. Documente toute dimension manquante mais nécessaire dans assumptions.
7. N’invente aucun résultat numérique de simulation et n’ajoute aucun champ non prévu par le contrat.`;

export interface ChatMessage {
  role: 'system' | 'user';
  content: string | Array<{
    type: 'text';
    text: string;
  } | {
    type: 'image_url';
    image_url: { url: string };
  }>;
}

export function buildEngineeringMessages(
  request: EngineeringRequest,
  repair?: { previousJson: string; error: string },
): ChatMessage[] {
  const context: string[] = [];
  if (request.history && request.history.length > 0) {
    const history = request.history.map((message) =>
      `${message.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${message.content}`,
    ).join('\n');
    context.push(`Historique de la discussion 3D (contexte uniquement, pas une sortie à copier) :\n${history}`);
  }
  context.push(`Domaine demandé : ${request.domain}`, request.prompt);
  if (request.previousJson) context.push(`Blueprint de référence pour la modification demandée :\n${request.previousJson}`);
  if (request.repairError) context.push(`Erreur de validation à corriger :\n${request.repairError}`);
  if (repair) {
    context.push(`Tentative précédente à corriger :\n${repair.previousJson}`);
    context.push(`Erreur Zod ou JSON exacte à corriger :\n${repair.error}`);
  }
  const text = context.join('\n\n');
  if (request.imageBase64 && request.imageMimeType) {
    return [
      { role: 'system', content: ENGINEERING_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text },
          {
            type: 'image_url',
            image_url: { url: `data:${request.imageMimeType};base64,${request.imageBase64}` },
          },
        ],
      },
    ];
  }
  return [
    { role: 'system', content: ENGINEERING_SYSTEM_PROMPT },
    { role: 'user', content: text },
  ];
}
