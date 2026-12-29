export type DisplayPrecision = 2 | 3 | 4 | 6;

/** Formatage unique, sans exposer les chiffres résiduels IEEE 754. */
export function formatSI(value: number, precision: DisplayPrecision = 3): string {
  if (!Number.isFinite(value)) {
    throw new RangeError('formatSI attend une valeur numérique finie');
  }
  const formatted = new Intl.NumberFormat('fr-FR', {
    useGrouping: false,
    minimumFractionDigits: 0,
    maximumFractionDigits: precision,
  }).format(value);
  return formatted === '-0' ? '0' : formatted;
}
