import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Activity, AlertTriangle, Box, Camera, Check, ChevronDown, Circle, Code2, Cog, Cpu,
  Download, FolderOpen, FilePlus2, Gauge, Grid3X3, Heart, Hexagon, Layers,
  Link2, Maximize2, Move, Orbit, Pause, Play, Plus, Redo2, RotateCcw,
  RotateCw, Save, Scale, ScanLine, Settings2, Star, StepForward, Trash2, Undo2, Upload,
  Wrench, X, Zap,
} from 'lucide-react';
import { createRobotDemo, analyzeElectronics } from './electronics';
import { exportRobot, readAsDataUrl, readAsText } from './robot-export';
import { booleanParts } from './robot-geometry';
import { RobotCode } from './robot-code';
import { RobotElectronics } from './robot-electronics';
import { RobotViewport } from './robot-viewport';
import { downloadText, importRobotProject, projectToJson, useRobotStore } from './robot-store';
import { useRobotSimulation } from './use-robot-simulation';
import {
  PRIMITIVE_SHAPES,
  createEmptyProject,
  createPart,
  uid,
  type PrimitiveShapeId,
  type RobotPart,
  type RobotProject,
  type TransformTool,
  type Vec3,
} from './robot-types';
import type { BooleanOperation } from './robot-geometry';
import './robot-builder.css';

const TABS = [
  { id: 'design', label: 'Design', number: '01', icon: Box },
  { id: 'electronics', label: 'Electronics', number: '02', icon: Cpu },
  { id: 'code', label: 'Code', number: '03', icon: Code2 },
  { id: 'simulate', label: 'Simulate', number: '04', icon: Play },
] as const;

function ShapeGlyph({ shape }: { shape: PrimitiveShapeId }) {
  if (['sphere', 'ball-caster', 'half-sphere'].includes(shape)) return <Circle size={17} />;
  if (['cone', 'pyramid', 'triangle-prism', 'wedge'].includes(shape)) return <ScanLine size={17} />;
  if (['hexagon-prism', 'polygon'].includes(shape)) return <Hexagon size={17} />;
  if (shape === 'star' || shape === 'star-knot') return <Star size={17} />;
  if (shape === 'heart') return <Heart size={17} />;
  if (shape.includes('wheel') || shape.includes('gear')) return <Cog size={17} />;
  return <Box size={17} />;
}

function VectorInput({ label, value, onChange, step = 0.1 }: { label: string; value: Vec3; onChange: (value: Vec3) => void; step?: number }) {
  return <label className="vector-field"><span>{label}</span><div>{(['X', 'Y', 'Z'] as const).map((axis, index) => <label key={axis}><small>{axis}</small><input type="number" step={step} value={Number((value[index] ?? 0).toFixed(3))} onChange={(event) => {
    const next = [...value] as Vec3;
    next[index] = Number(event.target.value);
    onChange(next);
  }} /></label>)}</div></label>;
}

