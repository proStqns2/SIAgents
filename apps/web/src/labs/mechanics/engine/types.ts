import type { MechanicalSceneIR } from '../schema';

export type Vec2 = [number, number];

export interface BodyKinematics {
  position: Vec2;
  velocity: Vec2;
  acceleration: Vec2;
}

export interface PrimaryCoordinate {
  label: string;
  unit: string;
  value: number;
  velocity: number;
  acceleration: number;
}

export interface MechanicsSample {
  t: number;
  state: number[];
  bodies: Record<string, BodyKinematics>;
  primary: PrimaryCoordinate;
  kineticEnergy: number;
  potentialEnergy: number;
  mechanicalEnergy: number;
  dissipatedWork: number;
  sliding: boolean;
}

export interface SimulationResult {
  scene: MechanicalSceneIR;
  samples: MechanicsSample[];
  durationS: number;
  dt: number;
  warnings: string[];
}

export interface SimulationOptions {
  /** Échantillonnage des sorties, sans changer le pas d’intégration. */
  recordEvery?: number;
}

export interface ForceVector {
  id: string;
  label: string;
  from: Vec2;
  vector: Vec2;
  color: 'weight' | 'normal' | 'friction' | 'tension' | 'velocity' | 'acceleration' | 'external';
}
