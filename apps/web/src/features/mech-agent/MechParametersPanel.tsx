import type { MechParameter, MechParameterValue } from '@nexus-cad/unified-kernel';
import { MECH_MATERIALS, computeMechMass, resolveMechMaterial, type MechMaterialId } from './materials';
import { formatVolume, type BoundingBoxMm } from './stl';

export interface MechMetrics {
  triangleCount: number;
  boundingBoxMm: BoundingBoxMm;
  volumeMm3: number;
  durationMs: number;
}

interface MechParametersPanelProps {
  parameters: MechParameter[];
  values: Record<string, MechParameterValue>;
  onChange: (name: string, value: MechParameterValue) => void;
  onCommit: () => void;
  onReset: () => void;
  materialId: MechMaterialId;
  onMaterialChange: (id: MechMaterialId) => void;
  metrics: MechMetrics | null;
}

function currentNumber(parameter: MechParameter, values: Record<string, MechParameterValue>): number {
  const value = values[parameter.name];
  return typeof value === 'number' ? value : typeof parameter.value === 'number' ? parameter.value : 0;
}

export function MechParametersPanel({
  parameters,
  values,
  onChange,
  onCommit,
  onReset,
  materialId,
  onMaterialChange,
  metrics,
}: MechParametersPanelProps) {
  const material = resolveMechMaterial(materialId);
  const mass = metrics ? computeMechMass(metrics.volumeMm3) : null;
  const selectedMass = mass?.massByMaterial.find((entry) => entry.id === material.id);
  const groups = parameters.reduce<Record<string, MechParameter[]>>((result, parameter) => {
    const group = parameter.group || 'Paramètres';
    (result[group] ??= []).push(parameter);
    return result;
  }, {});

  return (
    <div className="mech-parameters">
      <div className="mech-panel-heading">
        <div><span className="mech-eyebrow">CUSTOMIZER</span><h3>Paramètres</h3></div>
        <button type="button" className="mech-button mech-button-quiet" onClick={onReset} disabled={!parameters.length}>Réinitialiser</button>
      </div>
      <label className="mech-field">
        <span>Matériau</span>
        <select value={material.id} onChange={(event) => onMaterialChange(event.target.value as MechMaterialId)}>
          {MECH_MATERIALS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label} · {entry.densityGcm3.toFixed(2)} g/cm³</option>)}
        </select>
      </label>
      {parameters.length === 0 ? (
        <p className="mech-empty-note">Aucun paramètre Customizer détecté. Ajoutez des assignments top-level annotés dans le code .SCAD.</p>
      ) : Object.entries(groups).map(([group, entries]) => (
        <fieldset className="mech-parameter-group" key={group}>
          <legend>{group}</legend>
          {entries.map((parameter) => {
            const value = values[parameter.name] ?? parameter.value;
            return (
              <div className="mech-parameter" key={parameter.name}>
                <div className="mech-parameter-label"><label htmlFor={`mech-${parameter.name}`}>{parameter.label}</label><span>{parameter.unit ?? parameter.type}</span></div>
                {parameter.type === 'number' && (
                  <div className="mech-number-control">
                    {parameter.min !== undefined && parameter.max !== undefined ? (
                      <input
                        id={`mech-${parameter.name}`}
                        type="range"
                        min={parameter.min}
                        max={parameter.max}
                        step={parameter.step ?? 1}
                        value={currentNumber(parameter, values)}
                        onChange={(event) => onChange(parameter.name, Number(event.target.value))}
                        onPointerUp={onCommit}
                        onKeyUp={onCommit}
                      />
                    ) : null}
                    <input
                      aria-label={`${parameter.label} numérique`}
                      type="number"
                      min={parameter.min}
                      max={parameter.max}
                      step={parameter.step ?? 'any'}
                      value={currentNumber(parameter, values)}
                      onChange={(event) => onChange(parameter.name, Number(event.target.value))}
                      onPointerUp={onCommit}
                      onKeyUp={onCommit}
                    />
                  </div>
                )}
                {parameter.type === 'boolean' && (
                  <label className="mech-checkbox"><input type="checkbox" checked={value === true} onChange={(event) => onChange(parameter.name, event.target.checked)} /> {parameter.label}</label>
                )}
                {parameter.type === 'color' && (
                  <div className="mech-color-control">
                    <input aria-label={`${parameter.label} couleur`} type="color" value={typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#9bd3ff'} onChange={(event) => onChange(parameter.name, event.target.value)} />
                    <input aria-label={`${parameter.label} hexadécimal`} type="text" value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(parameter.name, event.target.value)} />
                  </div>
                )}
                {parameter.type === 'select' && (
                  <select id={`mech-${parameter.name}`} value={typeof value === 'string' ? value : ''} onChange={(event) => onChange(parameter.name, event.target.value)}>
                    {parameter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                )}
              </div>
            );
          })}
        </fieldset>
      ))}
      <section className="mech-metrics" aria-label="Métriques du maillage">
        <span className="mech-eyebrow">MAILLAGE RÉEL</span>
        {metrics ? (
          <>
            <dl>
              <div><dt>Dimensions</dt><dd>{metrics.boundingBoxMm.size.map((value) => value.toFixed(2)).join(' × ')} mm</dd></div>
              <div><dt>Triangles</dt><dd>{metrics.triangleCount.toLocaleString('fr-FR')}</dd></div>
              <div><dt>Volume</dt><dd>{formatVolume(metrics.volumeMm3)}</dd></div>
              <div><dt>Masse · {material.label}</dt><dd>{selectedMass ? `${selectedMass.massG.toFixed(2)} g` : '—'}</dd></div>
              <div><dt>Compilation</dt><dd>{metrics.durationMs} ms</dd></div>
            </dl>
            <details><summary>Autres matériaux</summary><ul>{mass?.massByMaterial.map((entry) => <li key={entry.id}><span>{entry.label}</span><strong>{entry.massG.toFixed(2)} g</strong></li>)}</ul></details>
          </>
        ) : <p className="mech-empty-note">Compilez un modèle pour afficher les dimensions, le volume et les masses.</p>}
      </section>
    </div>
  );
}