function PartInspector({ part, project }: { part: RobotPart; project: RobotProject }) {
  const updatePart = useRobotStore((state) => state.updatePart);
  const selectComponent = useRobotStore((state) => state.selectComponent);
  const setActiveTab = useRobotStore((state) => state.setActiveTab);
  const linked = project.components.filter((component) => component.partId === part.id);
  return <div className="inspector-form">
    <div className="inspector-title"><span className="inspector-shape"><ShapeGlyph shape={part.shape === 'csg' || part.shape === 'imported' ? 'cube' : part.shape} /></span><div><strong>{part.name}</strong><small>{part.shape === 'csg' ? 'CSG solid' : part.shape === 'imported' ? 'Imported mesh' : 'Primitive solid'}</small></div></div>
    <label>Nom<input value={part.name} onChange={(event) => updatePart(part.id, { name: event.target.value })} /></label>
    <div className="inspector-row"><label>Couleur<input type="color" value={part.color} onChange={(event) => updatePart(part.id, { color: event.target.value })} /></label><label>Matériau<select value={part.material} onChange={(event) => updatePart(part.id, { material: event.target.value as RobotPart['material'] })}><option value="metal">Métal</option><option value="plastic">Plastique</option><option value="rubber">Caoutchouc</option></select></label></div>
    <VectorInput label="Position" value={part.position} onChange={(position) => updatePart(part.id, { position })} />
    <VectorInput label="Rotation (rad)" value={part.rotation} onChange={(rotation) => updatePart(part.id, { rotation })} step={0.05} />
    <VectorInput label="Dimensions" value={part.dimensions} onChange={(dimensions) => updatePart(part.id, { dimensions })} />
    <div className="inspector-row"><label>Masse (g)<input type="number" min={1} value={part.massGrams} onChange={(event) => updatePart(part.id, { massGrams: Number(event.target.value) })} /></label><label>Collider<select value={part.collider} onChange={(event) => updatePart(part.id, { collider: event.target.value as RobotPart['collider'] })}><option value="box">Boîte</option><option value="cylinder">Cylindre</option><option value="mesh">Maillage</option></select></label></div>
    <div className="inspector-row"><label>Frottement<input type="number" min={0} max={2} step={0.05} value={part.friction} onChange={(event) => updatePart(part.id, { friction: Number(event.target.value) })} /></label><label>Restitution<input type="number" min={0} max={1} step={0.05} value={part.restitution} onChange={(event) => updatePart(part.id, { restitution: Number(event.target.value) })} /></label></div>
    <label>Joint<select value={part.joint ?? ''} onChange={(event) => updatePart(part.id, { joint: event.target.value ? event.target.value as RobotPart['joint'] : undefined })}><option value="">Aucun</option><option value="revolute">Revolute motorisé</option><option value="prismatic">Prismatic</option></select></label>
    {part.joint === 'revolute' && <VectorInput label="Axe du joint" value={part.axis ?? [0, 0, 1]} onChange={(axis) => updatePart(part.id, { axis })} />}
    <div className="inspector-section"><div className="panel-heading"><div><p className="eyebrow">LINKED / partId</p><h3>Électronique liée</h3></div><Link2 size={14} /></div>{linked.length ? linked.map((component) => <button key={component.id} className="linked-component" onClick={() => { selectComponent(component.id); setActiveTab('electronics'); }}><Cpu size={13} /><span>{component.name}</span><ChevronDown size={12} /></button>) : <p className="empty-note">Ajoutez un composant depuis Electronics pour le lier à cette pièce.</p>}</div>
  </div>;
}

function ProjectInspector({ project }: { project: RobotProject }) {
  const setGravity = useRobotStore((state) => state.setGravity);
  const setTerrain = useRobotStore((state) => state.setTerrain);
  const setSimulationSpeed = useRobotStore((state) => state.setSimulationSpeed);
  const setShowColliders = useRobotStore((state) => state.setShowColliders);
  const setShowRaycasts = useRobotStore((state) => state.setShowRaycasts);
  const issues = analyzeElectronics(project);
  return <div className="inspector-form project-inspector">
    <div className="inspector-title"><span className="inspector-shape"><Settings2 size={18} /></span><div><strong>Projet & physique</strong><small>{project.parts.length} pièces · {project.components.length} modules</small></div></div>
    <label>Gravité<select value={project.gravity} onChange={(event) => setGravity(event.target.value as RobotProject['gravity'])}><option value="earth">Terre · 9.81 m/s²</option><option value="moon">Lune · 1.62 m/s²</option><option value="zero">Zéro gravité</option></select></label>
    <label>Terrain<select value={project.terrain} onChange={(event) => setTerrain(event.target.value as RobotProject['terrain'])}><option value="flat">Plan plat</option><option value="obstacles">Obstacles</option><option value="ramp">Rampe</option></select></label>
    <label>Vitesse de simulation<select value={project.simulationSpeed} onChange={(event) => setSimulationSpeed(Number(event.target.value))}><option value={0.25}>0.25×</option><option value={1}>1× temps réel</option><option value={2}>2× rapide</option></select></label>
    <label className="check-field"><input type="checkbox" checked={project.showColliders} onChange={(event) => setShowColliders(event.target.checked)} /><span>Afficher les colliders</span></label>
    <label className="check-field"><input type="checkbox" checked={project.showRaycasts} onChange={(event) => setShowRaycasts(event.target.checked)} /><span>Afficher les raycasts</span></label>
    <div className="inspector-section"><p className="eyebrow">État DU RÉSEAU</p><div className={`network-summary ${issues.some((issue) => issue.severity === 'error') ? 'has-error' : ''}`}>{issues.some((issue) => issue.severity === 'error') ? <AlertTriangle size={14} /> : <Check size={14} />}<span>{issues.length ? `${issues.length} alerte(s) Electronics` : 'Câblage cohérent'}</span></div></div>
    <div className="inspector-section"><p className="eyebrow">RAPPORT</p><div className="project-stats"><div><strong>{project.parts.length}</strong><span>pièces</span></div><div><strong>{project.wires.length}</strong><span>fils</span></div><div><strong>{project.blocks.length}</strong><span>blocs roots</span></div></div></div>
  </div>;
}

