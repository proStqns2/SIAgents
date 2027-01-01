import { forwardRef, useId, useMemo } from 'react';
import type { MechanicalSceneIR } from './schema';
import type { ForceVector, MechanicsSample, SimulationResult, Vec2 } from './engine/types';
import { computeForceVectors } from './engine/models/forces';
import { atwoodGeometry, freeGroundHeight, inclinedGeometry, pivotConstraint, size3, springAnchor, springConstraint } from './engine/models/shared';

export interface MechanicsVectorVisibility {
  P: boolean;
  RN: boolean;
  f: boolean;
  T: boolean;
  v: boolean;
  a: boolean;
  axes: boolean;
  external: boolean;
}

interface Scene2DProps {
  scene: MechanicalSceneIR;
  sample: MechanicsSample;
  simulation: SimulationResult;
  visibility: MechanicsVectorVisibility;
}

const COLORS: Record<ForceVector['color'], string> = {
  weight: '#F59E0B',
  normal: '#3B82F6',
  friction: '#EF4444',
  tension: '#8B5CF6',
  velocity: '#10B981',
  acceleration: '#EC4899',
  external: '#F59E0B',
};

function add(a: Vec2, b: Vec2, scalar = 1): Vec2 {
  return [a[0] + b[0] * scalar, a[1] + b[1] * scalar];
}

