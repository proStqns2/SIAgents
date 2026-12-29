/**
 * Hiérarchie ISO du workbench. Les numéros sont des identifiants de calque,
 * pas des données de démonstration.
 */
export interface LayerSeed {
  readonly code: string;
  readonly name: string;
  readonly color: string;
  readonly lineWeight: number;
}

export const LAYER_SEEDS: readonly LayerSeed[] = [
  { code: '01', name: 'REFERENCE', color: '#8B93A1', lineWeight: 0.13 },
  { code: '10', name: 'LINKS', color: '#E8EDF4', lineWeight: 0.35 },
  { code: '20', name: 'ELEC', color: '#F2C14E', lineWeight: 0.18 },
  { code: '30', name: 'AERO', color: '#4EA1FF', lineWeight: 0.25 },
  { code: '35', name: 'CAD_3D', color: '#FF7A59', lineWeight: 0.18 },
  { code: '42', name: 'DIMENSIONS', color: '#C792EA', lineWeight: 0.13 },
] as const;

export const DEFAULT_UNITS = 'mm' as const;
export const SUPPORTED_UNITS = ['mm', 'cm', 'm', 'inch'] as const;
