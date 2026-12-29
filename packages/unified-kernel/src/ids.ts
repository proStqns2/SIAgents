/**
 * Identifiants déterministes et compacts, valables dans le navigateur et en
 * base de données. Aucun identifiant ne doit être deviné côté IA : ils sont
 * émis par le document, jamais par un modèle.
 */

let counter = 0;

/** Préfixe par type d'entité — rend les ids lisibles dans les journaux. */
export type IdPrefix = 'ent' | 'lay' | 'blk' | 'doc' | 'asm' | 'rev';

function randomSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  }
  counter = (counter + 1) % 0xffff;
  return `${Date.now().toString(36)}${counter.toString(36)}`.slice(-12);
}

export function createId(prefix: IdPrefix = 'ent'): string {
  return `${prefix}_${randomSuffix()}`;
}

/** Valide qu'une chaîne est bien un identifiant NEXUS-CAD. */
export function isNexusId(value: string): boolean {
  return /^(ent|lay|blk|doc|asm|rev)_[a-z0-9]{8,12}$/.test(value);
}
