import type { CommandMeta, CommandName } from '@nexus-cad/unified-kernel';

const define = (
  name: CommandName,
  aliases: string[],
  summary: string,
  usage: string,
  category: CommandMeta['category'],
  available = true,
): CommandMeta => ({ name, aliases, summary, usage, category, available });

/**
 * Registre unique des commandes. `available: false` impose le badge Bientôt
 * dans la console et retourne un statut rejected plutôt que de simuler un
 * résultat.
 */
export const COMMAND_REGISTRY: CommandMeta[] = [
  define('LINE', ['L'], 'Tracer une ligne', 'LINE x1,y1 x2,y2 — ou L puis deux clics', 'draw'),
  define('POLYLINE', ['PL'], 'Tracer une polyligne', 'POLYLINE x1,y1 x2,y2 …', 'draw'),
  define('CIRCLE', ['C'], 'Tracer un cercle', 'CIRCLE centre,radius — exemple C 0,0 25', 'draw'),
  define('ARC', ['A'], 'Tracer un arc', 'ARC centre,radius angleDébut angleFin (degrés)', 'draw'),
  define('RECT', ['REC'], 'Tracer un rectangle', 'RECT x1,y1 x2,y2', 'draw'),
  define('POINT', ['PT'], 'Placer un point', 'POINT x,y', 'draw'),
  define('TEXT', ['T'], 'Ajouter du texte', 'TEXT x,y "contenu"', 'annotate'),
  define('MOVE', ['M'], 'Déplacer la sélection', 'M puis glisser — ou M dx dy', 'modify'),
  define('COPY', ['CO'], 'Copier la sélection', 'Copie paramétrique', 'modify', false),
  define('ROTATE', ['RO'], 'Pivoter la sélection', 'Rotation autour d’un point de base', 'modify', false),
  define('SCALE', ['SC'], 'Mettre à l’échelle', 'Mise à l’échelle paramétrique', 'modify', false),
  define('MIRROR', ['MI'], 'Symétrie', 'Symétrie par rapport à un axe', 'modify', false),
  define('ERASE', ['E'], 'Effacer la sélection', 'E — supprime les entités sélectionnées', 'modify'),
  define('TRIM', ['TR'], 'Rogner', 'Trim entre deux frontières', 'modify', false),
  define('EXTEND', ['EX'], 'Prolonger', 'Extend jusqu’à une frontière', 'modify', false),
  define('OFFSET', ['O'], 'Décaler', 'Offset parallèle', 'modify', false),
  define('FILLET', ['F'], 'Raccorder', 'Raccord avec rayon', 'modify', false),
  define('CHAMFER', ['CHA'], 'Biseauter', 'Biseau à deux distances', 'modify', false),
  define('UNDO', ['U'], 'Annuler la dernière transaction', 'U ou Ctrl+Z', 'modify'),
  define('REDO', ['RED'], 'Rétablir', 'Red ou Ctrl+Y', 'modify'),
  define('LAYER', ['LA'], 'Gérer les calques', 'LA — ouvre le gestionnaire de calques', 'layers'),
  define('PROPERTIES', ['PR'], 'Inspecter les propriétés', 'PR — ouvre les propriétés', 'layers'),
  define('BLOCK', ['B'], 'Créer un bloc', 'Bibliothèque de blocs', 'layers', false),
  define('INSERT', ['I'], 'Insérer un bloc', 'Insertion d’une référence', 'layers', false),
  define('PAN', ['P'], 'Déplacer la vue', 'P puis glisser, ou molette + glisser', 'view'),
  define('ZOOM', ['Z'], 'Zoomer', 'Z puis cadres — molette pour zoom continu', 'view'),
  define('REGEN', ['RG'], 'Régénérer le rendu', 'RG — synchronise le viewport', 'view'),
  define('SOLVE', ['SV'], 'Exécuter un solveur', 'SVD, RK4 ou SPICE via worker', 'labs', false),
  define('SIMULATE', ['SIM'], 'Lancer une simulation', 'Simulation domain-specific', 'labs', false),
  define('EXTRUDE', ['EXT'], 'Extruder une esquisse', 'Extrusion paramétrique 3D', 'labs', false),
  define('REVOLVE', ['REV'], 'Révolution', 'Révolution paramétrique 3D', 'labs', false),
  define('SWEEP', ['SW'], 'Balayer', 'Balayage paramétrique 3D', 'labs', false),
  define('LOFT', ['LO'], 'Construire un loft', 'Loft paramétrique 3D', 'labs', false),
  define('GEN3D', ['G3'], 'Générer en 3D', 'Mode paramétrique ou mesh IA', 'ai', false),
  define('EXPORT', ['EXP'], 'Exporter le document', 'DXF, SVG, STL, GLTF ou OBJ', 'io', false),
  define('IMPORT', ['IMP'], 'Importer un fichier', 'Import industriel', 'io', false),
  define('AI', ['IA'], 'Agents IA neuro-symboliques', 'IR Zod + orchestrateur d’agents', 'ai', false),
];

export const COMMAND_BY_NAME = new Map<CommandName, CommandMeta>(
  COMMAND_REGISTRY.map((command) => [command.name, command]),
);

const ALIASES = new Map<string, CommandName>();
for (const command of COMMAND_REGISTRY) {
  for (const alias of command.aliases) ALIASES.set(alias.toUpperCase(), command.name);
}

export interface ResolvedCommand {
  command: CommandMeta;
  args: string[];
}

export function resolveCommand(input: string): ResolvedCommand | null {
  const tokens = input.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  const token = tokens[0]?.toUpperCase();
  if (!token) return null;
  const name = (COMMAND_BY_NAME.has(token as CommandName) ? token : ALIASES.get(token)) as
    | CommandName
    | undefined;
  if (!name) return null;
  const command = COMMAND_BY_NAME.get(name);
  if (!command) return null;
  return { command, args: tokens.slice(1).map((value) => value.replace(/^["']|["']$/g, '')) };
}

export function commandSuggestions(query: string, limit = 8): CommandMeta[] {
  const normalized = query.trim().toUpperCase();
  if (!normalized) return COMMAND_REGISTRY.filter((command) => command.available).slice(0, limit);
  return COMMAND_REGISTRY.filter(
    (command) =>
      command.name.startsWith(normalized) || command.aliases.some((alias) => alias.startsWith(normalized)),
  ).slice(0, limit);
}
