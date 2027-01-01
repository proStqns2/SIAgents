export const MECH_MATERIALS = [
  { id: 'aluminium-6061-t6', label: 'Aluminium 6061-T6', densityGcm3: 2.70, color: '#b8c1cc', metalness: 0.82, roughness: 0.28 },
  { id: 'acier', label: 'Acier', densityGcm3: 7.85, color: '#7f8992', metalness: 0.88, roughness: 0.24 },
  { id: 'pla', label: 'PLA', densityGcm3: 1.24, color: '#e7e2d8', metalness: 0, roughness: 0.72 },
  { id: 'abs', label: 'ABS', densityGcm3: 1.04, color: '#d8d8d8', metalness: 0, roughness: 0.62 },
  { id: 'petg', label: 'PETG', densityGcm3: 1.27, color: '#b9d8d2', metalness: 0, roughness: 0.48 },
  { id: 'titane', label: 'Titane', densityGcm3: 4.51, color: '#9da8b5', metalness: 0.76, roughness: 0.32 },
] as const;

export type MechMaterialId = (typeof MECH_MATERIALS)[number]['id'];
export type MechMaterial = (typeof MECH_MATERIALS)[number];

export function resolveMechMaterial(value?: string): MechMaterial {
  if (!value) return MECH_MATERIALS[0];
  const normalized = value.trim().toLowerCase().replace(/[_\s]+/g, '-');
  const exact = MECH_MATERIALS.find((material) => material.id === normalized || material.label.toLowerCase().replace(/[_\s]+/g, '-') === normalized);
  if (exact) return exact;
  const aliases: Record<string, MechMaterialId> = {
    'aluminium': 'aluminium-6061-t6',
    'aluminum': 'aluminium-6061-t6',
    'aluminium-6061': 'aluminium-6061-t6',
    'steel': 'acier',
    'titanium': 'titane',
  };
  return MECH_MATERIALS.find((material) => material.id === aliases[normalized]) ?? MECH_MATERIALS[0];
}

export interface MechMassMetrics {
  volumeMm3: number;
  massByMaterial: Array<{ id: MechMaterialId; label: string; massG: number; massKg: number }>;
}

/** 1 cm³ = 1000 mm³; density is expressed in g/cm³. */
export function computeMechMass(volumeMm3: number): MechMassMetrics {
  if (!Number.isFinite(volumeMm3) || volumeMm3 < 0) throw new Error('Volume de maillage invalide.');
  return {
    volumeMm3,
    massByMaterial: MECH_MATERIALS.map((material) => {
      const massG = volumeMm3 / 1000 * material.densityGcm3;
      return { id: material.id, label: material.label, massG, massKg: massG / 1000 };
    }),
  };
}
