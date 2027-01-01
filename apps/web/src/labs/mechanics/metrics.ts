import type { MechanicalSceneIR, MechanicsMetricValue } from './schema';
import type { MechanicsSample } from './engine/types';
import { analyzeStatics, oscillatorParameters } from './engine/models/index';

export function summaryMetrics(scene: MechanicalSceneIR, sample: MechanicsSample): Record<string, MechanicsMetricValue> {
  const statics = analyzeStatics(scene);
  const oscillator = scene.presetType === 'spring_mass_damper' ? oscillatorParameters(scene) : null;
  return {
    timeS: sample.t,
    coordinate: sample.primary.label,
    position: sample.primary.value,
    velocity: sample.primary.velocity,
    acceleration: sample.primary.acceleration,
    kineticEnergyJ: sample.kineticEnergy,
    potentialEnergyJ: sample.potentialEnergy,
    mechanicalEnergyJ: sample.mechanicalEnergy,
    dissipatedWorkJ: sample.dissipatedWork,
    sliding: sample.sliding,
    staticEquilibrium: statics.equilibrium,
    oscillatorRegime: oscillator?.regime ?? 'non applicable',
  };
}