function DesignLibrary({ onDemo, onImport }: { onDemo: () => void; onImport: () => void }) {
  const [search, setSearch] = useState('');
  const project = useRobotStore((state) => state.project);
  const commit = useRobotStore((state) => state.commit);
  const selectPart = useRobotStore((state) => state.selectPart);
  const setBooleanSelection = useRobotStore((state) => state.setBooleanSelection);
  const booleanSelection = useRobotStore((state) => state.booleanSelection);
  const selectedPartId = useRobotStore((state) => state.selectedPartId);
  const shapes = useMemo(() => PRIMITIVE_SHAPES.filter((shape) => `${shape.label} ${shape.category}`.toLowerCase().includes(search.toLowerCase())), [search]);
  const addShape = (shape: PrimitiveShapeId): void => {
    const part = createPart(shape, [0, 0.5, 0]);
    commit((draft) => { draft.parts.push(part); });
    selectPart(part.id);
    setBooleanSelection([part.id]);
  };
  const addModel = (asset: (typeof project.library)[number]): void => {
    if (asset.format === 'sketch') return;
    const part = createPart('cube', [0, 0.5, 0]);
    part.name = asset.name; part.shape = 'imported'; part.assetId = asset.id; part.collider = 'mesh';
    commit((draft) => { draft.parts.push(part); });
    selectPart(part.id); setBooleanSelection([part.id]);
  };
  const models = project.library.filter((item) => item.format !== 'sketch');
  return <aside className="robot-subpanel robot-design-library">
    <div className="panel-heading"><div><p className="eyebrow">LIBRARY / GEOMETRY</p><h2>Formes & pièces</h2></div><Layers size={17} /></div>
    <label className="search-field"><input placeholder="Rechercher une forme…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    <div className="shape-library-grid">{shapes.map((shape) => <button key={shape.id} onClick={() => addShape(shape.id)} title={`Ajouter ${shape.label}`}><span><ShapeGlyph shape={shape.id} /></span><small>{shape.label}</small></button>)}</div>
    <button className="demo-model-button" onClick={onDemo}><Plus size={13} /> Modèles de base · démo châssis</button>
    <div className="panel-heading panel-heading-spaced"><div><p className="eyebrow">SCENE / {project.parts.length}</p><h3>Pièces</h3></div></div>
    <div className="scene-parts-list">{project.parts.length === 0 && <p className="empty-note">Plan de travail vierge. Ajoutez une forme ou importez un modèle.</p>}{project.parts.map((part) => <button key={part.id} className={`${selectedPartId === part.id ? 'is-selected' : ''} ${booleanSelection.includes(part.id) ? 'is-boolean' : ''}`} onClick={(event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) {
        const current = selectedPartId && selectedPartId !== part.id ? [selectedPartId, ...booleanSelection.filter((id) => id !== selectedPartId)] : booleanSelection;
        const next = current.includes(part.id) ? current.filter((id) => id !== part.id) : [...current, part.id];
        setBooleanSelection(next); selectPart(part.id);
      } else { selectPart(part.id); setBooleanSelection([part.id]); }
    }}><ShapeGlyph shape={part.shape === 'csg' || part.shape === 'imported' ? 'cube' : part.shape} /><span>{part.name}</span><small>{part.shape}</small></button>)}</div>
    <div className="library-import"><button onClick={onImport}><Upload size={13} /> Importer GLB / GLTF / STL / SVG</button></div>
    {models.length > 0 && <div className="library-assets"><p className="eyebrow">IMPORTS / {models.length}</p>{models.map((asset) => <button key={asset.id} onClick={() => addModel(asset)}><Box size={12} /><span>{asset.name}</span><Plus size={11} /></button>)}</div>}
  </aside>;
}

