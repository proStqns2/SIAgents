import { useMemo, useState } from 'react';
import { AlertTriangle, Battery, Cpu, Gauge, Link2, Plus, Radio, Trash2, Unlink, X, Zap } from 'lucide-react';
import { COMPONENT_DEFINITIONS, COMPONENT_TYPES, createComponent, type ComponentType, type RobotComponent, type RobotProject } from './robot-types';
import { analyzeElectronics, createRobotDemo, createWire, wirePath } from './electronics';
import { useRobotStore } from './robot-store';

const CARD_WIDTH = 480;
const ROW_HEIGHT = 420;
const BOARD_WIDTH = 1008;

interface CardLayout { component: RobotComponent; x: number; y: number; height: number }

function ComponentGlyph({ type, size = 16 }: { type: ComponentType; size?: number }) {
  if (type === 'arduino' || type === 'imu') return <Cpu size={size} />;
  if (type === 'battery') return <Battery size={size} />;
  if (type === 'ultrasonic' || type === 'ir') return <Radio size={size} />;
  if (type === 'dc-motor' || type === 'servo') return <Gauge size={size} />;
  return <Zap size={size} />;
}

function cardLayout(project: RobotProject): CardLayout[] {
  return project.components.map((component, index) => {
    const pins = COMPONENT_DEFINITIONS[component.type].pins;
    return {
      component,
      x: 24 + (index % 2) * (CARD_WIDTH + 24),
      y: 24 + Math.floor(index / 2) * ROW_HEIGHT,
      height: 78 + Math.ceil(pins.length / 2) * 25,
    };
  });
}

function pinPosition(layout: CardLayout, pinIndex: number): { x: number; y: number } {
  return {
    x: layout.x + (pinIndex % 2 === 0 ? 8 : CARD_WIDTH - 8),
    y: layout.y + 62 + Math.floor(pinIndex / 2) * 25,
  };
}

