import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { GizmoHelper, GizmoViewcube, Grid, OrbitControls, TransformControls } from '@react-three/drei';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WebGLBoundary } from '../../components/WebGLBoundary';
import { Robot2DFallback } from './Robot2DFallback';
import {
  Box3,
  CylinderGeometry,
  Group,
  Quaternion,
  Vector3,
} from 'three';
import { useRobotStore } from './robot-store';
import { disposeObject, geometryForPart, loadImportedObject, materialForPart } from './robot-geometry';
import type { PhysicsSnapshot, RobotPart, RobotProject, TransformTool, Vec3 } from './robot-types';

interface ViewportProps {
  project: RobotProject;
  snapshot: PhysicsSnapshot | null;
  running: boolean;
}

function ImportedContent({ part, project }: { part: RobotPart; project: RobotProject }) {
  const [object, setObject] = useState<Group | null>(null);
  useEffect(() => {
    let disposed = false;
    let loaded: Group | null = null;
    setObject(null);
    if (part.shape !== 'imported' || !part.assetId) return;
    void loadImportedObject(part, project).then((group) => {
      if (disposed) { disposeObject(group); return; }
      loaded = group;
      setObject(group);
    }).catch(() => setObject(null));
    return () => {
      disposed = true;
      if (loaded) disposeObject(loaded);
    };
  }, [part, project]);
  if (object) return <primitive object={object} />;
  return <mesh><boxGeometry args={part.dimensions} /><meshStandardMaterial color={part.color} wireframe /></mesh>;
}

function PartNode({ part, project, snapshot, selected, transformTool, onSelect, onTransform }: {
  part: RobotPart;
  project: RobotProject;
  snapshot: PhysicsSnapshot | null;
  selected: boolean;
  transformTool: TransformTool;
  onSelect: (id: string) => void;
  onTransform: (id: string, position: Vec3, rotation: Vec3, dimensions: Vec3) => void;
}) {
  const group = useRef<Group>(null!);
  const snap = useRobotStore((state) => state.snap);
  const rotationSnap = useRobotStore((state) => state.rotationSnap);
  const geometry = useMemo(() => part.shape === 'imported' ? null : geometryForPart(part), [part]);
  const material = useMemo(() => materialForPart(part), [part.color, part.material, part.shape]);
  useEffect(() => () => { geometry?.dispose(); material.dispose(); }, [geometry, material]);
  const simulated = snapshot?.parts.find((item) => item.id === part.id);
  const position = (simulated?.position ?? part.position) as Vec3;
  const rotation = (simulated?.rotation ?? part.rotation) as Vec3;
  const select = (event: ThreeEvent<MouseEvent>): void => { event.stopPropagation(); onSelect(part.id); };
  const commitTransform = (): void => {
    if (!group.current || simulated) return;
    const nextPosition = group.current.position.toArray() as Vec3;
    const nextRotation = [group.current.rotation.x, group.current.rotation.y, group.current.rotation.z] as Vec3;
    const scale = group.current.scale;
    const nextDimensions = [part.dimensions[0] * scale.x, part.dimensions[1] * scale.y, part.dimensions[2] * scale.z] as Vec3;
    onTransform(part.id, nextPosition, nextRotation, nextDimensions);
    group.current.scale.set(1, 1, 1);
  };
  return (
    <>
      <group ref={group} position={position} rotation={rotation} onClick={select}>
        {part.shape === 'imported' ? <ImportedContent part={part} project={project} /> : <mesh geometry={geometry!} material={material} castShadow receiveShadow />}
      </group>
      {selected && !simulated && (
        <TransformControls
          object={group}
          mode={transformTool === 'move' ? 'translate' : transformTool}
          translationSnap={snap ? 0.1 : null}
          rotationSnap={rotationSnap ? Math.PI / 12 : null}
          onMouseUp={commitTransform}
        />
      )}
    </>
  );
}