function pathFrom(points: Vec2[], project: (point: Vec2) => Vec2): string {
  return points.map((point, index) => {
    const [x, y] = project(point);
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
}

function springPath(anchor: Vec2, end: Vec2, project: (point: Vec2) => Vec2): string {
  const a = project(anchor);
  const b = project(end);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / length;
  const ny = dx / length;
  const points: string[] = [];
  const coils = 11;
  for (let index = 0; index <= 44; index += 1) {
    const amount = index / 44;
    const envelope = index === 0 || index === 44 ? 0 : 1;
    const offset = Math.sin(amount * coils * Math.PI * 2) * 8 * envelope;
    points.push(`${(a[0] + dx * amount + nx * offset).toFixed(2)},${(a[1] + dy * amount + ny * offset).toFixed(2)}`);
  }
  return points.join(' ');
}

function VectorArrow({ force, project, visible }: {
  force: ForceVector;
  project: (point: Vec2) => Vec2;
  visible: boolean;
}) {
  if (!visible) return null;
  const magnitude = Math.hypot(force.vector[0], force.vector[1]);
  if (magnitude < 1e-5) return null;
  const isForce = !['velocity', 'acceleration'].includes(force.color);
  const scale = force.color === 'velocity' ? 0.08 : force.color === 'acceleration' ? 0.04 : isForce ? 0.055 : 0.05;
  const start = project(force.from);
  const end = project(add(force.from, force.vector, scale));
  const labelX = end[0] + (end[0] >= start[0] ? 5 : -5);
  const labelY = end[1] - 5;
  return <g data-force={force.id} className="mechanics-vector">
    <line x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} stroke={COLORS[force.color]} strokeWidth={1.8} markerEnd={`url(#arrow-${force.color})`} />
    <text x={labelX} y={labelY} fill={COLORS[force.color]} fontSize={11} textAnchor={end[0] >= start[0] ? 'start' : 'end'}>{force.label}</text>
  </g>;
}

function BodyShape({ scene, sample, project }: { scene: MechanicalSceneIR; sample: MechanicsSample; project: (point: Vec2) => Vec2 }) {
  const body = scene.bodies[0];
  const kinematics = body ? sample.bodies[body.id] : undefined;
  if (!body || !kinematics) return null;
  const [width, height] = size3(body.size);
  const center = project(kinematics.position);
  const scale = Math.abs(project([1, 0])[0] - project([0, 0])[0]);
  if (body.shape === 'sphere') {
    return <g data-body={body.id}>
      <circle cx={center[0]} cy={center[1]} r={Math.max(5, width * scale / 2)} fill="var(--mechanics-body)" stroke="var(--accent)" strokeWidth={2} />
      <text x={center[0]} y={center[1] + 4} textAnchor="middle" fill="var(--text-primary)" fontSize={12} fontWeight={700}>{body.label}</text>
    </g>;
  }
  const angle = scene.presetType === 'inclined_plane' ? -(scene.surfaces[0]?.angleDeg ?? 0) : 0;
  return <g data-body={body.id} transform={`translate(${center[0]} ${center[1]}) rotate(${angle})`}>
    <rect x={-width * scale / 2} y={-height * scale / 2} width={width * scale} height={height * scale} rx={3} fill="var(--mechanics-body)" stroke="var(--accent)" strokeWidth={2} />
    <text x={0} y={4} textAnchor="middle" fill="var(--text-primary)" fontSize={12} fontWeight={700}>{body.label}</text>
  </g>;
}

export const Scene2D = forwardRef<SVGSVGElement, Scene2DProps>(function Scene2D({ scene, sample, simulation, visibility }, ref) {
  const id = useId().replaceAll(':', '');
  const cameraTime = Math.floor(sample.t * 10) / 10;
  const projection = useMemo(() => {
    const points: Vec2[] = [[0, 0]];
    for (const item of simulation.samples) {
      if (item.t > Math.max(cameraTime, 0.25)) continue;
      for (const body of Object.values(item.bodies)) points.push(body.position);
    }
    if (scene.presetType === 'projectile' || scene.presetType === 'custom') points.push([0, freeGroundHeight(scene)]);
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    let minX = Math.min(...xs) - 0.8;
    let maxX = Math.max(...xs) + 0.8;
    let minY = Math.min(...ys) - 0.8;
    let maxY = Math.max(...ys) + 0.8;
    if (scene.presetType === 'inclined_plane') {
      const geometry = inclinedGeometry(scene);
      minX = Math.min(minX, geometry.start[0], geometry.end[0]); maxX = Math.max(maxX, geometry.start[0], geometry.end[0]);
      minY = Math.min(minY, geometry.start[1], geometry.end[1]); maxY = Math.max(maxY, geometry.start[1], geometry.end[1]);
    }
    const width = Math.max(3, maxX - minX);
    const height = Math.max(3, maxY - minY);
    const scale = Math.max(24, Math.min(85, Math.min(690 / width, 390 / height)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    return (point: Vec2): Vec2 => [400 + (point[0] - centerX) * scale, 250 - (point[1] - centerY) * scale];
  }, [scene, simulation, cameraTime]);
  const project = projection;
  const forces = computeForceVectors(scene, sample);
  const visible = (force: ForceVector): boolean => {
    if (force.color === 'external') return visibility.external;
    if (force.color === 'weight') return visibility.P;
    if (force.color === 'normal') return visibility.RN;
    if (force.color === 'friction') return visibility.f;
    if (force.color === 'tension') return visibility.T;
    if (force.color === 'velocity') return visibility.v;
    return visibility.a;
  };
  const origin = project([0, 0]);
  const body = scene.bodies[0];
  const bodyPosition = body ? sample.bodies[body.id]?.position : undefined;

  return <svg ref={ref} className="mechanics-svg" viewBox="0 0 800 500" role="img" aria-label="Schéma mécanique dynamique en unités SI" data-testid="mechanics-svg">
    <title>Schéma de {scene.presetType} à t={sample.t.toFixed(2)} s</title>
    <defs>
      {Object.entries(COLORS).map(([color, value]) => <marker key={color} id={`arrow-${color}`} viewBox="0 0 10 10" refX={8} refY={5} markerWidth={5} markerHeight={5} orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill={value} /></marker>)}
      <pattern id={`grid-${id}`} width={40} height={40} patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="var(--mechanics-grid)" strokeWidth={0.7} /></pattern>
    </defs>
    <rect width={800} height={500} className="mechanics-canvas-bg" />
    <rect width={800} height={500} fill={`url(#grid-${id})`} />
    {visibility.axes ? <g className="mechanics-axes">
      <line x1={origin[0] - 330} y1={origin[1]} x2={origin[0] + 330} y2={origin[1]} stroke="var(--text-faint)" strokeWidth={1} markerEnd="url(#arrow-normal)" />
      <line x1={origin[0]} y1={origin[1] + 220} x2={origin[0]} y2={origin[1] - 220} stroke="var(--text-faint)" strokeWidth={1} markerEnd="url(#arrow-normal)" />
      <text x={origin[0] + 335} y={origin[1] + 4} fill="var(--text-muted)" fontSize={12}>x</text>
      <text x={origin[0] + 7} y={origin[1] - 225} fill="var(--text-muted)" fontSize={12}>y</text>
    </g> : null}

    {scene.presetType === 'inclined_plane' ? <InclinedPlane scene={scene} project={project} /> : null}
    {scene.presetType === 'spring_mass_damper' ? <SpringScene scene={scene} sample={sample} project={project} /> : null}
    {scene.presetType === 'pendulum' ? <PendulumScene scene={scene} sample={sample} project={project} /> : null}
    {scene.presetType === 'atwood_pulley' ? <AtwoodScene scene={scene} sample={sample} project={project} /> : null}
    {(scene.presetType === 'projectile' || scene.presetType === 'custom') ? <FreeScene scene={scene} sample={sample} simulation={simulation} project={project} /> : null}

    {body && bodyPosition ? <BodyShape scene={scene} sample={sample} project={project} /> : null}
    {scene.bodies.slice(1).map((item) => {
      const kinematics = sample.bodies[item.id];
      if (!kinematics || item.id === body?.id) return null;
      const center = project(kinematics.position);
      return <g key={item.id} data-body={item.id}><circle cx={center[0]} cy={center[1]} r={12} fill="var(--mechanics-body)" stroke="var(--accent)" strokeWidth={2} /><text x={center[0]} y={center[1] + 4} textAnchor="middle" fill="var(--text-primary)" fontSize={11}>{item.label}</text></g>;
    })}
    {forces.map((force) => <VectorArrow key={force.id} force={force} project={project} visible={visible(force)} />)}
    <text x={18} y={478} fill="var(--text-faint)" fontSize={10}>t = {sample.t.toFixed(3)} s · SI · RK4</text>
  </svg>;
});

function InclinedPlane({ scene, project }: { scene: MechanicalSceneIR; project: (point: Vec2) => Vec2 }) {
  const surface = scene.surfaces[0];
  const geometry = inclinedGeometry(scene);
  const angle = geometry.angleRad;
  const start = geometry.start;
  const end = geometry.end;
  const a = project(start);
  const b = project(end);
  const hatch = Array.from({ length: 13 }, (_, index) => {
    const amount = index / 12;
    const point: Vec2 = [start[0] + (end[0] - start[0]) * amount, start[1] + (end[1] - start[1]) * amount];
    const p1 = project(point);
    const p2 = project([point[0] - 0.12, point[1] - 0.18]);
    return <line key={index} x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke="var(--text-faint)" strokeWidth={1} />;
  });
  const arcEnd = project([start[0] + 0.65, start[1]]);
  const arcSlope = project([start[0] + 0.65 * Math.cos(angle), start[1] - 0.65 * Math.sin(angle)]);
  return <g className="mechanics-inclined-plane">
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--text-secondary)" strokeWidth={5} />
    {hatch}
    <path d={`M${arcEnd[0]},${arcEnd[1]} A${0.65 * Math.abs(project([1, 0])[0] - project([0, 0])[0])},${0.65 * Math.abs(project([1, 0])[0] - project([0, 0])[0])} 0 0 0 ${arcSlope[0]},${arcSlope[1]}`} fill="none" stroke="var(--warning)" strokeWidth={1.5} />
    <text x={(a[0] + arcSlope[0]) / 2 + 8} y={(a[1] + arcSlope[1]) / 2 - 8} fill="var(--warning)" fontSize={13}>α = {surface?.angleDeg ?? 30}°</text>
  </g>;
}

function SpringScene({ scene, sample, project }: { scene: MechanicalSceneIR; sample: MechanicsSample; project: (point: Vec2) => Vec2 }) {
  const body = scene.bodies[0];
  const kinematics = body ? sample.bodies[body.id] : undefined;
  if (!body || !kinematics) return null;
  const anchor = springAnchor(scene);
  const [, height] = size3(body.size);
  const top: Vec2 = [kinematics.position[0], kinematics.position[1] + height / 2];
  const support = project(anchor);
  return <g className="mechanics-spring-scene">
    <line x1={support[0] - 35} y1={support[1]} x2={support[0] + 35} y2={support[1]} stroke="var(--text-secondary)" strokeWidth={4} />
    <polyline points={springPath(anchor, top, project)} fill="none" stroke="var(--accent)" strokeWidth={2} />
    <text x={support[0] + 12} y={support[1] - 10} fill="var(--text-muted)" fontSize={11}>k = {springConstraint(scene)?.k ?? 0} N/m</text>
  </g>;
}

function PendulumScene({ scene, sample, project }: { scene: MechanicalSceneIR; sample: MechanicsSample; project: (point: Vec2) => Vec2 }) {
  const pivot = pivotConstraint(scene);
  const anchor = pivot?.anchor ?? [0, 1.5];
  const body = scene.bodies[0];
  const position = body ? sample.bodies[body.id]?.position : undefined;
  if (!position) return null;
  const a = project(anchor);
  const b = project(position);
  return <g className="mechanics-pendulum-scene">
    <circle cx={a[0]} cy={a[1]} r={5} fill="var(--text-secondary)" />
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--text-secondary)" strokeWidth={2} />
    <text x={a[0] + 10} y={a[1] - 10} fill="var(--text-muted)" fontSize={11}>pivot · L={pivot?.length ?? 1} m</text>
  </g>;
}

function AtwoodScene({ scene, sample, project }: { scene: MechanicalSceneIR; sample: MechanicsSample; project: (point: Vec2) => Vec2 }) {
  const geometry = atwoodGeometry(scene);
  const radius = geometry.radius;
  const center = project([geometry.centerX, geometry.centerY]);
  const scale = Math.abs(project([1, 0])[0] - project([0, 0])[0]);
  const left = sample.bodies[geometry.left.id]?.position;
  const right = sample.bodies[geometry.right.id]?.position;
  if (!left || !right) return null;
  const leftScreen = project(left);
  const rightScreen = project(right);
  const initialQ = (geometry.right.initialPos[1] - geometry.left.initialPos[1]) / 2;
  const rotation = ((sample.state[0] ?? 0) - initialQ) / radius * 180 / Math.PI;
  return <g className="mechanics-atwood-scene">
    <line x1={center[0] - radius * scale} y1={center[1]} x2={leftScreen[0]} y2={leftScreen[1]} stroke="var(--text-secondary)" strokeWidth={2} />
    <line x1={center[0] + radius * scale} y1={center[1]} x2={rightScreen[0]} y2={rightScreen[1]} stroke="var(--text-secondary)" strokeWidth={2} />
    <g transform={`rotate(${rotation} ${center[0]} ${center[1]})`}><circle cx={center[0]} cy={center[1]} r={radius * scale} fill="var(--surface-panel)" stroke="var(--accent)" strokeWidth={3} /><line x1={center[0] - radius * scale} y1={center[1]} x2={center[0] + radius * scale} y2={center[1]} stroke="var(--accent)" /><line x1={center[0]} y1={center[1] - radius * scale} x2={center[0]} y2={center[1] + radius * scale} stroke="var(--accent)" /></g>
  </g>;
}

function FreeScene({ scene, sample, simulation, project }: { scene: MechanicalSceneIR; sample: MechanicsSample; simulation: SimulationResult; project: (point: Vec2) => Vec2 }) {
  const trajectory = simulation.samples.filter((item) => item.t <= sample.t).map((item) => item.bodies[scene.bodies[0]?.id ?? '']?.position).filter((point): point is Vec2 => Boolean(point));
  const groundHeight = freeGroundHeight(scene);
  const groundA = project([-10, groundHeight]);
  const groundB = project([10, groundHeight]);
  return <g className="mechanics-free-scene">
    <line x1={groundA[0]} y1={groundA[1]} x2={groundB[0]} y2={groundB[1]} stroke="var(--text-faint)" strokeWidth={2} />
    {trajectory.length > 1 ? <path d={pathFrom(trajectory, project)} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 5" opacity={0.65} /> : null}
  </g>;
}