export function RobotElectronics({ project }: { project: RobotProject }) {
  const selectedComponentId = useRobotStore((state) => state.selectedComponentId);
  const selectedPin = useRobotStore((state) => state.selectedPin);
  const selectComponent = useRobotStore((state) => state.selectComponent);
  const setSelectedPin = useRobotStore((state) => state.setSelectedPin);
  const commit = useRobotStore((state) => state.commit);
  const replaceProject = useRobotStore((state) => state.replaceProject);
  const [error, setError] = useState<string | null>(null);
  const issues = useMemo(() => analyzeElectronics(project), [project]);
  const layouts = useMemo(() => cardLayout(project), [project.components]);
  const selected = project.components.find((component) => component.id === selectedComponentId) ?? null;
  const boardHeight = Math.max(560, Math.ceil(project.components.length / 2) * ROW_HEIGHT + 50);

  const addComponent = (type: ComponentType): void => {
    const component = createComponent(type, useRobotStore.getState().selectedPartId ?? undefined);
    commit((draft) => { draft.components.push(component); });
    selectComponent(component.id);
    setError(null);
  };
  const removeComponent = (id: string): void => {
    commit((draft) => {
      draft.components = draft.components.filter((component) => component.id !== id);
      draft.wires = draft.wires.filter((wire) => wire.from.componentId !== id && wire.to.componentId !== id);
    });
    selectComponent(null);
    setSelectedPin(null);
  };
  const clickPin = (componentId: string, pinId: string): void => {
    const endpoint = { componentId, pinId };
    if (!selectedPin) { setSelectedPin(endpoint); setError(null); return; }
    if (selectedPin.componentId === componentId && selectedPin.pinId === pinId) { setSelectedPin(null); return; }
    try {
      const wire = createWire(project, selectedPin, endpoint);
      commit((draft) => { draft.wires.push(wire); });
      setSelectedPin(null);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Câblage impossible.');
    }
  };
  const removeWire = (id: string): void => {
    commit((draft) => { draft.wires = draft.wires.filter((wire) => wire.id !== id); });
  };
  const loadWiredDemo = (): void => {
    replaceProject(createRobotDemo());
    selectComponent(null);
    setSelectedPin(null);
    setError(null);
  };

  return (
    <div className="robot-electronics">
      <aside className="robot-subpanel robot-component-palette">
        <div className="panel-heading"><div><p className="eyebrow">ELECTRONICS / PARTS</p><h2>Composants</h2></div><Cpu size={17} /></div>
        <p className="panel-description">Ajoutez un module, puis reliez ses broches dans le schéma.</p>
        <button type="button" className="electronics-demo-button" onClick={loadWiredDemo}><Zap size={14} /><span><strong>Kit robot câblé</strong><small>6 modules · 17 fils · démo complète</small></span></button>
        <div className="component-palette-list">
          {COMPONENT_TYPES.map((type) => {
            const definition = COMPONENT_DEFINITIONS[type];
            return <button key={type} className="component-palette-item" onClick={() => addComponent(type)}><span className={`component-glyph component-glyph-${type}`}><ComponentGlyph type={type} size={17} /></span><span><strong>{definition.label}</strong><small>{definition.pins.length} broches · ajouter au schéma</small></span><Plus size={12} /></button>;
          })}
        </div>
        <div className="panel-heading panel-heading-spaced"><div><p className="eyebrow">WIRING / {project.wires.length}</p><h3>Fils</h3></div></div>
        <div className="wire-list">
          {project.wires.length === 0 && <p className="empty-note">Aucun fil. Cliquez sur deux broches pour créer un câblage.</p>}
          {project.wires.map((wire) => <button key={wire.id} className="wire-list-item" onClick={() => removeWire(wire.id)} title="Supprimer ce fil"><span style={{ background: wire.color }} /><span>{project.components.find((component) => component.id === wire.from.componentId)?.name} · {wire.from.pinId}<br />{project.components.find((component) => component.id === wire.to.componentId)?.name} · {wire.to.pinId}</span><X size={12} /></button>)}
        </div>
      </aside>

      <section className="robot-schematic-wrap">
        <div className="schematic-toolbar"><div><span className="live-dot" /> SCHEMATIC / PIN-TO-PIN</div><span>{selectedPin ? `Broche ${selectedPin.pinId} sélectionnée — cliquez une seconde broche` : `${project.components.length} modules · ${project.wires.length} fils · cliquez deux broches pour relier`}</span><button type="button" onClick={loadWiredDemo} title="Charger le kit robot complet et ses 17 fils">Kit démo</button></div>
        <div className="robot-schematic" style={{ width: BOARD_WIDTH, height: boardHeight }}>
          <svg className="schematic-wires" width={BOARD_WIDTH} height={boardHeight} aria-label="Fils orthogonaux">
            {project.wires.map((wire) => {
              const fromLayout = layouts.find((layout) => layout.component.id === wire.from.componentId);
              const toLayout = layouts.find((layout) => layout.component.id === wire.to.componentId);
              if (!fromLayout || !toLayout) return null;
              const fromPin = COMPONENT_DEFINITIONS[fromLayout.component.type].pins.findIndex((pin) => pin.id === wire.from.pinId);
              const toPin = COMPONENT_DEFINITIONS[toLayout.component.type].pins.findIndex((pin) => pin.id === wire.to.pinId);
              if (fromPin < 0 || toPin < 0) return null;
              const from = pinPosition(fromLayout, fromPin);
              const to = pinPosition(toLayout, toPin);
              return <g key={wire.id} className="schematic-wire" onClick={(event) => { event.stopPropagation(); removeWire(wire.id); }}>
                <path d={wirePath(from, to)} fill="none" stroke="transparent" strokeWidth={14} />
                <path d={wirePath(from, to)} fill="none" stroke={wire.color} strokeWidth={2.5} strokeLinejoin="round" />
                <circle cx={from.x} cy={from.y} r={4} fill={wire.color} /><circle cx={to.x} cy={to.y} r={4} fill={wire.color} />
              </g>;
            })}
          </svg>
          {layouts.map((layout) => {
            const definition = COMPONENT_DEFINITIONS[layout.component.type];
            return <div key={layout.component.id} className={`schematic-component ${selectedComponentId === layout.component.id ? 'is-selected' : ''}`} style={{ left: layout.x, top: layout.y, width: CARD_WIDTH, height: layout.height }} onClick={() => selectComponent(layout.component.id)}>
              <div className="schematic-component-header"><span className={`component-type-dot component-glyph-${layout.component.type}`}><ComponentGlyph type={layout.component.type} size={13} /></span><strong>{layout.component.name}</strong><small>{definition.label} · {definition.pins.length} pins</small></div>
              <div className="schematic-component-visual" aria-hidden="true"><span className="pcb-chip"><ComponentGlyph type={layout.component.type} size={22} /></span><span className="pcb-trace pcb-trace-a" /><span className="pcb-trace pcb-trace-b" /><span className="pcb-label">{layout.component.partId ? 'LIEN 3D ACTIF' : 'MODULE LOCAL'}</span></div>
              {definition.pins.map((pin, pinIndex) => {
                const position = pinPosition(layout, pinIndex);
                const isSelected = selectedPin?.componentId === layout.component.id && selectedPin.pinId === pin.id;
                return <button key={pin.id} className={`schematic-pin schematic-pin-${pinIndex % 2 === 0 ? 'left' : 'right'} pin-kind-${pin.kind} ${isSelected ? 'is-selected' : ''}`} style={{ top: position.y - layout.y - 9 }} onClick={(event) => { event.stopPropagation(); clickPin(layout.component.id, pin.id); }} title={`${pin.label} · ${pin.kind}`}><span className="pin-dot" /><span>{pin.label}</span></button>;
              })}
            </div>;
          })}
          {project.components.length === 0 && <div className="schematic-empty"><Cpu size={28} /><strong>Votre schéma est vierge</strong><span>Choisissez un module dans la bibliothèque ou chargez le kit robot déjà câblé.</span><button type="button" onClick={loadWiredDemo}><Zap size={13} />Charger le kit démo</button></div>}
        </div>
        {error && <div className="robot-inline-error"><AlertTriangle size={14} />{error}</div>}
      </section>

      <aside className="robot-subpanel robot-context-panel">
        <div className="panel-heading"><div><p className="eyebrow">INSPECTOR / MODULE</p><h2>Composant</h2></div>{selected && <button className="icon-button" onClick={() => removeComponent(selected.id)} title="Supprimer"><Trash2 size={15} /></button>}</div>
        {selected ? <div className="inspector-form">
          <label>Nom<input value={selected.name} onChange={(event) => useRobotStore.getState().updateComponent(selected.id, { name: event.target.value })} /></label>
          <label>Type<input value={COMPONENT_DEFINITIONS[selected.type].label} disabled /></label>
          <label>Liaison 3D <span className="label-hint">partId</span><select value={selected.partId ?? ''} onChange={(event) => useRobotStore.getState().updateComponent(selected.id, { partId: event.target.value || undefined })}><option value="">Non liée</option>{project.parts.map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}</select></label>
          <div className="part-link-card"><Link2 size={15} /><span>{selected.partId ? project.parts.find((part) => part.id === selected.partId)?.name ?? 'Pièce supprimée' : 'Aucune pièce associée'}</span>{selected.partId && <button className="icon-button" onClick={() => useRobotStore.getState().updateComponent(selected.id, { partId: undefined })} title="Retirer la liaison"><Unlink size={14} /></button>}</div>
          <div className="pin-legend"><p className="eyebrow">BROCHES</p>{definitionPins(selected).map((pin) => <div key={pin.id}><span className={`pin-kind-dot pin-kind-${pin.kind}`} />{pin.label}<small>{pin.kind}</small></div>)}</div>
        </div> : <div className="inspector-empty"><Cpu size={25} /><p>Sélectionnez un composant pour modifier son nom et sa liaison 3D.</p></div>}
        <div className="electronics-alerts"><div className="panel-heading panel-heading-spaced"><div><p className="eyebrow">VALIDATION</p><h3>Alertes</h3></div><span className={`alert-count ${issues.some((issue) => issue.severity === 'error') ? 'has-error' : ''}`}>{issues.length}</span></div>
          {issues.length === 0 && <div className="alert-ok">✓ Réseau électrique cohérent</div>}
          {issues.map((issue) => <div key={issue.id} className={`electronics-alert alert-${issue.severity}`}><AlertTriangle size={14} /><div><strong>{issue.title}</strong><p>{issue.detail}</p></div></div>)}
        </div>
      </aside>
    </div>
  );
}

function definitionPins(component: RobotComponent) { return COMPONENT_DEFINITIONS[component.type].pins; }