function CollisionOverlay({ part }: { part: RobotPart }) {
  const geometry = useMemo(() => part.collider === 'cylinder'
    ? new CylinderGeometry(Math.min(part.dimensions[0], part.dimensions[2]) / 2, Math.min(part.dimensions[0], part.dimensions[2]) / 2, part.dimensions[1], 24)
    : null, [part]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return (
    <group position={part.position} rotation={part.rotation}>
      {part.collider === 'cylinder' ? <mesh geometry={geometry!}><meshBasicMaterial color="#55d6be" wireframe transparent opacity={0.55} /></mesh> : <mesh><boxGeometry args={part.dimensions} /><meshBasicMaterial color="#55d6be" wireframe transparent opacity={0.55} /></mesh>}
    </group>
  );
}

function Terrain({ project }: { project: RobotProject }) {
  if (project.terrain === 'flat') return null;
  const boxes = project.terrain === 'obstacles'
    ? [
        { position: [3.2, 0.55, 0] as Vec3, dimensions: [0.35, 1.1, 2.4] as Vec3, rotation: [0, 0, 0] as Vec3 },
        { position: [-2.5, 0.35, 2.1] as Vec3, dimensions: [1.2, 0.7, 0.8] as Vec3, rotation: [0, 0, 0] as Vec3 },
        { position: [1.5, 0.25, -2.4] as Vec3, dimensions: [1.8, 0.5, 0.5] as Vec3, rotation: [0, 0, 0] as Vec3 },
      ]
    : [
        { position: [3.4, 0.45, 0] as Vec3, dimensions: [3.2, 0.18, 2.8] as Vec3, rotation: [0, 0, -0.28] as Vec3 },
        { position: [5.5, 0.12, 0] as Vec3, dimensions: [1.5, 0.24, 2.8] as Vec3, rotation: [0, 0, 0] as Vec3 },
      ];
  return <>{boxes.map((box, index) => <mesh key={index} position={box.position} rotation={box.rotation} castShadow receiveShadow><boxGeometry args={box.dimensions} /><meshStandardMaterial color="#26313b" metalness={0.25} roughness={0.7} /></mesh>)}</>;
}

function RaycastLines({ snapshot }: { snapshot: PhysicsSnapshot | null }) {
  if (!snapshot) return null;
  return <>{snapshot.raycasts.map((ray, index) => {
    const end: Vec3 = [ray.origin[0] + ray.direction[0] * ray.distance, ray.origin[1] + ray.direction[1] * ray.distance, ray.origin[2] + ray.direction[2] * ray.distance];
    const midpoint: Vec3 = [(ray.origin[0] + end[0]) / 2, (ray.origin[1] + end[1]) / 2, (ray.origin[2] + end[2]) / 2];
    const length = Math.hypot(end[0] - ray.origin[0], end[1] - ray.origin[1], end[2] - ray.origin[2]);
    const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...ray.direction).normalize());
    return <mesh key={index} position={midpoint} quaternion={quaternion}><cylinderGeometry args={[0.012, 0.012, Math.max(0.001, length), 6]} /><meshBasicMaterial color="#65f4d2" /></mesh>;
  })}</>;
}

function CameraRig({ project, viewRequest, frameRequest }: { project: RobotProject; viewRequest: { view: 'front' | 'right' | 'top'; sequence: number } | null; frameRequest: number }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as { target: Vector3; update: () => void } | null;
  useEffect(() => {
    const target = new Vector3(0, 0.5, 0);
    if (project.parts.length) {
      const box = new Box3();
      project.parts.forEach((part) => box.expandByPoint(new Vector3(...part.position)));
      box.getCenter(target);
    }
    if (frameRequest > 0) {
      camera.position.set(target.x + 4, target.y + 3, target.z + 5);
    }
    if (viewRequest) {
      if (viewRequest.view === 'front') camera.position.set(target.x, target.y + 0.5, target.z + 5);
      if (viewRequest.view === 'right') camera.position.set(target.x + 5, target.y + 0.5, target.z);
      if (viewRequest.view === 'top') camera.position.set(target.x, target.y + 6, target.z + 0.01);
    }
    camera.lookAt(target);
    if (controls) { controls.target.copy(target); controls.update(); }
  }, [camera, controls, frameRequest, viewRequest, project.parts]);
  return null;
}

