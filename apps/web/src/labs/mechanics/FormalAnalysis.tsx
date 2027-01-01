import { useMemo } from 'react';
import type { MechanicalSceneIR } from './schema';
import type { MechanicsReport } from './engine/symbolicReport';
import type { MechanicsSample, SimulationResult } from './engine/types';
import { analyzeStatics, oscillatorParameters } from './engine/models/index';
import { Latex } from './Latex';

function number(value: number, digits = 3): string {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

export function FormalAnalysis({ scene, sample, report, simulation, onExportReport, onExportLatex }: {
  scene: MechanicalSceneIR;
  sample: MechanicsSample;
  report: MechanicsReport;
  simulation: SimulationResult;
  onExportReport: () => void;
  onExportLatex: () => void;
}) {
  const statics = useMemo(() => analyzeStatics(scene), [scene]);
  const oscillator = useMemo(() => scene.presetType === 'spring_mass_damper' ? oscillatorParameters(scene) : null, [scene]);
  const regime = oscillator?.regime === 'pseudo-periodic' ? 'Pseudo-périodique' : oscillator?.regime === 'critical' ? 'Critique' : oscillator?.regime === 'aperiodic' ? 'Apériodique' : oscillator?.regime === 'undamped' ? 'Non amorti' : 'RK4 · modèle non linéaire';
  return <div className="mechanics-formal-analysis">
    <div className="mechanics-kpi-grid">
      <div><span>État statique</span><strong className={statics.equilibrium ? 'is-success' : 'is-warning'}>{statics.equilibrium ? 'Équilibre' : 'Glissement / mouvement'}</strong></div>
      <div><span>Régime</span><strong>{regime}</strong></div>
      <div><span>{sample.primary.label}(t)</span><strong>{number(sample.primary.value)} {sample.primary.unit}</strong></div>
      <div><span>Énergie mécanique</span><strong>{number(sample.mechanicalEnergy)} J</strong></div>
    </div>
    <div className="mechanics-analysis-actions"><button type="button" onClick={onExportReport}>Exporter Markdown</button><button type="button" onClick={onExportLatex}>Exporter LaTeX</button><span>Calcul local · mise à jour à chaque paramètre</span></div>
    {simulation.warnings.length > 0 ? <div className="mechanics-warning-list" role="note"><strong>Hypothèses et limites du modèle</strong>{simulation.warnings.map((warning) => <p key={warning}>{warning}</p>)}</div> : null}
    <div className="mechanics-report-sections">{report.sections.map((section) => <article key={section.id} data-report-section={section.id}>
      <h3>{section.title}</h3><Latex latex={section.latex} display /><p>{section.plainText}</p>
    </article>)}</div>
  </div>;
}