function ViewportToolbar() {
  const tool = useRobotStore((state) => state.transformTool);
  const setTool = useRobotStore((state) => state.setTransformTool);
  const requestView = useRobotStore((state) => state.requestView);
  const requestFrame = useRobotStore((state) => state.requestFrame);
  const projection = useRobotStore((state) => state.projection);
  const setProjection = useRobotStore((state) => state.setProjection);
  const snap = useRobotStore((state) => state.snap);
  const setViewOption = useRobotStore((state) => state.setViewOption);
  const grid = useRobotStore((state) => state.grid);
  const axes = useRobotStore((state) => state.axes);
  const tools: Array<{ id: TransformTool; label: string; icon: typeof Move }> = [{ id: 'move', label: 'Déplacer', icon: Move }, { id: 'rotate', label: 'Pivoter', icon: RotateCw }, { id: 'scale', label: 'Échelle', icon: Scale }];
  return <div className="viewport-toolbar"><div className="tool-group">{tools.map(({ id, label, icon: Icon }) => <button key={id} className={tool === id ? 'is-active' : ''} onClick={() => setTool(id)} title={label}><Icon size={14} /><span>{label}</span></button>)}</div><div className="tool-group"><button onClick={() => requestView('front')}>Front</button><button onClick={() => requestView('right')}>Droite</button><button onClick={() => requestView('top')}>Dessus</button><button onClick={requestFrame} title="Cadrer"><Maximize2 size={14} /></button></div><div className="tool-group view-options"><button className={projection === 'perspective' ? 'is-active' : ''} onClick={() => setProjection('perspective')}><Orbit size={13} /> Persp.</button><button className={projection === 'ortho' ? 'is-active' : ''} onClick={() => setProjection('ortho')}>Ortho</button><button className={snap ? 'is-active' : ''} onClick={() => setViewOption('snap', !snap)}><Grid3X3 size={13} /> Snap</button><button className={grid ? 'is-active' : ''} onClick={() => setViewOption('grid', !grid)}>Grille</button><button className={axes ? 'is-active' : ''} onClick={() => setViewOption('axes', !axes)}>Axes</button></div></div>;
}