function Scene({ project, snapshot, running }: ViewportProps) {
  const selectedPartId = useRobotStore((state) => state.selectedPartId);
  const transformTool = useRobotStore((state) => state.transformTool);
  const showColliders = useRobotStore((state) => state.project.showColliders);
  const showRaycasts = useRobotStore((state) => state.project.showRaycasts);
  const viewRequest = useRobotStore((state) => state.viewRequest);
  const frameRequest = useRobotStore((state) => state.frameRequest);
  const grid = useRobotStore((state) => state.grid);
  const axes = useRobotStore((state) => state.axes);
  const selectPart = useRobotStore((state) => state.selectPart);
  const updatePart = useRobotStore((state) => state.updatePart);
  return (
    <>
      <color attach="background" args={['#05080d']} />
      <fog attach="fog" args={['#05080d', 12, 35]} />
      <ambientLight intensity={0.65} />
      <directionalLight position={[4, 8, 5]} intensity={2.4} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-4, 3, -5]} intensity={0.7} color="#7db7d9" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#080d13" roughness={0.92} metalness={0.08} />
      </mesh>
      {axes && <axesHelper args={[2]} position={[0, 0.012, 0]} />}
      {grid && <Grid position={[0, 0.002, 0]} args={[40, 40]} cellSize={0.5} cellThickness={0.45} cellColor="#26313b" sectionSize={2} sectionThickness={0.7} sectionColor="#3b5364" fadeDistance={30} fadeStrength={1} infiniteGrid />}
      <Terrain project={project} />
      {project.parts.map((part) => <PartNode key={part.id} part={part} project={project} snapshot={snapshot} selected={selectedPartId === part.id} transformTool={transformTool} onSelect={selectPart} onTransform={(id, position, rotation, dimensions) => updatePart(id, { position, rotation, dimensions })} />)}
      {showColliders && project.parts.map((part) => <CollisionOverlay key={`collider-${part.id}`} part={part} />)}
      {showRaycasts && <RaycastLines snapshot={snapshot} />}
      <CameraRig project={project} viewRequest={viewRequest} frameRequest={frameRequest} />
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={0.5} maxDistance={60} />
      <GizmoHelper alignment="bottom-right" margin={[70, 70]}><GizmoViewcube /></GizmoHelper>
      {running && <mesh position={[0, 0.01, 0]} visible={false} />}
    </>
  );
}

export function RobotViewport({ project, snapshot, running }: ViewportProps) {
  const projection = useRobotStore((state) => state.projection);
  const [contextLost, setContextLost] = useState(false);
  const [renderKey, setRenderKey] = useState(0);
  const contextCanvas = useRef<HTMLCanvasElement | null>(null);
  const handleContextLost = useCallback((event: Event) => {
    event.preventDefault();
    setContextLost(true);
  }, []);

  useEffect(() => () => {
    contextCanvas.current?.removeEventListener('webglcontextlost', handleContextLost);
    contextCanvas.current = null;
  }, [handleContextLost]);

  const retryWebGL = useCallback((boundaryRetry: () => void) => {
    setContextLost(false);
    setRenderKey((value) => value + 1);
    boundaryRetry();
  }, []);
  const fallback = (reason: string, boundaryRetry: () => void) => <Robot2DFallback
    project={project}
    snapshot={snapshot}
    reason={reason}
    onRetry={() => retryWebGL(boundaryRetry)}
  />;

  return (
    <div className="robot-viewport" aria-label="Viewport 3D du robot">
      {contextLost
        ? fallback('Le contexte WebGL a été perdu. Le rendu 3D est suspendu, pas simulé.', () => undefined)
        : <WebGLBoundary fallback={fallback}>
          <Canvas
            key={renderKey}
            shadows
            dpr={[1, 2]}
            camera={{ position: [4, 3, 5], fov: 45, near: 0.01, far: 1000 }}
            orthographic={projection === 'ortho'}
            onPointerMissed={() => useRobotStore.getState().selectPart(null)}
            onCreated={({ gl }) => {
              const canvas = gl.domElement;
              if (contextCanvas.current) contextCanvas.current.removeEventListener('webglcontextlost', handleContextLost);
              contextCanvas.current = canvas;
              canvas.addEventListener('webglcontextlost', handleContextLost);
            }}
          >
            <Suspense fallback={null}><Scene project={project} snapshot={snapshot} running={running} /></Suspense>
          </Canvas>
        </WebGLBoundary>}
      {!contextLost && <div className="viewport-hint">Glisser pour orbiter · clic pour sélectionner · gizmo pour transformer</div>}
    </div>
  );
}
