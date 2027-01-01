import { Component, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei';
import { Plane, Vector3 } from 'three';
import type { MechGeometry } from './geometry';
import type { MechMaterial } from './materials';
import { useUiStore } from '../../store/ui-store';

interface WebGLBoundaryProps { children: ReactNode }
interface WebGLBoundaryState { error: Error | null }

class WebGLBoundary extends Component<WebGLBoundaryProps, WebGLBoundaryState> {
  override state: WebGLBoundaryState = { error: null };
  static getDerivedStateFromError(error: Error): WebGLBoundaryState { return { error }; }
  override render() {
    if (this.state.error) {
      return <div className="mech-webgl-error" role="alert"><strong>WebGL ne peut pas démarrer.</strong><p>{this.state.error.message}</p><button type="button" className="mech-button" onClick={() => this.setState({ error: null })}>Réessayer</button></div>;
    }
    return this.props.children;
  }
}

function CameraRig({ resetKey, radius }: { resetKey: number; radius: number }) {
  const { camera } = useThree();
  useEffect(() => {
    const distance = Math.max(35, radius * 3.2);
    camera.position.set(distance, distance * 0.82, distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, resetKey, radius]);
  return null;
}

interface MechViewportProps {
  geometry: MechGeometry | null;
  material: MechMaterial;
  wireframe: boolean;
  clipping: boolean;
  grid: boolean;
  shadows: boolean;
  resetCameraKey: number;
}

function MechScene({ geometry, material, wireframe, clipping, grid, shadows, resetCameraKey }: MechViewportProps & { geometry: MechGeometry }) {
  const radius = geometry.geometry.boundingSphere?.radius ?? 50;
  const floorY = geometry.geometry.boundingBox?.min.z ?? -radius * 0.5;
  const clipPlane = useMemo(() => new Plane(new Vector3(0, 0, -1), 0), []);
  const theme = useUiStore((state) => state.theme);
  const blueprint = theme === 'blueprint' || theme === 'cathedral';
  const hasVertexColors = Boolean(geometry.geometry.getAttribute('color'));
  return (
    <Canvas
      shadows={shadows ? 'soft' : false}
      camera={{ position: [100, 82, 100], fov: 42, near: 0.1, far: 5000 }}
      gl={{ antialias: true, localClippingEnabled: true }}
      onCreated={({ gl }) => { gl.localClippingEnabled = true; }}
    >
      <color attach="background" args={[blueprint ? '#e4edf4' : '#080b11']} />
      <ambientLight intensity={blueprint ? 1.05 : 0.65} />
      <hemisphereLight args={['#d9edff', '#172033', 0.65]} />
      <directionalLight
        position={[120, 180, 100]}
        intensity={2.1}
        castShadow={shadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-far={1000}
      />
      <CameraRig resetKey={resetCameraKey} radius={radius} />
      <mesh
        geometry={geometry.geometry}
        rotation={[-Math.PI / 2, 0, 0]}
        castShadow={shadows}
        receiveShadow={shadows}
      >
        <meshStandardMaterial
          color={hasVertexColors ? '#ffffff' : material.color}
          vertexColors={hasVertexColors}
          metalness={material.metalness}
          roughness={material.roughness}
          wireframe={wireframe}
          clippingPlanes={clipping ? [clipPlane] : []}
          clipShadows={clipping}
        />
      </mesh>
      {grid ? <Grid
        position={[0, floorY - 0.05, 0]}
        cellSize={10}
        cellThickness={0.55}
        cellColor={blueprint ? '#9fb3c8' : '#35465a'}
        sectionSize={50}
        sectionThickness={1}
        sectionColor={blueprint ? '#52738f' : '#6c8ca8'}
        fadeDistance={Math.max(300, radius * 8)}
        fadeStrength={1}
        infiniteGrid
        followCamera={false}
      /> : null}
      <axesHelper args={[Math.max(25, radius * 0.8)]} />
      {shadows ? <ContactShadows position={[0, floorY - 0.1, 0]} opacity={0.38} scale={Math.max(100, radius * 4)} blur={2.8} far={Math.max(80, radius * 2)} resolution={256} color="#000000" /> : null}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={5} maxDistance={Math.max(1000, radius * 20)} />
    </Canvas>
  );
}

export function MechViewport(props: MechViewportProps) {
  if (!props.geometry) {
    return <div className="mech-viewport-empty"><span className="mech-empty-cube">◇</span><strong>Aucun maillage actif</strong><p>Sélectionnez un preset ou générez une proposition OpenSCAD, puis acceptez-la pour la compiler.</p></div>;
  }
  return (
    <WebGLBoundary>
      <Suspense fallback={<div className="mech-viewport-loading">Chargement du viewport 3D…</div>}>
        <MechScene {...props} geometry={props.geometry} />
      </Suspense>
    </WebGLBoundary>
  );
}