function QuickTools({ onMessage }: { onMessage: (message: string, error?: boolean) => void }) {
  const project = useRobotStore((state) => state.project);
  const selectedPartId = useRobotStore((state) => state.selectedPartId);
  const booleanSelection = useRobotStore((state) => state.booleanSelection);
  const commit = useRobotStore((state) => state.commit);
  const selectPart = useRobotStore((state) => state.selectPart);
  const setBooleanSelection = useRobotStore((state) => state.setBooleanSelection);
  const duplicate = (): void => {
    if (!selectedPartId) return onMessage('Sélectionnez une pièce à dupliquer.', true);
    const source = project.parts.find((part) => part.id === selectedPartId);
    if (!source) return;
    const copy = { ...structuredClone(source), id: uid('part'), name: `${source.name} · copie`, position: [source.position[0] + 0.4, source.position[1], source.position[2]] as Vec3 };
    commit((draft) => { draft.parts.push(copy); }); selectPart(copy.id);
  };
  const remove = (): void => {
    if (!selectedPartId) return;
    commit((draft) => { draft.parts = draft.parts.filter((part) => part.id !== selectedPartId); draft.components.forEach((component) => { if (component.partId === selectedPartId) component.partId = undefined; }); });
    selectPart(null); setBooleanSelection([]);
  };
  const applyBoolean = (operation: BooleanOperation): void => {
    const ids = [...new Set([selectedPartId, ...booleanSelection].filter((id): id is string => Boolean(id)))];
    if (ids.length < 2) return onMessage('Sélectionnez deux pièces (Ctrl/clic ou Maj/clic) pour une opération booléenne.', true);
    try {
      const next = booleanParts(project.parts, ids[0]!, ids[1]!, operation);
      const result = next.at(-1);
      commit((draft) => { draft.parts = next; });
      if (result) selectPart(result.id);
      setBooleanSelection([]);
      onMessage(`Opération ${operation} appliquée sur la géométrie réelle.`);
    } catch (caught) { onMessage(caught instanceof Error ? caught.message : 'Opération booléenne impossible.', true); }
  };
  return <div className="quick-tools"><span><Wrench size={13} /> QUICK TOOLS</span><button onClick={duplicate}><Plus size={12} /> Dupliquer</button><button onClick={remove}><Trash2 size={12} /> Supprimer</button><i /><button onClick={() => applyBoolean('union')}>Union</button><button onClick={() => applyBoolean('subtract')}>Subtract</button><button onClick={() => applyBoolean('intersect')}>Intersect</button></div>;
}

