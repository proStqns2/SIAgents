import {
  MechanicalSceneSchema,
  MechanicsPatchSchema,
  type MechanicalSceneIR,
  type MechanicsPatch,
} from './schemas/mechanics.js';

const EDITABLE_PATH = /^(?:environment\.(?:gravity|airDrag|planetPreset)|bodies\[\d+\]\.(?:label|massKg|shape|size|initialPos|initialVel|uncertainty(?:\.(?:massRelPct|posAbs|velAbs))?)|surfaces\[\d+\]\.(?:angleDeg|length|muStatic|muDynamic|muUncertaintyAbs)|constraints\[\d+\]\.(?:k|restLength|dampingC|radius|inertiaJ|length|anchor)|externalForces\[\d+\]\.(?:magnitude|angleDeg|frequencyHz)|simulationConfig\.(?:dt|durationS|monteCarloRuns))$/;

function assertSafePath(path: string): void {
  if (!EDITABLE_PATH.test(path)) {
    throw new Error(`Chemin de patch non autorisé : ${path}`);
  }
  if (path.includes('__proto__') || path.includes('prototype') || path.includes('constructor')) {
    throw new Error('Chemin de patch dangereux refusé.');
  }
}

function pathTokens(path: string): Array<string | number> {
  assertSafePath(path);
  return path.replace(/\[(\d+)\]/g, '.$1').split('.').map((token) => {
    if (/^\d+$/.test(token)) return Number(token);
    if (!token) throw new Error(`Chemin de patch invalide : ${path}`);
    return token;
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Applique un patch limité aux paramètres physiques éditables, puis revalide
 * toute la scène. Aucun chemin arbitraire n'atteint l'IR ou le DOM.
 */
export function applyMechanicsPatch(
  input: MechanicalSceneIR,
  patch: MechanicsPatch,
): MechanicalSceneIR {
  const parsedPatch = MechanicsPatchSchema.parse(patch);
  const parsedScene = MechanicalSceneSchema.parse(input);
  const next = JSON.parse(JSON.stringify(parsedScene)) as Record<string, unknown>;

  for (const [path, value] of Object.entries(parsedPatch)) {
    const tokens = pathTokens(path);
    let cursor: Record<string, unknown> | unknown[] = next;
    for (let index = 0; index < tokens.length - 1; index += 1) {
      const token = tokens[index];
      if (token === undefined) throw new Error(`Chemin incomplet : ${path}`);
      if (typeof token === 'number') {
        if (!Array.isArray(cursor) || cursor[token] === undefined) {
          throw new Error(`Cible de patch introuvable : ${path}`);
        }
        cursor = cursor[token] as Record<string, unknown> | unknown[];
      } else {
        if (!isRecord(cursor) || !(token in cursor)) {
          throw new Error(`Cible de patch introuvable : ${path}`);
        }
        cursor = cursor[token] as Record<string, unknown> | unknown[];
      }
    }
    const leaf = tokens[tokens.length - 1];
    if (leaf === undefined) throw new Error(`Chemin incomplet : ${path}`);
    if (typeof leaf === 'number') {
      if (!Array.isArray(cursor) || cursor[leaf] === undefined) {
        throw new Error(`Cible de patch introuvable : ${path}`);
      }
      cursor[leaf] = value;
    } else {
      if (!isRecord(cursor)) throw new Error(`Cible de patch invalide : ${path}`);
      cursor[leaf] = value;
    }
  }

  return MechanicalSceneSchema.parse(next);
}
