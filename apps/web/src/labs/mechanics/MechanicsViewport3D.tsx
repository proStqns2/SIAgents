import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { Line, OrbitControls } from '@react-three/drei';
import { Quaternion, Vector3 } from 'three';
import { useUiStore } from '../../store/ui-store';
import type { MechanicalSceneIR } from './schema';
import type { MechanicsSample, SimulationResult, Vec2 } from './engine/types';
import { atwoodGeometry, freeGroundHeight, inclinedGeometry, pivotConstraint, size3, springAnchor } from './engine/models/shared';

function Beam({ from, to, color = '#93A4B8', radius = 0.018 }: { from: Vec2; to: Vec2; color?: string; radius?: number }) {
  const transform = useMemo(() => {
    const start = new Vector3(from[0], from[1], 0);
    const end = new Vector3(to[0], to[1], 0);
    const direction = end.clone().sub(start);
    const length = Math.max(0.001, direction.length());
    const midpoint = start.clone().add(end).multiplyScalar(0.5);
    const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    return { length, midpoint, quaternion };
  }, [from, to]);
  return <mesh position={transform.midpoint} quaternion={transform.quaternion} castShadow>
    <cylinderGeometry args={[radius, radius, transform.length, 10]} />
    <meshStandardMaterial color={color} roughness={0.7} />
  </mesh>;
}

function Body3D({ scene, sample, light }: { scene: MechanicalSceneIR; sample: MechanicsSample; light: boolean }) {
  return <>{scene.bodies.map((body) => {
    const kinematics = sample.bodies[body.id];
    if (!kinematics) return null;
    const [width, height, depth] = size3(body.size);
    const position: [number, number, number] = [kinematics.position[0], kinematics.position[1], 0];
    return <mesh key={body.id} position={position} castShadow receiveShadow>
      {body.shape === 'sphere'
        ? <sphereGeometry args={[width / 2, 24, 16]} />
        : <boxGeometry args={[width, height, depth]} />}
      <meshStandardMaterial color={light ? '#47622A' : '#9BD3FF'} roughness={0.72} metalness={0.08} />
    </mesh>;
  })}</>;
}

export function MechanicsViewport3D({ scene, sample, simulation }: {
  scene: MechanicalSceneIR;
  sample: MechanicsSample;
  simulation: SimulationResult;
}) {
  const theme = useUiStore((state) => state.theme);
  const light = theme === 'blueprint' || theme === 'cathedral';
  const body = scene.bodies[0];
  const position = body ? sample.bodies[body.id]?.position : undefined;
  const pivot = pivotConstraint(scene);
  const trajectory = simulation.samples.filter((item) => item.t <= sample.t).map((item) => {
    const point = body ? item.bodies[body.id]?.position : undefined;
    return point ? [point[0], point[1], 0] as [number, number, number] : null;
  }).filter((point): point is [number, number, number] => point !== null);
  const inclined = scene.presetType === 'inclined_plane' ? inclinedGeometry(scene) : null;
  const atwood = scene.presetType === 'atwood_pulley' ? atwoodGeometry(scene) : null;
  const groundHeight = freeGroundHeight(scene);

  return <div className="mechanics-view-3d" data-testid="mechanics-view-3d">
    <Canvas shadows dpr={[1, 1.5]} camera={{ position: [0, 2, 7], fov: 45 }}>
      <color attach="background" args={[light ? '#EFE9D9' : '#0B0E14']} />
      <ambientLight intensity={light ? 0.9 : 0.65} />
      <directionalLight position={[4, 7, 5]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
      <OrbitControls makeDefault enableDamping enableZoom minDistance={2.5} maxDistance={18} />
      <gridHelper args={[12, 24, light ? '#47622A' : '#3B82F6', light ? '#A99B82' : '#334155']} position={[0, groundHeight - 0.02, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundHeight - 0.03, 0]} receiveShadow>
        <planeGeometry args={[12, 12]} />
        <meshStandardMaterial color={light ? '#E5DCC9' : '#111827'} roughness={0.95} />
      </mesh>
      {inclined ? <mesh position={[inclined.center[0], inclined.center[1], 0]} rotation={[0, 0, -inclined.angleRad]} castShadow receiveShadow>
        <boxGeometry args={[scene.surfaces[0]?.length ?? 4, 0.08, 1.2]} />
        <meshStandardMaterial color={light ? '#A99B82' : '#64748B'} roughness={0.85} />
      </mesh> : null}
      {scene.presetType === 'spring_mass_damper' && position ? <Beam from={springAnchor(scene)} to={position} color="#3B82F6" radius={0.025} /> : null}
      {scene.presetType === 'pendulum' && position ? <Beam from={pivot?.anchor ?? [0, 1.5]} to={position} /> : null}
      {atwood ? <mesh position={[atwood.centerX, atwood.centerY, 0]} castShadow>
        <torusGeometry args={[atwood.radius, 0.035, 10, 36]} />
        <meshStandardMaterial color="#3B82F6" roughness={0.5} metalness={0.25} />
      </mesh> : null}
      {trajectory.length > 1 && (scene.presetType === 'projectile' || scene.presetType === 'custom') ? <Line points={trajectory} color="#3B82F6" lineWidth={1.5} /> : null}
      <Body3D scene={scene} sample={sample} light={light} />
    </Canvas>
    <p className="mechanics-view-hint">Glisser pour orbiter · molette pour zoomer · ombres et materials PBR locales</p>
  </div>;
}
