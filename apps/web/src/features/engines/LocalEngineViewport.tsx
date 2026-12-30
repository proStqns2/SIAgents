import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { GizmoHelper, GizmoViewcube, Grid, OrbitControls, TransformControls } from '@react-three/drei';
import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import {
  Box,
  Circle,
  Download,
  Maximize2,
  Move,
  RotateCw,
  Scale,
  Upload,
} from 'lucide-react';

export type LocalEngineShape = 'cube' | 'sphere' | 'cylinder' | 'imported';
export type LocalEngineTool = 'move' | 'rotate' | 'scale';
export type LocalEngineVector = [number, number, number];
export interface LocalEngineAsset {
  dataUrl: string;
  format: 'glb' | 'gltf' | 'obj' | 'stl';
}
export interface LocalEngineObject {
  id: string;
  name: string;
  shape: LocalEngineShape;
  position: LocalEngineVector;
  rotation: LocalEngineVector;
  scale: LocalEngineVector;
  color: string;
  visible: boolean;
  asset?: LocalEngineAsset;
}

interface LocalEngineViewportProps {
  objects: LocalEngineObject[];
  selectedId: string | null;
  tool: LocalEngineTool;
  label: string;
  onToolChange: (tool: LocalEngineTool) => void;
  onSelect: (id: string | null) => void;
  onAdd: (shape: LocalEngineShape, asset?: LocalEngineAsset) => void;
  onUpdate: (id: string, patch: Partial<LocalEngineObject>) => void;
  onImported?: (file: File) => void;
  onLog?: (message: string, kind?: 'info' | 'error' | 'success') => void;
}

function disposeObject(object: Object3D | null): void {
  if (!object) return;
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => material.dispose());
  });
}

function ImportedModel({ asset, onLog }: { asset: LocalEngineAsset; onLog?: (message: string, kind?: 'info' | 'error' | 'success') => void }) {
  const [object, setObject] = useState<Group | null>(null);
  useEffect(() => {
    let cancelled = false;
    let loaded: Group | null = null;
    setObject(null);
    const load = async () => {
      try {
        if (asset.format === 'glb' || asset.format === 'gltf') {
          const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
          loaded = (await new GLTFLoader().loadAsync(asset.dataUrl)).scene;
        } else if (asset.format === 'obj') {
          const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
          loaded = await new OBJLoader().loadAsync(asset.dataUrl);
        } else {
          const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
          const geometry = await new STLLoader().loadAsync(asset.dataUrl);
          loaded = new Group();
          loaded.add(new Mesh(geometry, new MeshStandardMaterial({ color: '#9bd3ff', metalness: 0.35, roughness: 0.4 })));
        }
        if (cancelled) {
          disposeObject(loaded);
          return;
        }
        setObject(loaded);
        onLog?.(`Modèle ${asset.format.toUpperCase()} chargé dans le viewport local.`, 'success');
      } catch (error) {
        if (!cancelled) onLog?.(`Import ${asset.format.toUpperCase()} impossible : ${error instanceof Error ? error.message : 'fichier illisible'}.`, 'error');
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (loaded) disposeObject(loaded);
    };
  }, [asset, onLog]);
  return object ? <primitive object={object} /> : null;
}

function SceneObject({ object, onSelect, onLog }: {
  object: LocalEngineObject;
  onSelect: (id: string) => void;
  onLog?: (message: string, kind?: 'info' | 'error' | 'success') => void;
}) {
  const group = useRef<Group>(null!);
  const geometry = useMemo<BufferGeometry | null>(() => {
    if (object.shape === 'cube') return new BoxGeometry();
    if (object.shape === 'sphere') return new SphereGeometry(0.65, 32, 24);
    if (object.shape === 'cylinder') return new CylinderGeometry(0.55, 0.55, 1.1, 32);
    return null;
  }, [object.shape]);
  const material = useMemo<Material | null>(() => {
    if (object.shape === 'imported') return null;
    return new MeshStandardMaterial({ color: object.color, metalness: 0.35, roughness: 0.4 });
  }, [object.color, object.shape]);
  useEffect(() => () => {
    geometry?.dispose();
    material?.dispose();
  }, [geometry, material]);
  const select = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(object.id);
  };
  return <group ref={group} name={`local-engine-object-${object.id}`} position={object.position} rotation={object.rotation} scale={object.scale} visible={object.visible} onClick={select}>
    {object.shape === 'imported' && object.asset
      ? <ImportedModel asset={object.asset} onLog={onLog} />
      : geometry && material ? <mesh geometry={geometry} material={material} castShadow receiveShadow /> : null}
  </group>;
}

