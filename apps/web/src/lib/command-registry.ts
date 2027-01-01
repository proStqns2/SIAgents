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
 * Registre unique des commandes. Les commandes réellement connectées sont
 * proposées dans la palette ; les opérations encore non implémentées ne sont
 * jamais présentées comme des résultats réussis.
 */
export const COMMAND_REGISTRY: CommandMeta[] = [
  define('LINE', ['L'], 'Tracer une ligne', 'LINE x1,y1 x2,y2 — ou L puis deux clics', 'draw'),
  define('POLYLINE', ['PL'], 'Tracer une polyligne', 'POLYLINE x1,y1 x2,y2 …', 'draw'),
  define('CIRCLE', ['C'], 'Tracer un cercle', 'CIRCLE x,y rayon — exemple C 0,0 25', 'draw'),
  define('ARC', ['A'], 'Tracer un arc', 'ARC centre,radius angleDébut angleFin (degrés)', 'draw'),
  define('RECT', ['REC'], 'Tracer un rectangle', 'RECT x1,y1 x2,y2', 'draw'),
  define('POINT', ['PT'], 'Placer un point', 'POINT x,y', 'draw'),
  define('TEXT', ['T'], 'Ajouter du texte', 'TEXT x,y "contenu"', 'annotate'),
  define('MOVE', ['M'], 'Déplacer la sélection', 'M puis glisser — ou M dx dy', 'modify'),
  define('COPY', ['CO'], 'Copier la sélection', 'COPY dx dy — copie la sélection', 'modify'),
  define('ROTATE', ['RO'], 'Pivoter la sélection', 'ROTATE angleDegrés — autour du centre', 'modify'),
  define('SCALE', ['SC'], 'Mettre à l’échelle', 'SCALE facteur — autour du centre', 'modify'),
  define('MIRROR', ['MI'], 'Symétrie', 'MIRROR x ou MIRROR y', 'modify'),
  define('ERASE', ['E'], 'Effacer la sélection', 'E — supprime les entités sélectionnées', 'modify'),
  define('TRIM', ['TR'], 'Rogner une ligne', 'TRIM [x,y] — ligne cible puis ligne de coupe ; le point keep choisit le côté', 'modify'),
  define('EXTEND', ['EX'], 'Prolonger une ligne', 'EXTEND — ligne cible puis ligne de référence', 'modify'),
  define('OFFSET', ['O'], 'Décaler une géométrie', 'OFFSET distance — ligne, cercle ou arc sélectionné', 'modify'),
  define('FILLET', ['F'], 'Raccorder deux lignes', 'FILLET rayon — deux lignes partageant un sommet', 'modify'),
  define('CHAMFER', ['CHA'], 'Biseauter deux lignes', 'CHAMFER distance — deux lignes partageant un sommet', 'modify'),
  define('UNDO', ['U'], 'Annuler la dernière transaction', 'U ou Ctrl+Z', 'modify'),
  define('REDO', ['RED'], 'Rétablir', 'Red ou Ctrl+Y', 'modify'),
  define('LAYER', ['LA'], 'Gérer les calques', 'LA — ouvre le gestionnaire de calques', 'layers'),
  define('PROPERTIES', ['PR'], 'Inspecter les propriétés', 'PR — ouvre les propriétés', 'layers'),
  define('BLOCK', ['B'], 'Créer un bloc', 'BLOC nom — crée un bloc depuis la sélection', 'layers'),
  define('INSERT', ['I'], 'Insérer un bloc', 'INSERT nomOuId — insère une instance', 'layers'),
  define('PAN', ['P'], 'Déplacer la vue', 'P puis glisser, ou molette + glisser', 'view'),
  define('ZOOM', ['Z'], 'Zoomer', 'Z puis cadres — molette pour zoom continu', 'view'),
  define('REGEN', ['RG'], 'Régénérer le rendu', 'RG — synchronise le viewport', 'view'),
  define('SOLVE', ['SV'], 'Ouvrir les solveurs', 'SV — ouvre l’Atelier et ses analyses', 'labs'),
  define('SIMULATE', ['SIM'], 'Ouvrir la simulation', 'SIM — ouvre les analyses multi-domaines', 'labs'),
  define('EXTRUDE', ['EXT'], 'Extruder en 3D', 'EXT — ouvre l’Atelier CAD 3D', 'labs'),
  define('REVOLVE', ['REV'], 'Révolution', 'REV — ouvre l’Atelier CAD 3D', 'labs'),
  define('SWEEP', ['SW'], 'Balayer', 'SW — ouvre l’Atelier CAD 3D', 'labs'),
  define('LOFT', ['LO'], 'Construire un loft', 'LO — ouvre l’Atelier CAD 3D', 'labs'),
  define('GEN3D', ['G3'], 'Générer en 3D', 'G3 — ouvre la génération avec HITL', 'ai'),
  define('EXPORT', ['EXP'], 'Exporter le document', 'EXP — télécharge le JSON local validé', 'io'),
  define('IMPORT', ['IMP'], 'Importer un fichier', 'IMP — ouvre l’import JSON local', 'io'),
  define('AI', ['IA'], 'Agents IA neuro-symboliques', 'IA — ouvre l’Atelier avec HITL', 'ai'),
  define('HELP', ['?'], 'Afficher l’aide du CLI', '? ou HELP — liste les commandes disponibles', 'view'),
  define('FIT', ['FT'], 'Cadrer le document', 'FIT — ajuste la vue sur toutes les entités', 'view'),
  define('CLEAR', ['CLR'], 'Effacer le document', 'CLEAR — efface toutes les entités déverrouillées', 'modify'),
];

export function commandHelpText(): string {
  const commands = COMMAND_REGISTRY.filter((command) => command.available);
  return [
    'Commandes disponibles :',
    ...commands.map((command) => `${command.name}${command.aliases.length ? ` (${command.aliases.join(', ')})` : ''} — ${command.summary}`),
    'Astuce : les coordonnées utilisent le format x,y. Tapez ? ou HELP à tout moment.',
  ].join('\n');
}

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
  const available = COMMAND_REGISTRY.filter((command) => command.available);
  if (!normalized) return available.slice(0, limit);
  return available.filter(
    (command) =>
      command.name.startsWith(normalized) || command.aliases.some((alias) => alias.startsWith(normalized)),
  ).slice(0, limit);
}
