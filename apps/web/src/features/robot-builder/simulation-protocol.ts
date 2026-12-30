import type { PhysicsSnapshot, RobotProject } from './robot-types';

export type SimulationCommand =
  | { type: 'init'; project: RobotProject }
  | { type: 'run' }
  | { type: 'pause' }
  | { type: 'step'; steps?: number; project?: RobotProject }
  | { type: 'reset'; project?: RobotProject }
  | { type: 'dispose' };

export type SimulationMessage =
  | { type: 'ready' }
  | { type: 'snapshot'; snapshot: PhysicsSnapshot }
  | { type: 'error'; message: string };
