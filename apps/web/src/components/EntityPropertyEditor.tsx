import { useEffect, useState, type FormEvent } from 'react';
import type { Entity, Layer, Vec2 } from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../store/document-store';

function PointFields({ label, point, onChange }: {
  label: string;
  point: Vec2;
  onChange: (point: Vec2) => void;
}) {
  return (
    <fieldset className="property-point-fields">
      <legend>{label}</legend>
      <label>X<input type="number" step="0.01" value={point.x} aria-label={`${label} X`} onChange={(event) => onChange({ ...point, x: Number(event.target.value) })} /></label>
      <label>Y<input type="number" step="0.01" value={point.y} aria-label={`${label} Y`} onChange={(event) => onChange({ ...point, y: Number(event.target.value) })} /></label>
    </fieldset>
  );
}

function CommonFields({ entity, layers, onChange }: {
  entity: Entity;
  layers: Layer[];
  onChange: (patch: Partial<Entity>) => void;
}) {
  return (
    <div className="property-common-fields">
      <label>Calque<select value={entity.layerId} onChange={(event) => onChange({ layerId: event.target.value })}>{layers.map((layer) => <option key={layer.id} value={layer.id}>{layer.code} · {layer.name}</option>)}</select></label>
      <label>Couleur<input type="color" value={entity.color} onChange={(event) => onChange({ color: event.target.value })} /></label>
      <label>Épaisseur<input type="number" min="0.05" max="2" step="0.05" value={entity.lineWeight} onChange={(event) => onChange({ lineWeight: Number(event.target.value) })} /></label>
      <label>Style<select value={entity.lineStyle} onChange={(event) => onChange({ lineStyle: event.target.value as Entity['lineStyle'] })}><option value="solid">Continu</option><option value="dashed">Tirets</option><option value="dashdot">Trait-point</option><option value="dotted">Pointillés</option></select></label>
    </div>
  );
}

function GeometryFields({ entity, onChange, pointsText, onPointsTextChange }: {
  entity: Entity;
  onChange: (patch: Partial<Entity>) => void;
  pointsText: string;
  onPointsTextChange: (value: string) => void;
}) {
  switch (entity.kind) {
    case 'line':
      return <div className="property-geometry-grid"><PointFields label="Début" point={entity.start} onChange={(start) => onChange({ start })} /><PointFields label="Fin" point={entity.end} onChange={(end) => onChange({ end })} /></div>;
    case 'polyline':
      return <div className="property-polyline-fields"><label>Sommets (x,y ; x,y ; …)<textarea value={pointsText} rows={4} onChange={(event) => onPointsTextChange(event.target.value)} /></label><label className="property-checkbox"><input type="checkbox" checked={entity.closed} onChange={(event) => onChange({ closed: event.target.checked })} /> Polyligne fermée</label></div>;
    case 'circle':
      return <div className="property-geometry-grid"><PointFields label="Centre" point={entity.center} onChange={(center) => onChange({ center })} /><label>Rayon<input type="number" min="0.001" step="0.1" value={entity.radius} onChange={(event) => onChange({ radius: Number(event.target.value) })} /></label></div>;
    case 'arc':
      return <div className="property-geometry-grid"><PointFields label="Centre" point={entity.center} onChange={(center) => onChange({ center })} /><label>Rayon<input type="number" min="0.001" step="0.1" value={entity.radius} onChange={(event) => onChange({ radius: Number(event.target.value) })} /></label><label>Angle départ (°)<input type="number" step="1" value={(entity.startAngle * 180) / Math.PI} onChange={(event) => onChange({ startAngle: (Number(event.target.value) * Math.PI) / 180 })} /></label><label>Angle fin (°)<input type="number" step="1" value={(entity.endAngle * 180) / Math.PI} onChange={(event) => onChange({ endAngle: (Number(event.target.value) * Math.PI) / 180 })} /></label></div>;
    case 'point':
      return <PointFields label="Position" point={entity.position} onChange={(position) => onChange({ position })} />;
    case 'text':
      return <div className="property-geometry-grid"><PointFields label="Position" point={entity.position} onChange={(position) => onChange({ position })} /><label>Contenu<input value={entity.content} maxLength={512} onChange={(event) => onChange({ content: event.target.value })} /></label><label>Hauteur<input type="number" min="0.01" step="0.1" value={entity.height} onChange={(event) => onChange({ height: Number(event.target.value) })} /></label><label>Rotation (°)<input type="number" step="1" value={(entity.rotation * 180) / Math.PI} onChange={(event) => onChange({ rotation: (Number(event.target.value) * Math.PI) / 180 })} /></label></div>;
  }
}

function pointsFromText(value: string): Vec2[] | null {
  const points = value.split(/[;\n]+/).map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const match = entry.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
  });
  if (points.length < 2 || points.some((point) => point === null)) return null;
  return points as Vec2[];
}

/** Éditeur paramétrique d’une entité, sans mutation directe hors du store validé. */
export function EntityPropertyEditor({ entity }: { entity: Entity }) {
  const layers = useDocumentStore((state) => state.document.layers);
  const updateEntity = useDocumentStore((state) => state.updateEntity);
  const [draft, setDraft] = useState<Entity>(entity);
  const [pointsText, setPointsText] = useState(entity.kind === 'polyline' ? entity.points.map((point) => `${point.x},${point.y}`).join(' ; ') : '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(entity);
    setPointsText(entity.kind === 'polyline' ? entity.points.map((point) => `${point.x},${point.y}`).join(' ; ') : '');
    setError(null);
  }, [entity]);

  const change = (patch: Partial<Entity>) => setDraft((current) => ({ ...current, ...patch }) as Entity);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    let candidate = draft;
    if (draft.kind === 'polyline') {
      const points = pointsFromText(pointsText);
      if (!points) {
        setError('Sommets invalides : utilisez au moins deux couples x,y séparés par des points-virgules.');
        return;
      }
      candidate = { ...draft, points } as Entity;
    }
    const ok = updateEntity(entity.id, candidate);
    setError(ok ? null : useDocumentStore.getState().lastError ?? 'Modification refusée.');
  };

  return (
    <form className="property-editor" onSubmit={submit} aria-label={`Propriétés de ${entity.kind}`}>
      <div className="property-editor-heading"><span className="eyebrow">{entity.kind.toUpperCase()}</span><code>{entity.id}</code></div>
      <CommonFields entity={draft} layers={layers} onChange={change} />
      <GeometryFields entity={draft} onChange={change} pointsText={pointsText} onPointsTextChange={setPointsText} />
      {error && <p className="property-editor-error" role="alert">{error}</p>}
      <button type="submit" className="small-button primary-action">Appliquer les modifications</button>
    </form>
  );
}
