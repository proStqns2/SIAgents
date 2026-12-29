import { useState } from 'react';
import { z } from 'zod';
import type { EngineeringBlueprint } from '@nexus-cad/unified-kernel';
import { analyzeMechanism, analyzeMechanismWithSvd } from '@nexus-cad/domain-kinematics';
import { solveElectronics, solveTransientElectronics, solveTheveninNorton } from '@nexus-cad/domain-electronics';
import { MechanicalDrawing } from './mechanical-render';

const InitialConditionsSchema = z.object({
  capacitorVoltages: z.record(z.string(), z.number().finite()).optional(),
  inductorCurrents: z.record(z.string(), z.number().finite()).optional(),
}).strict();

interface Props {
  blueprint: EngineeringBlueprint;
  onError: (message: string) => void;
}

export function EngineeringAnalysis({ blueprint, onError }: Props) {
  const [output, setOutput] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [frequency, setFrequency] = useState('');
  const [probeId, setProbeId] = useState('');
  const [duration, setDuration] = useState('');
  const [timeStep, setTimeStep] = useState('');
  const [initialJson, setInitialJson] = useState('');

  function run(calculation: () => unknown): void {
    try {
      const result = calculation();
      setOutput(result);
      setError(null);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Analyse impossible.';
      setError(message);
      setOutput(null);
      onError(message);
    }
  }

  if (!blueprint.mechanical && !blueprint.electronics) return null;
  const mechanical = blueprint.mechanical;
  const electronics = blueprint.electronics;
  return <section className="analysis-panel">
    <div className="panel-heading"><div><p className="eyebrow">Calcul déterministe</p><h2>Analyse du modèle actif</h2></div><span className="status-badge">Non vérifié</span></div>
    {mechanical && <>
      <MechanicalDrawing blueprint={mechanical} />
      <div className="toolbar">
        <button type="button" className="button button-secondary" onClick={() => run(() => {
          const result = analyzeMechanism(mechanical);
          return { dofAnalysis: result.dofAnalysis, twists: result.twists, method: result.method, verification: result.verification };
        })}>Calculer QR</button>
        <button type="button" className="button button-secondary" onClick={() => run(() => {
          const result = analyzeMechanismWithSvd(mechanical);
          return { dofAnalysis: result.dofAnalysis, twists: result.twists, method: result.method, verification: result.verification };
        })}>Calculer SVD / Grübler</button>
      </div>
    </>}
    {electronics && <div className="electronics-analysis">
      <p className="muted">Netlist active : {electronics.components.length} composant(s), analyse {electronics.analysisType}.</p>
      {electronics.analysisType === 'dc' && <div className="toolbar"><button type="button" className="button button-secondary" onClick={() => run(() => solveElectronics(electronics))}>Calculer DC</button></div>}
      {electronics.analysisType === 'ac' && <>
        <label htmlFor="ac-frequency">Fréquence AC (Hz)</label>
        <input id="ac-frequency" type="number" min="0" step="any" value={frequency} onChange={(event) => setFrequency(event.target.value)} />
        <button type="button" className="button button-secondary" onClick={() => run(() => {
          if (!frequency.trim()) throw new Error('Renseignez une fréquence AC strictement positive.');
          return solveElectronics(electronics, { frequencyHz: Number(frequency) });
        })}>Calculer AC</button>
      </>}
      {electronics.analysisType === 'transient' && <div className="transient-options">
        <label htmlFor="transient-duration">Durée (s)</label>
        <input id="transient-duration" type="number" min="0" step="any" value={duration} onChange={(event) => setDuration(event.target.value)} />
        <label htmlFor="transient-step">Pas (s)</label>
        <input id="transient-step" type="number" min="0" step="any" value={timeStep} onChange={(event) => setTimeStep(event.target.value)} />
        <label htmlFor="transient-initial">Conditions initiales JSON</label>
        <textarea id="transient-initial" rows={4} value={initialJson} onChange={(event) => setInitialJson(event.target.value)} placeholder='{"capacitorVoltages":{"C1":0},"inductorCurrents":{"L1":0}}' />
        <button type="button" className="button button-secondary" onClick={() => run(() => {
          if (!duration.trim() || !timeStep.trim() || !initialJson.trim()) throw new Error('Durée, pas et conditions initiales sont obligatoires.');
          const initial = InitialConditionsSchema.safeParse(JSON.parse(initialJson) as unknown);
          if (!initial.success) throw new Error(`Conditions initiales invalides : ${initial.error.issues[0]?.message ?? 'schéma invalide'}`);
          return solveTransientElectronics(electronics, {
            durationSeconds: Number(duration), timeStepSeconds: Number(timeStep), initialConditions: initial.data,
          });
        })}>Calculer transitoire</button>
      </div>}
      {electronics.probes.length > 0 && <div className="thevenin-options">
        <label htmlFor="thevenin-probe">Sonde Thévenin/Norton</label>
        <select id="thevenin-probe" value={probeId} onChange={(event) => setProbeId(event.target.value)}><option value="">Choisir une sonde</option>{electronics.probes.map((probe) => <option key={probe.id} value={probe.id}>{probe.id}</option>)}</select>
        <button type="button" className="button button-secondary" onClick={() => run(() => {
          if (!probeId) throw new Error('Choisissez une sonde pour Thévenin/Norton.');
          return solveTheveninNorton(electronics, probeId);
        })}>Calculer Thévenin/Norton</button>
      </div>}
    </div>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    {output !== null && <pre className="json-view analysis-output">{JSON.stringify(output, null, 2)}</pre>}
  </section>;
}