function SelectedTransform({ objects, selectedId, tool, onUpdate }: {
  objects: LocalEngineObject[];
  selectedId: string | null;
  tool: LocalEngineTool;
  onUpdate: (id: string, patch: Partial<LocalEngineObject>) => void;
}) {
  const scene = useThree((state) => state.scene);
  const [target, setTarget] = useState<Group | null>(null);
  useEffect(() => {
    if (!selectedId) { setTarget(null); return; }
    setTarget(scene.getObjectByName(`local-engine-object-${selectedId}`) as Group | null);
  }, [scene, selectedId, objects]);
  if (!target || !selectedId) return null;
  const commitTransform = () => {
    onUpdate(selectedId, {
      position: target.position.toArray() as LocalEngineVector,
      rotation: [target.rotation.x, target.rotation.y, target.rotation.z],
      scale: target.scale.toArray() as LocalEngineVector,
    });
  };
  return <TransformControls object={target} mode={tool === 'move' ? 'translate' : tool} onMouseUp={commitTransform} />;
}

function CameraRig({ objectsRef, view, frame }: {
  objectsRef: MutableRefObject<LocalEngineObject[]>;
  view: { view: 'front' | 'top'; sequence: number } | null;
  frame: number;
}) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as { target: Vector3; update: () => void } | null;
  useEffect(() => {
    const target = new Vector3(0, 0.5, 0);
    const box = new Box3();
    objectsRef.current.forEach((object) => box.expandByPoint(new Vector3(...object.position)));
    if (!box.isEmpty()) box.getCenter(target);
    if (frame > 0) camera.position.set(target.x + 4, target.y + 3, target.z + 5);
    if (view?.view === 'front') camera.position.set(target.x, target.y + 0.5, target.z + 5);
    if (view?.view === 'top') camera.position.set(target.x, target.y + 6, target.z + 0.01);
    camera.lookAt(target);
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  }, [camera, controls, frame, view]);
  return null;
}

function ContentBridge({ contentRef }: { contentRef: MutableRefObject<Group | null> }) {
  const scene = useThree((state) => state.scene);
  useEffect(() => {
    contentRef.current = scene.getObjectByName('local-engine-content') as Group | null;
  }, [contentRef, scene]);
  return null;
}