function SimulationPanel({ project, simulation }: { project: RobotProject; simulation: ReturnType<typeof useRobotSimulation> }) {
  const setGravity = useRobotStore((state) => state.setGravity);
  const setTerrain = useRobotStore((state) => state.setTerrain);
  const setSimulationSpeed = useRobotStore((state) => state.setSimulationSpeed);
  const setShowColliders = useRobotStore((state) => state.setShowColliders);
  const setShowRaycasts = useRobotStore((state) => state.setShowRaycasts);
  const requestView = useRobotStore((state) => state.requestView);
  const requestFrame = useRobotStore((state) => state.requestFrame);
  const snapshot = simulation.snapshot;
  const exportTelemetry = (): void => {
    if (!snapshot) return;
    downloadText(JSON.stringify({ project: { name: project.name, gravity: project.gravity, terrain: project.terrain, simulationSpeed: project.simulationSpeed }, snapshot }, null, 2), 'robot-telemetry.json', 'application/json');
  };
  return <div className="robot-simulate-layout">
    <section className="robot-sim-main"><div className="simulation-toolbar"><div><button className="run-button" onClick={simulation.status === 'running' ? simulation.pause : simulation.start}>{simulation.status === 'running' ? <Pause size={14} /> : <Play size={14} />}{simulation.status === 'running' ? 'Pause' : 'Run Simulation'}</button><button onClick={() => simulation.reset()}><RotateCcw size={14} /> Reset</button><button onClick={() => simulation.step()} disabled={simulation.status === 'running'} title="Avancer d’un pas Rapier"><StepForward size={14} /> Pas à pas</button><button onClick={exportTelemetry} disabled={!snapshot} title="Télécharger la télémétrie JSON"><Download size={14} /> Rapport</button></div><div className="simulation-camera-buttons"><button onClick={() => requestView('front')} title="Vue frontale"><Camera size={13} /> Front</button><button onClick={() => requestView('right')}>Droite</button><button onClick={() => requestView('top')}>Dessus</button><button onClick={requestFrame} title="Cadrer la scène"><Maximize2 size={13} /></button></div><div className="simulation-status"><span className={`status-dot ${simulation.status}`} />{simulation.status === 'running' ? 'Rapier en cours' : simulation.status === 'starting' ? 'Initialisation…' : simulation.status === 'error' ? 'Erreur worker' : 'Prêt · physique isolée'}</div></div><RobotViewport project={project} snapshot={snapshot} running={simulation.status === 'running'} />{simulation.error && <div className="simulation-error"><AlertTriangle size={14} />{simulation.error}</div>}<div className="telemetry-strip"><div><span>DISTANCE HC-SR04</span><strong>{snapshot?.distanceCm == null ? '—' : `${snapshot.distanceCm.toFixed(1)} cm`}</strong></div><div><span>VITESSE CHÂSSIS</span><strong>{(snapshot?.robotSpeed ?? 0).toFixed(2)} <small>m/s</small></strong></div><div><span>POSITION X / Y / Z</span><strong className="tabular">{snapshot?.robotPosition ? snapshot.robotPosition.map((value) => value.toFixed(2)).join(' / ') : '—'}</strong></div><div><span>FRAME RATE</span><strong>{snapshot?.fps ?? '—'} <small>fps</small></strong></div></div></section>
    <aside className="robot-subpanel robot-sim-panel"><div className="panel-heading"><div><p className="eyebrow">SIMULATE / RAPier</p><h2>Contrôle physique</h2></div><Gauge size={17} /></div><div className="inspector-form"><label>Gravité<select value={project.gravity} onChange={(event) => setGravity(event.target.value as RobotProject['gravity'])}><option value="earth">Terre</option><option value="moon">Lune</option><option value="zero">Zéro</option></select></label><label>Terrain<select value={project.terrain} onChange={(event) => setTerrain(event.target.value as RobotProject['terrain'])}><option value="flat">Plan plat</option><option value="obstacles">Obstacles</option><option value="ramp">Rampe</option></select></label><label>Vitesse<select value={project.simulationSpeed} onChange={(event) => setSimulationSpeed(Number(event.target.value))}><option value={0.25}>0.25×</option><option value={1}>1×</option><option value={2}>2×</option></select></label><label className="check-field"><input type="checkbox" checked={project.showColliders} onChange={(event) => setShowColliders(event.target.checked)} /><span>Colliders</span></label><label className="check-field"><input type="checkbox" checked={project.showRaycasts} onChange={(event) => setShowRaycasts(event.target.checked)} /><span>Raycasts</span></label></div>
      <div className="inspector-section"><div className="panel-heading"><div><p className="eyebrow">TELEMETRY / LIVE</p><h3>Raycast & série</h3></div><Activity size={14} /></div><div className="raycast-readout"><ScanLine size={16} /><div><strong>{snapshot?.distanceCm == null ? 'Pas d’obstacle dans le rayon' : `Obstacle à ${snapshot.distanceCm.toFixed(1)} cm`}</strong><p>{snapshot?.raycasts.length ? `${snapshot.raycasts.length} rayon Rapier actif` : 'Aucun HC-SR04 câblé'}</p></div></div><div className="serial-mini">{snapshot?.serial.slice(-5).map((line, index) => <div key={index}><span>&gt;</span>{line}</div>)}{!snapshot?.serial.length && <p>Console série virtuelle vide.</p>}</div></div>
      <div className="inspector-section scenario-check"><p className="eyebrow">SCÉNARIO DE VÉRIFICATION</p><ol><li>Châssis + 2 roues + HC-SR04</li><li>Câblage Arduino / L298N / moteurs</li><li>Arrêt commandé à 20 cm</li><li>Freinage par joint motorisé Rapier</li></ol></div>
    </aside>
  </div>;
}

