import { MechanicalSceneSchema, type MechanicalPresetType, type MechanicalSceneIR } from './schema';

export const MECHANICS_PRESETS: ReadonlyArray<{
  type: MechanicalPresetType;
  label: string;
  description: string;
}> = [
  { type: 'inclined_plane', label: 'Plan incliné avec frottements', description: 'Solide S, poids, réaction normale et transition statique ↔ glissement.' },
  { type: 'spring_mass_damper', label: 'Oscillateur masse-ressort amorti', description: 'Extension verticale, amortissement visqueux et régime pseudo-périodique.' },
  { type: 'pendulum', label: 'Pendule simple / amorti', description: 'Pendule pesant avec pivot, tension et amortissement visqueux.' },
  { type: 'atwood_pulley', label: 'Machine d’Atwood (2 masses + poulie)', description: 'Deux masses, fil inextensible et poulie avec inertie optionnelle.' },
  { type: 'projectile', label: 'Tir balistique', description: 'Mouvement 2D avec gravité et traînée quadratique.' },
  { type: 'custom', label: 'Montage personnalisé', description: 'Point matériel editable avec forces appliquées et hypothèses explicites.' },
];

const frame = { origin: [0, 0] as [number, number], angleRad: 0, axisLabel: ['x', 'y'] as ['x', 'y'] };
const simulationConfig = { dt: 0.005, durationS: 5, solver: 'rk4' as const, monteCarloRuns: 200 };

function scene(input: Omit<MechanicalSceneIR, 'schemaVersion' | 'frame' | 'surfaces' | 'constraints' | 'externalForces'> & Partial<Pick<MechanicalSceneIR, 'surfaces' | 'constraints' | 'externalForces'>>): MechanicalSceneIR {
  return MechanicalSceneSchema.parse({
    schemaVersion: 'nexus.mechanics-scene/v1',
    frame,
    surfaces: [],
    constraints: [],
    externalForces: [],
    ...input,
  });
}

function inclinedPlane(): MechanicalSceneIR {
  return scene({
    presetType: 'inclined_plane',
    environment: { gravity: 9.81, airDrag: 0, planetPreset: 'earth' },
    bodies: [{
      id: 'S', label: 'S', massKg: 2, shape: 'box', size: [0.4, 0.4, 0.4],
      initialPos: [0, 1], initialVel: [0, 0],
      uncertainty: { massRelPct: 5, posAbs: 0.01, velAbs: 0.01 },
    }],
    surfaces: [{ id: 'plan', kind: 'inclined_plane', angleDeg: 30, length: 4, muStatic: 0.35, muDynamic: 0.25, muUncertaintyAbs: 0.02 }],
    simulationConfig,
  });
}

function springMassDamper(): MechanicalSceneIR {
  return scene({
    presetType: 'spring_mass_damper',
    environment: { gravity: 9.81, airDrag: 0, planetPreset: 'earth' },
    bodies: [{
      id: 'S', label: 'S', massKg: 1, shape: 'box', size: [0.35, 0.35, 0.35],
      initialPos: [0.1, 0], initialVel: [0, 0],
      uncertainty: { massRelPct: 4, posAbs: 0.005, velAbs: 0.01 },
    }],
    constraints: [{ id: 'ressort', type: 'spring', bodyId: 'S', k: 80, restLength: 1, dampingC: 1.2 }],
    simulationConfig: { ...simulationConfig, durationS: 6 },
  });
}

function pendulum(): MechanicalSceneIR {
  return scene({
    presetType: 'pendulum',
    environment: { gravity: 9.81, airDrag: 0, planetPreset: 'earth' },
    bodies: [{
      id: 'S', label: 'S', massKg: 1, shape: 'sphere', size: 0.12,
      initialPos: [0.5, 0.6339745962], initialVel: [0, 0],
      uncertainty: { massRelPct: 3, posAbs: 0.005, velAbs: 0.01 },
    }],
    constraints: [{ id: 'pivot', type: 'pivot', bodyId: 'S', anchor: [0, 1.5], length: 1, dampingC: 0.08 }],
    simulationConfig: { ...simulationConfig, durationS: 6 },
  });
}

function atwoodPulley(): MechanicalSceneIR {
  return scene({
    presetType: 'atwood_pulley',
    environment: { gravity: 9.81, airDrag: 0, planetPreset: 'earth' },
    bodies: [
      { id: 'S1', label: 'S₁', massKg: 2, shape: 'box', size: [0.3, 0.3, 0.3], initialPos: [-0.25, 1], initialVel: [0, 0], uncertainty: { massRelPct: 4, posAbs: 0.005, velAbs: 0.01 } },
      { id: 'S2', label: 'S₂', massKg: 1, shape: 'box', size: [0.3, 0.3, 0.3], initialPos: [0.25, 1], initialVel: [0, 0], uncertainty: { massRelPct: 4, posAbs: 0.005, velAbs: 0.01 } },
    ],
    constraints: [{ id: 'poulie', type: 'pulley', bodyIds: ['S1', 'S2'], radius: 0.25, inertiaJ: 0.02 }],
    simulationConfig: { ...simulationConfig, durationS: 4 },
  });
}

function projectile(): MechanicalSceneIR {
  return scene({
    presetType: 'projectile',
    environment: { gravity: 9.81, airDrag: 0.015, planetPreset: 'earth' },
    bodies: [{
      id: 'S', label: 'S', massKg: 0.2, shape: 'sphere', size: 0.12,
      initialPos: [0, 1], initialVel: [10, 10],
      uncertainty: { massRelPct: 5, posAbs: 0.02, velAbs: 0.1 },
    }],
    simulationConfig: { ...simulationConfig, durationS: 3 },
  });
}

function custom(): MechanicalSceneIR {
  return scene({
    presetType: 'custom',
    environment: { gravity: 9.81, airDrag: 0.005, planetPreset: 'earth' },
    bodies: [{
      id: 'S', label: 'S', massKg: 1, shape: 'box', size: [0.35, 0.35, 0.35],
      initialPos: [0, 1], initialVel: [0, 0],
      uncertainty: { massRelPct: 5, posAbs: 0.01, velAbs: 0.05 },
    }],
    externalForces: [{ id: 'F', label: 'F', magnitude: 2, angleDeg: 45, bodyId: 'S', schedule: 'constant' }],
    simulationConfig: { ...simulationConfig, durationS: 4 },
  });
}

export function createMechanicsPreset(type: MechanicalPresetType): MechanicalSceneIR {
  switch (type) {
    case 'inclined_plane': return inclinedPlane();
    case 'spring_mass_damper': return springMassDamper();
    case 'pendulum': return pendulum();
    case 'atwood_pulley': return atwoodPulley();
    case 'projectile': return projectile();
    case 'custom': return custom();
  }
}

export function createCustomScene(): MechanicalSceneIR {
  return custom();
}
