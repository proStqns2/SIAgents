import type { MechanicalSceneIR } from './schema';
import type { MonteCarloResult } from './engine/monteCarlo';

function percent(value: number): string {
  return `${(value * 100).toFixed(1)} %`;
}

function number(value: number): string {
  return Number.isFinite(value) ? value.toFixed(3) : '—';
}

export function ProbabilityPanel({ scene, result, pending, error, seed, onSeedChange, onRun }: {
  scene: MechanicalSceneIR;
  result: MonteCarloResult | null;
  pending: boolean;
  error: string | null;
  seed: number;
  onSeedChange: (seed: number) => void;
  onRun: () => void;
}) {
  const maxCount = result ? Math.max(1, ...result.histogram.map((bin) => bin.count)) : 1;
  return <div className="mechanics-probability-panel">
    <div className="mechanics-mc-controls"><label htmlFor="mechanics-mc-seed">Seed PRNG<input id="mechanics-mc-seed" type="number" min={0} step={1} value={seed} onChange={(event) => { if (Number.isFinite(event.target.valueAsNumber)) onSeedChange(event.target.valueAsNumber); }} /></label><button type="button" onClick={onRun} disabled={pending}>{pending ? 'Calcul des trajectoires…' : result ? 'Relancer Monte Carlo' : `Lancer ${scene.simulationConfig.monteCarloRuns} trajectoires`}</button></div>
    <p className="mechanics-panel-copy">Le worker calcule les trajectoires hors du thread principal. Les tirages sont reproductibles avec la même seed et les incertitudes du builder.</p>
    {error ? <p className="mechanics-error" role="alert">{error}</p> : null}
    {!result && !pending ? <div className="mechanics-empty-state"><strong>Enveloppe P10–P50–P90 non calculée</strong><p>Lancez Monte Carlo pour afficher les probabilités et l’enveloppe dans le graphique de position.</p></div> : null}
    {pending ? <p role="status">Intégration de {scene.simulationConfig.monteCarloRuns} trajectoires RK4 en worker…</p> : null}
    {result ? <>
      <div className="mechanics-kpi-grid mechanics-mc-kpis">
        <div><span>{scene.presetType === 'inclined_plane' ? 'Probabilité de glissement' : 'Probabilité de mouvement'}</span><strong>{percent(result.probabilitySliding)}</strong></div>
        <div><span>Vitesse finale moyenne</span><strong>{number(result.finalSpeed.mean)} ± {number(result.finalSpeed.std)} m/s</strong></div>
        <div><span>Probabilité de dépassement</span><strong>{percent(result.probabilityThreshold)}</strong><small>seuil {number(result.threshold)}</small></div>
        <div><span>Trages / seed</span><strong>{result.runs} / {result.seed}</strong></div>
      </div>
      <section className="mechanics-histogram"><h3>Distribution de la vitesse finale</h3><svg viewBox="0 0 360 150" role="img" aria-label="Histogramme des vitesses finales">
        <line x1={28} y1={125} x2={350} y2={125} stroke="var(--border-strong)" />
        {result.histogram.map((bin, index) => {
          const height = bin.count / maxCount * 100;
          const width = 322 / result.histogram.length;
          return <rect key={index} x={28 + index * width + 1} y={125 - height} width={Math.max(1, width - 2)} height={height} fill="var(--accent)" opacity={0.75}><title>{number(bin.x0)} … {number(bin.x1)} m/s : {bin.count} trajectoire(s)</title></rect>;
        })}
        <text x={28} y={142} fill="var(--text-faint)" fontSize={9}>min {number(result.histogram[0]?.x0 ?? 0)}</text><text x={350} y={142} textAnchor="end" fill="var(--text-faint)" fontSize={9}>max {number(result.histogram.at(-1)?.x1 ?? 0)}</text>
      </svg></section>
      <p className="mechanics-sampling-note">Lois : {result.sampling}. Envelope P10/P50/P90 visible dans x(t) ou y(t).</p>
    </> : null}
  </div>;
}