export function RobotBuilder() {
  const project = useRobotStore((state) => state.project);
  const activeTab = useRobotStore((state) => state.activeTab);
  const setActiveTab = useRobotStore((state) => state.setActiveTab);
  const selectedPartId = useRobotStore((state) => state.selectedPartId);
  const past = useRobotStore((state) => state.past);
  const future = useRobotStore((state) => state.future);
  const replaceProject = useRobotStore((state) => state.replaceProject);
  const undo = useRobotStore((state) => state.undo);
  const redo = useRobotStore((state) => state.redo);
  const commit = useRobotStore((state) => state.commit);
  const selectPart = useRobotStore((state) => state.selectPart);
  const simulation = useRobotSimulation(project);
  const projectInput = useRef<HTMLInputElement>(null);
  const modelInput = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);
  const notify = (message: string, error = false): void => setToast({ message, error });
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 4200); return () => window.clearTimeout(timer); }, [toast]);

  const newProject = (): void => { const next = createEmptyProject(); replaceProject(next); simulation.reset(next); notify('Nouveau projet vierge.'); };
  const openProject = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try { const next = importRobotProject(await readAsText(file)); replaceProject(next); simulation.reset(next); notify(`Projet « ${next.name} » ouvert.`); }
    catch (caught) { notify(caught instanceof Error ? caught.message : 'Ouverture impossible.', true); }
    if (projectInput.current) projectInput.current.value = '';
  };
  const saveProject = (): void => { downloadText(projectToJson(project), `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'robot'}.robot.json`); notify('Projet .robot.json sauvegardé.'); };
  const doExport = async (format: 'stl' | 'glb'): Promise<void> => {
    setExporting(true);
    try { await exportRobot(project, format); notify(`Export ${format.toUpperCase()} téléchargé.`); }
    catch (caught) { notify(caught instanceof Error ? caught.message : 'Export impossible.', true); }
    finally { setExporting(false); }
  };
  const importModels = async (files: FileList | null): Promise<void> => {
    if (!files) return;
    for (const file of Array.from(files)) {
      try {
        const extension = file.name.split('.').at(-1)?.toLowerCase();
        if (!['glb', 'gltf', 'stl', 'svg'].includes(extension ?? '')) throw new Error('Format non supporté.');
        const dataUrl = await readAsDataUrl(file);
        const item = { id: uid('asset'), name: file.name, format: extension as 'glb' | 'gltf' | 'stl' | 'svg', dataUrl, kind: 'model' as const };
        const part = createPart('cube', [0, 0.5, 0]);
        part.name = file.name; part.shape = 'imported'; part.assetId = item.id; part.collider = 'mesh';
        commit((draft) => { draft.library.push(item); draft.parts.push(part); }); selectPart(part.id);
      } catch (caught) { notify(caught instanceof Error ? caught.message : `Import impossible : ${file.name}`, true); }
    }
    if (modelInput.current) modelInput.current.value = '';
  };
  const loadDemo = (): void => { const next = createRobotDemo(); replaceProject(next); simulation.reset(next); setActiveTab('design'); notify('Scénario châssis + 2 roues + HC-SR04 chargé.'); };
  const clearProject = (): void => { const next = createEmptyProject(); next.name = project.name; next.library = project.library; replaceProject(next); simulation.reset(next); selectPart(null); notify('Scène effacée.'); };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select') || target?.closest('.monaco-host')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveProject(); }
      if (event.key === 'Delete') { const id = useRobotStore.getState().selectedPartId; if (id) { commit((draft) => { draft.parts = draft.parts.filter((part) => part.id !== id); }); selectPart(null); } }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const selectedPart = project.parts.find((part) => part.id === selectedPartId) ?? null;
  return <div className="robot-builder-shell">
    <header className="robot-topbar"><div className="robot-brand"><span className="robot-brand-mark"><Box size={18} /></span><div><strong>RYAD <i>/</i> DOOM SOLUTIONS</strong><small>DESIGN → ELECTRONICS → CODE → SIMULATE</small></div></div><div className="robot-file-actions"><button onClick={newProject}><FilePlus2 size={13} /> New</button><button onClick={() => projectInput.current?.click()}><FolderOpen size={13} /> Open</button><button onClick={saveProject}><Save size={13} /> Save</button><span className="file-divider" /><button disabled={exporting} onClick={() => void doExport('stl')}><Download size={13} /> STL</button><button disabled={exporting} onClick={() => void doExport('glb')}><Download size={13} /> GLB</button><button className="danger-quiet" onClick={clearProject}><Trash2 size={13} /> Clear all</button></div><Link to="/robotics" className="robot-intro-link" title="Introduction Doom Solutions" aria-label="Ouvrir l’introduction Doom Solutions"><img src="/robotics/robot-logo.png" width="22" height="22" alt="" /><span>Intro</span></Link><div className="robot-history"><button disabled={!past.length} onClick={undo} title="Undo"><Undo2 size={15} /></button><button disabled={!future.length} onClick={redo} title="Redo"><Redo2 size={15} /></button></div><div className="robot-project-name"><input value={project.name} onChange={(event) => commit((draft) => { draft.name = event.target.value; })} aria-label="Nom du projet" /><span className="save-state"><span className="status-dot" /> local</span></div></header>
    <nav className="robot-pipeline" aria-label="Pipeline robot">{TABS.map((tab) => { const Icon = tab.icon; return <button key={tab.id} className={activeTab === tab.id ? 'is-active' : ''} onClick={() => setActiveTab(tab.id)}><span>{tab.number}</span><Icon size={15} /><strong>{tab.label}</strong>{activeTab === tab.id && <i />}</button>; })}<div className="pipeline-spacer" /><button className={`simulation-launch ${simulation.status === 'running' ? 'is-running' : ''}`} onClick={simulation.status === 'running' ? simulation.pause : simulation.start}>{simulation.status === 'running' ? <Pause size={14} /> : <Play size={14} />}{simulation.status === 'running' ? 'Pause simulation' : 'Run Simulation'}<Zap size={13} /></button></nav>
    <main className={`robot-workspace workspace-${activeTab}`}>
      {activeTab === 'design' && <><DesignLibrary onDemo={loadDemo} onImport={() => modelInput.current?.click()} /><section className="robot-design-main"><ViewportToolbar /><QuickTools onMessage={notify} /><RobotViewport project={project} snapshot={simulation.snapshot} running={simulation.status === 'running'} /></section><aside className="robot-subpanel robot-inspector"><div className="panel-heading"><div><p className="eyebrow">INSPECTOR / CONTEXT</p><h2>{selectedPart ? 'Pièce 3D' : 'Projet'}</h2></div><Settings2 size={16} /></div>{selectedPart ? <PartInspector part={selectedPart} project={project} /> : <ProjectInspector project={project} />}</aside></>}
      {activeTab === 'electronics' && <RobotElectronics project={project} />}
      {activeTab === 'code' && <RobotCode project={project} snapshot={simulation.snapshot} />}
      {activeTab === 'simulate' && <SimulationPanel project={project} simulation={simulation} />}
    </main>
    <footer className="robot-statusbar"><div><span className="status-dot" /><span>DOOM PROJECT v1</span><i /><span>{project.parts.length} pièces</span><span>{project.components.length} modules</span><span>{project.wires.length} fils</span></div><div><span>THREE.JS · R3F</span><i /><span>RAPIER · WEB WORKER</span><i /><span>MONACO · SANDBOX</span><i /><span className="tabular">{simulation.status.toUpperCase()}</span></div></footer>
    <input ref={projectInput} type="file" accept=".json,.robot.json" hidden onChange={(event) => void openProject(event.target.files?.[0])} />
    <input ref={modelInput} type="file" accept=".glb,.gltf,.stl,.svg" multiple hidden onChange={(event) => void importModels(event.target.files)} />
    {toast && <div className={`robot-toast ${toast.error ? 'is-error' : ''}`}>{toast.error ? <AlertTriangle size={15} /> : <Check size={15} />}<span>{toast.message}</span><button onClick={() => setToast(null)}><X size={13} /></button></div>}
  </div>;
}