function Scene({ objects, selectedId, tool, objectsRef, contentRef, view, frame, onSelect, onUpdate, onLog }: {
  objects: LocalEngineObject[];
  selectedId: string | null;
  tool: LocalEngineTool;
  objectsRef: MutableRefObject<LocalEngineObject[]>;
  contentRef: MutableRefObject<Group | null>;
  view: { view: 'front' | 'top'; sequence: number } | null;
  frame: number;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<LocalEngineObject>) => void;
  onLog?: (message: string, kind?: 'info' | 'error' | 'success') => void;
}) {
  return <>
    <color attach="background" args={['#030406']} />
    <fog attach="fog" args={['#030406', 12, 35]} />
    <ambientLight intensity={0.7} />
    <directionalLight position={[4, 8, 5]} intensity={2.4} castShadow shadow-mapSize={[1024, 1024]} />
    <directionalLight position={[-4, 3, -5]} intensity={0.7} color="#7db7d9" />
    <Grid position={[0, -0.01, 0]} args={[40, 40]} cellSize={0.5} cellThickness={0.45} cellColor="#26313b" sectionSize={2} sectionThickness={0.7} sectionColor="#3b5364" fadeDistance={30} infiniteGrid />
    <axesHelper args={[1.5]} position={[0, 0.005, 0]} />
    <group name="local-engine-content">
      {objects.map((object) => <SceneObject key={object.id} object={object} onSelect={onSelect} onLog={onLog} />)}
    </group>
    <SelectedTransform objects={objects} selectedId={selectedId} tool={tool} onUpdate={onUpdate} />
    <CameraRig objectsRef={objectsRef} view={view} frame={frame} />
    <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={0.5} maxDistance={60} />
    <GizmoHelper alignment="bottom-right" margin={[70, 70]}><GizmoViewcube /></GizmoHelper>
    <ContentBridge contentRef={contentRef} />
  </>;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Lecture impossible : ${file.name}`));
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error(`Lecture impossible : ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function LocalEngineViewport({
  objects,
  selectedId,
  tool,
  label,
  onToolChange,
  onSelect,
  onAdd,
  onUpdate,
  onImported,
  onLog,
}: LocalEngineViewportProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectsRef = useRef(objects);
  const contentRef = useRef<Group | null>(null);
  const [view, setView] = useState<{ view: 'front' | 'top'; sequence: number } | null>(null);
  const [frame, setFrame] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  objectsRef.current = objects;

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const format = file.name.split('.').at(-1)?.toLowerCase();
    if (!format || !['glb', 'gltf', 'obj', 'stl'].includes(format)) {
      setError('Format non pris en charge. Utilisez GLB, GLTF, OBJ ou STL.');
      return;
    }
    setError(null);
    try {
      const dataUrl = await readAsDataUrl(file);
      onAdd('imported', { dataUrl, format: format as LocalEngineAsset['format'] });
      onImported?.(file);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Import impossible.';
      setError(message);
      onLog?.(message, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const exportGlb = async () => {
    if (!contentRef.current || !objects.length) {
      setError('Ajoutez au moins un objet avant l’export GLB.');
      return;
    }
    setExporting(true);
    setError(null);
    try {
      const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
      const data = await new GLTFExporter().parseAsync(contentRef.current, { binary: true, onlyVisible: true });
      if (!(data instanceof ArrayBuffer)) throw new Error('L’export GLB binaire est invalide.');
      const url = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'atelier'}-scene.glb`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onLog?.(`Scène locale exportée en GLB (${objects.length} objet(s)).`, 'success');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Export GLB impossible.';
      setError(message);
      onLog?.(message, 'error');
    } finally {
      setExporting(false);
    }
  };

  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await outerRef.current?.requestFullscreen();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Plein écran indisponible.');
    }
  };

  return <div ref={outerRef} className="local-engine-viewport">
    <div className="local-engine-toolbar">
      <div className="local-engine-tool-group" aria-label="Ajouter une primitive">
        <button type="button" onClick={() => onAdd('cube')} title="Ajouter un cube"><Box size={13} />Cube</button>
        <button type="button" onClick={() => onAdd('sphere')} title="Ajouter une sphère"><Circle size={13} />Sphère</button>
        <button type="button" onClick={() => onAdd('cylinder')} title="Ajouter un cylindre"><Box size={13} />Cylindre</button>
      </div>
      <div className="local-engine-tool-group">
        <button type="button" onClick={() => fileInputRef.current?.click()}><Upload size={13} />Importer</button>
        <input ref={fileInputRef} className="sr-only" type="file" accept=".glb,.gltf,.obj,.stl" onChange={(event) => void importFile(event.target.files?.[0])} />
        <button type="button" disabled={exporting || !objects.length} onClick={() => void exportGlb()}><Download size={13} />{exporting ? 'Export…' : 'GLB'}</button>
      </div>
      <div className="local-engine-tool-group" aria-label="Outil de transformation">
        {([{ id: 'move', label: 'Déplacer', icon: Move }, { id: 'rotate', label: 'Pivoter', icon: RotateCw }, { id: 'scale', label: 'Échelle', icon: Scale }] as const).map(({ id, label: toolLabel, icon: Icon }) => <button type="button" key={id} className={tool === id ? 'is-active' : ''} onClick={() => onToolChange(id)} title={toolLabel}><Icon size={13} />{toolLabel}</button>)}
      </div>
      <div className="local-engine-tool-group">
        <button type="button" onClick={() => setView((current) => ({ view: 'front', sequence: (current?.sequence ?? 0) + 1 }))}>Front</button>
        <button type="button" onClick={() => setView((current) => ({ view: 'top', sequence: (current?.sequence ?? 0) + 1 }))}>Dessus</button>
        <button type="button" onClick={() => setFrame((current) => current + 1)} title="Cadrer la scène">Cadrer</button>
        <button type="button" onClick={() => void fullscreen()} title="Plein écran"><Maximize2 size={13} /></button>
      </div>
    </div>
    <div className="local-engine-canvas" data-testid="local-engine-viewport">
      <Canvas shadows dpr={[1, 1.5]} camera={{ position: [4, 3, 5], fov: 45, near: 0.01, far: 1000 }} onPointerMissed={() => onSelect(null)}>
        <Suspense fallback={null}><Scene objects={objects} selectedId={selectedId} tool={tool} objectsRef={objectsRef} contentRef={contentRef} view={view} frame={frame} onSelect={onSelect} onUpdate={onUpdate} onLog={onLog} /></Suspense>
      </Canvas>
      {!objects.length && <div className="local-engine-empty"><strong>Scène locale vierge</strong><p>Ajoutez une primitive ou importez un modèle pour commencer.</p></div>}
      <div className="local-engine-hint">Three.js local · glisser pour orbiter · gizmo pour transformer</div>
    </div>
    {error && <div className="local-engine-error" role="alert">{error}<button type="button" onClick={() => setError(null)} aria-label="Fermer l’erreur">×</button></div>}
  </div>;
}
