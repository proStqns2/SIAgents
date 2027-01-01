import { useState } from 'react';
import {
  applyMechanicsPatch,
  MechanicalSceneSchema,
  type MechanicalConstraint,
  type MechanicalSceneIR,
  type MechanicsPatch,
  type MechanicalPresetType,
} from './schema';
import { MECHANICS_PRESETS, createMechanicsPreset } from './presets';
import { NumberField, SelectField } from './Controls';
import type { MechanicsVectorVisibility } from './Scene2D';

const VECTOR_LABELS: Array<{ key: keyof MechanicsVectorVisibility; label: string }> = [
  { key: 'P', label: 'Poids  P' },
  { key: 'RN', label: 'Réaction  Rₙ' },
  { key: 'f', label: 'Frottement  f' },
  { key: 'T', label: 'Tension  T' },
  { key: 'v', label: 'Vitesse  v' },
  { key: 'a', label: 'Accélération  a' },
  { key: 'axes', label: 'Axes  Ox, Oy' },
  { key: 'external', label: 'Forces externes' },
];

function cloneScene(scene: MechanicalSceneIR): MechanicalSceneIR {
  return JSON.parse(JSON.stringify(scene)) as MechanicalSceneIR;
}

export function BuilderPanel({ scene, onSceneChange, onError, visibility, onVisibilityChange }: {
  scene: MechanicalSceneIR;
  onSceneChange: (scene: MechanicalSceneIR) => void;
  onError: (message: string) => void;
  visibility: MechanicsVectorVisibility;
  onVisibilityChange: (visibility: MechanicsVectorVisibility) => void;
}) {
  const [tab, setTab] = useState<'parameters' | 'uncertainties'>('parameters');
  const [constraintType, setConstraintType] = useState<'spring' | 'string' | 'pulley' | 'pivot'>('spring');

  const patch = (value: MechanicsPatch) => {
    try {
      onSceneChange(applyMechanicsPatch(scene, value));
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Modification refusée par le schéma.');
    }
  };
  const update = (mutate: (next: MechanicalSceneIR) => void) => {
    try {
      const next = cloneScene(scene);
      mutate(next);
      onSceneChange(MechanicalSceneSchema.parse(next));
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Modification refusée par le schéma.');
    }
  };
  const addBody = () => update((next) => {
    const index = next.bodies.length + 1;
    next.bodies.push({
      id: `S${index}`, label: `S${index}`, massKg: 1, shape: 'box', size: [0.3, 0.3, 0.3],
      initialPos: [0, 1], initialVel: [0, 0],
    });
  });
  const removeBody = (index: number) => update((next) => {
    if (next.bodies.length <= 1) throw new Error('La scène doit conserver au moins un solide.');
    const removed = next.bodies[index];
    if (!removed) return;
    next.bodies.splice(index, 1);
    next.constraints = next.constraints.filter((constraint) => {
      const references = 'bodyId' in constraint ? [constraint.bodyId] : 'bodyIds' in constraint ? constraint.bodyIds ?? [] : [];
      return !references.includes(removed.id);
    });
    next.externalForces = next.externalForces.filter((force) => force.bodyId !== removed.id);
  });
  const addSurface = () => update((next) => {
    next.surfaces.push({ id: `plan-${next.surfaces.length + 1}`, kind: 'inclined_plane', angleDeg: 30, length: 4, muStatic: 0.35, muDynamic: 0.25, muUncertaintyAbs: 0 });
  });
  const addConstraint = () => {
    const first = scene.bodies[0];
    const second = scene.bodies[1];
    if (!first) return;
    let constraint: MechanicalConstraint;
    if (constraintType === 'spring') constraint = { id: `ressort-${scene.constraints.length + 1}`, type: 'spring', bodyId: first.id, k: 50, restLength: 1, dampingC: 0.5 };
    else if (constraintType === 'pivot') constraint = { id: `pivot-${scene.constraints.length + 1}`, type: 'pivot', bodyId: first.id, anchor: [0, 1.5], length: 1, dampingC: 0 };
    else if (!second) { onError('Une poulie ou un fil inextensible exige deux solides.'); return; }
    else if (constraintType === 'pulley') constraint = { id: `poulie-${scene.constraints.length + 1}`, type: 'pulley', bodyIds: [first.id, second.id], radius: 0.25, inertiaJ: 0 };
    else constraint = { id: `fil-${scene.constraints.length + 1}`, type: 'string', bodyIds: [first.id, second.id] };
    update((next) => { next.constraints.push(constraint); });
  };
  const addForce = () => {
    const first = scene.bodies[0];
    if (!first) return;
    update((next) => {
      next.externalForces.push({ id: `F${next.externalForces.length + 1}`, label: `F${next.externalForces.length + 1}`, magnitude: 1, angleDeg: 0, bodyId: first.id, schedule: 'constant' });
    });
  };

  return <aside className="mechanics-builder" aria-label="Construction du montage">
    <div className="mechanics-panel-tabs" role="tablist" aria-label="Builder et incertitudes">
      <button role="tab" aria-selected={tab === 'parameters'} onClick={() => setTab('parameters')}>Paramètres</button>
      <button role="tab" aria-selected={tab === 'uncertainties'} onClick={() => setTab('uncertainties')}>Incertitudes ±σ</button>
    </div>
    <div className="mechanics-builder-scroll">
      {tab === 'parameters' ? <>
        <SelectField label="Preset de montage" value={scene.presetType} options={MECHANICS_PRESETS.map((preset) => ({ value: preset.type, label: preset.label }))} onChange={(value) => onSceneChange(createMechanicsPreset(value as MechanicalPresetType))} />
        <section className="mechanics-builder-section"><div className="mechanics-section-title"><h3>Solides</h3><button type="button" onClick={addBody}>+ Ajouter</button></div>
          {scene.bodies.map((body, index) => <div className="mechanics-object-card" key={body.id}>
            <div className="mechanics-object-heading"><strong>{body.label} · {body.id}</strong><button type="button" aria-label={`Supprimer ${body.label}`} onClick={() => removeBody(index)}>×</button></div>
            <NumberField label="Masse" value={body.massKg} min={0.001} max={1000} step={0.1} unit="kg" onChange={(value) => patch({ [`bodies[${index}].massKg`]: value })} />
            <SelectField label="Forme" value={body.shape} options={[{ value: 'box', label: 'Bloc' }, { value: 'sphere', label: 'Sphère' }]} onChange={(value) => patch({ [`bodies[${index}].shape`]: value })} />
            <div className="mechanics-pair-fields"><NumberField label="x₀" value={body.initialPos[0]} step={0.05} unit="m" onChange={(value) => patch({ [`bodies[${index}].initialPos`]: [value, body.initialPos[1]] })} /><NumberField label="y₀" value={body.initialPos[1]} step={0.05} unit="m" onChange={(value) => patch({ [`bodies[${index}].initialPos`]: [body.initialPos[0], value] })} /></div>
            <div className="mechanics-pair-fields"><NumberField label="vx₀" value={body.initialVel[0]} step={0.1} unit="m/s" onChange={(value) => patch({ [`bodies[${index}].initialVel`]: [value, body.initialVel[1]] })} /><NumberField label="vy₀" value={body.initialVel[1]} step={0.1} unit="m/s" onChange={(value) => patch({ [`bodies[${index}].initialVel`]: [body.initialVel[0], value] })} /></div>
          </div>)}
        </section>

        <section className="mechanics-builder-section"><h3>Environnement</h3>
          <NumberField label="Gravité g" value={scene.environment.gravity} min={0} max={30} step={0.01} unit="m/s²" onChange={(value) => patch({ 'environment.gravity': value })} />
          <div className="mechanics-planet-shortcuts"><button type="button" onClick={() => patch({ 'environment.gravity': 9.81, 'environment.planetPreset': 'earth' })}>Terre · 9,81</button><button type="button" onClick={() => patch({ 'environment.gravity': 3.72, 'environment.planetPreset': 'mars' })}>Mars · 3,72</button><button type="button" onClick={() => patch({ 'environment.gravity': 1.62, 'environment.planetPreset': 'moon' })}>Lune · 1,62</button></div>
          <SelectField label="Planète" value={scene.environment.planetPreset} options={[{ value: 'earth', label: 'Terre' }, { value: 'mars', label: 'Mars' }, { value: 'moon', label: 'Lune' }, { value: 'custom', label: 'Personnalisée' }]} onChange={(value) => patch({ 'environment.planetPreset': value })} />
          <NumberField label="Traînée quadratique γ" value={scene.environment.airDrag} min={0} max={10} step={0.001} unit="kg/m" onChange={(value) => patch({ 'environment.airDrag': value })} />
        </section>

        <section className="mechanics-builder-section"><div className="mechanics-section-title"><h3>Surfaces & frottements</h3><button type="button" onClick={addSurface}>+ Plan</button></div>
          {scene.surfaces.map((surface, index) => <div className="mechanics-object-card" key={surface.id ?? index}>
            <NumberField label="Angle α" value={surface.angleDeg} min={-80} max={80} step={1} unit="°" onChange={(value) => patch({ [`surfaces[${index}].angleDeg`]: value })} />
            <NumberField label="Longueur" value={surface.length} min={0.1} max={100} step={0.1} unit="m" onChange={(value) => patch({ [`surfaces[${index}].length`]: value })} />
            <div className="mechanics-pair-fields"><NumberField label="μ statique" value={surface.muStatic} min={0} max={5} step={0.01} onChange={(value) => patch({ [`surfaces[${index}].muStatic`]: value })} /><NumberField label="μ dynamique" value={surface.muDynamic} min={0} max={5} step={0.01} onChange={(value) => patch({ [`surfaces[${index}].muDynamic`]: value })} /></div>
          </div>)}
        </section>

        <section className="mechanics-builder-section"><div className="mechanics-section-title"><h3>Contraintes</h3><span>{scene.constraints.length}</span></div>
          <div className="mechanics-inline-add"><SelectField label="Type" value={constraintType} options={[{ value: 'spring', label: 'Ressort' }, { value: 'string', label: 'Fil inextensible' }, { value: 'pulley', label: 'Poulie' }, { value: 'pivot', label: 'Pivot' }]} onChange={(value) => setConstraintType(value as typeof constraintType)} /><button type="button" onClick={addConstraint}>Ajouter</button></div>
          {scene.constraints.map((constraint, index) => <div className="mechanics-object-card" key={constraint.id}>
            <div className="mechanics-object-heading"><strong>{constraint.type}</strong><span>{constraint.id}</span></div>
            {constraint.type === 'spring' ? <><NumberField label="Raideur k" value={constraint.k} min={0.001} step={1} unit="N/m" onChange={(value) => patch({ [`constraints[${index}].k`]: value })} /><NumberField label="Longueur au repos" value={constraint.restLength} min={0} step={0.05} unit="m" onChange={(value) => patch({ [`constraints[${index}].restLength`]: value })} /><NumberField label="Amortissement c" value={constraint.dampingC} min={0} step={0.05} unit="N·s/m" onChange={(value) => patch({ [`constraints[${index}].dampingC`]: value })} /></> : null}
            {constraint.type === 'pivot' ? <><NumberField label="Longueur L" value={constraint.length} min={0.01} step={0.05} unit="m" onChange={(value) => patch({ [`constraints[${index}].length`]: value })} /><NumberField label="Amortissement c" value={constraint.dampingC} min={0} step={0.01} unit="N·m·s" onChange={(value) => patch({ [`constraints[${index}].dampingC`]: value })} /></> : null}
            {constraint.type === 'pulley' ? <><NumberField label="Rayon r" value={constraint.radius} min={0.01} step={0.01} unit="m" onChange={(value) => patch({ [`constraints[${index}].radius`]: value })} /><NumberField label="Inertie J" value={constraint.inertiaJ} min={0} step={0.001} unit="kg·m²" onChange={(value) => patch({ [`constraints[${index}].inertiaJ`]: value })} /></> : null}
          </div>)}
        </section>

        <section className="mechanics-builder-section"><div className="mechanics-section-title"><h3>Forces externes</h3><button type="button" onClick={addForce}>+ Force</button></div>
          {scene.externalForces.map((force, index) => <div className="mechanics-object-card" key={force.id}>
            <NumberField label={force.label} value={force.magnitude} min={0} step={0.1} unit="N" onChange={(value) => patch({ [`externalForces[${index}].magnitude`]: value })} />
            <NumberField label="Angle" value={force.angleDeg} step={1} unit="°" onChange={(value) => patch({ [`externalForces[${index}].angleDeg`]: value })} />
            <SelectField label="Temporisation" value={force.schedule} options={[{ value: 'constant', label: 'Constante' }, { value: 'sinusoidal', label: 'Sinusoïdale' }, { value: 'impulse', label: 'Impulsion 50 ms' }]} onChange={(value) => update((next) => { const item = next.externalForces[index]; if (item) item.schedule = value as typeof item.schedule; })} />
            {force.schedule === 'sinusoidal' ? <NumberField label="Fréquence" value={force.frequencyHz ?? 1} min={0.001} step={0.1} unit="Hz" onChange={(value) => patch({ [`externalForces[${index}].frequencyHz`]: value })} /> : null}
          </div>)}
        </section>

        <section className="mechanics-builder-section"><h3>Intégration</h3><NumberField label="Pas dt" value={scene.simulationConfig.dt} min={0.0005} max={0.05} step={0.0005} unit="s" onChange={(value) => patch({ 'simulationConfig.dt': value })} /><NumberField label="Durée" value={scene.simulationConfig.durationS} min={0.1} max={60} step={0.5} unit="s" onChange={(value) => patch({ 'simulationConfig.durationS': value })} /><NumberField label="Trages Monte Carlo" value={scene.simulationConfig.monteCarloRuns} min={1} max={2000} step={10} unit="N" onChange={(value) => patch({ 'simulationConfig.monteCarloRuns': Math.round(value) })} /></section>
      </> : <section className="mechanics-uncertainty-panel">
        <p>Les incertitudes alimentent les tirages du worker. La masse et μ suivent une loi normale ; les positions et vitesses initiales suivent une loi uniforme bornée.</p>
        {scene.bodies.map((body, bodyIndex) => <div className="mechanics-object-card" key={body.id}><div className="mechanics-object-heading"><strong>{body.label}</strong>{!body.uncertainty ? <button type="button" onClick={() => update((next) => { const item = next.bodies[bodyIndex]; if (item) item.uncertainty = { massRelPct: 5, posAbs: 0.01, velAbs: 0.01 }; })}>Activer ±σ</button> : null}</div>
          {body.uncertainty ? <><NumberField label="Masse relative" value={body.uncertainty.massRelPct} min={0} max={100} step={1} unit="%" onChange={(value) => patch({ [`bodies[${bodyIndex}].uncertainty.massRelPct`]: value })} /><NumberField label="Position ±σ" value={body.uncertainty.posAbs} min={0} step={0.001} unit="m" onChange={(value) => patch({ [`bodies[${bodyIndex}].uncertainty.posAbs`]: value })} /><NumberField label="Vitesse ±σ" value={body.uncertainty.velAbs} min={0} step={0.001} unit="m/s" onChange={(value) => patch({ [`bodies[${bodyIndex}].uncertainty.velAbs`]: value })} /></> : <small>Aucune incertitude déclarée pour ce solide.</small>}
        </div>)}
        {scene.surfaces.map((surface, index) => <div className="mechanics-object-card" key={surface.id ?? index}><NumberField label={`μ surface ${index + 1} ±σ`} value={surface.muUncertaintyAbs} min={0} max={2} step={0.005} onChange={(value) => patch({ [`surfaces[${index}].muUncertaintyAbs`]: value })} /></div>)}
      </section>}

      <section className="mechanics-builder-section mechanics-vector-panel"><h3>Affichage des vecteurs</h3><div className="mechanics-vector-checkboxes">{VECTOR_LABELS.map(({ key, label }) => <label key={key}><input type="checkbox" checked={visibility[key]} onChange={(event) => onVisibilityChange({ ...visibility, [key]: event.target.checked })} />{label}</label>)}</div><p>Les flèches sont recalculées à chaque état RK4. Échelles vectorielles normalisées pour la lisibilité.</p></section>
    </div>
  </aside>;
}
