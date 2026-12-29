export type Vec3 = [number, number, number];
export type RobotTab = 'design' | 'electronics' | 'code' | 'simulate';
export type TransformTool = 'move' | 'rotate' | 'scale';
export type ColliderType = 'box' | 'cylinder' | 'mesh';
export type MaterialKind = 'metal' | 'plastic' | 'rubber';
export type GravityPreset = 'earth' | 'moon' | 'zero';
export type TerrainPreset = 'flat' | 'obstacles' | 'ramp';

export const PRIMITIVE_SHAPES = [
  { id: 'cube', label: 'Cube', category: 'Basic shapes', size: [1, 1, 1] },
  { id: 'sphere', label: 'Sphere', category: 'Basic shapes', size: [1, 1, 1] },
  { id: 'cylinder', label: 'Cylinder', category: 'Basic shapes', size: [1, 1, 1] },
  { id: 'cone', label: 'Cone', category: 'Basic shapes', size: [1, 1, 1] },
  { id: 'long-box', label: 'Long box', category: 'Basic shapes', size: [2, 0.5, 0.5] },
  { id: 'plane', label: 'Plane', category: 'Basic shapes', size: [2, 0.04, 2] },
  { id: 'torus', label: 'Torus', category: 'Basic shapes', size: [1, 1, 0.35] },
  { id: 'capsule', label: 'Capsule', category: 'Basic shapes', size: [0.7, 1.4, 0.7] },
  { id: 'text-3d', label: 'Text 3D', category: 'Basic shapes', size: [2, 0.7, 0.2] },
  { id: 'tetrahedron', label: 'Tetrahedron', category: 'More shapes', size: [1, 1, 1] },
  { id: 'octahedron', label: 'Octahedron', category: 'More shapes', size: [1, 1, 1] },
  { id: 'dodecahedron', label: 'Dodecahedron', category: 'More shapes', size: [1, 1, 1] },
  { id: 'triangle-prism', label: 'Triangle prism', category: 'More shapes', size: [1, 1, 1] },
  { id: 'hexagon-prism', label: 'Hexagon prism', category: 'More shapes', size: [1, 1, 1] },
  { id: 'pyramid', label: 'Pyramid', category: 'More shapes', size: [1, 1, 1] },
  { id: 'five-sided-pyramid', label: '5-sided pyramid', category: 'More shapes', size: [1, 1, 1] },
  { id: 'icosahedron', label: 'Icosahedron', category: 'More shapes', size: [1, 1, 1] },
  { id: 'half-sphere', label: 'Half sphere', category: 'Other shapes', size: [1, 0.5, 1] },
  { id: 'round-roof', label: 'Round roof', category: 'Other shapes', size: [2, 0.5, 1] },
  { id: 'wedge', label: 'Wedge', category: 'Other shapes', size: [1, 1, 1] },
  { id: 'tube', label: 'Tube', category: 'Other shapes', size: [1, 1, 1] },
  { id: 'polygon', label: 'Polygon', category: 'Other shapes', size: [1, 0.2, 1] },
  { id: 'paraboloid', label: 'Paraboloid', category: 'Other shapes', size: [1, 1, 1] },
  { id: 'star', label: 'Star', category: 'Other shapes', size: [1, 0.2, 1] },
  { id: 'heart', label: 'Heart', category: 'Other shapes', size: [1, 0.2, 1] },
  { id: 'scribble', label: 'Scribble', category: 'Other shapes', size: [1, 0.2, 1] },
  { id: 'robot-wheel', label: 'Robot Wheel', category: 'Mechanical parts', size: [0.35, 0.35, 0.2] },
  { id: 'mecanum-wheel-a', label: 'Mecanum Wheel A', category: 'Mechanical parts', size: [0.4, 0.4, 0.22] },
  { id: 'mecanum-wheel-b', label: 'Mecanum Wheel B', category: 'Mechanical parts', size: [0.4, 0.4, 0.22] },
  { id: 'ball-caster', label: 'Ball Caster', category: 'Mechanical parts', size: [0.25, 0.25, 0.25] },
  { id: 'spur-gear', label: 'Spur Gear', category: 'Mechanical parts', size: [0.5, 0.5, 0.15] },
  { id: 'bolt', label: 'Bolt', category: 'Mechanical parts', size: [0.15, 0.5, 0.15] },
  { id: 'screw', label: 'Screw', category: 'Mechanical parts', size: [0.15, 0.45, 0.15] },
  { id: 'star-knot', label: 'Star Knot', category: 'Mechanical parts', size: [0.6, 0.6, 0.25] },
] as const;

export type PrimitiveShapeId = typeof PRIMITIVE_SHAPES[number]['id'];
export type ShapeId = PrimitiveShapeId | 'csg' | 'imported';
export type ImportFormat = 'glb' | 'gltf' | 'stl' | 'svg';

export interface SerializedGeometry {
  positions: number[];
  normals: number[];
  indices: number[];
}

export interface RobotPart {
  id: string;
  name: string;
  shape: ShapeId;
  position: Vec3;
  rotation: Vec3;
  dimensions: Vec3;
  color: string;
  material: MaterialKind;
  massGrams: number;
  collider: ColliderType;
  friction: number;
  restitution: number;
  text?: string;
  assetId?: string;
  geometry?: SerializedGeometry;
  joint?: 'revolute' | 'prismatic';
  axis?: Vec3;
  /** Optional rigid assembly link to the root chassis part. */
  fixedTo?: string;
}

export type ComponentType =
  | 'arduino'
  | 'l298n'
  | 'dc-motor'
  | 'servo'
  | 'ultrasonic'
  | 'ir'
  | 'imu'
  | 'battery';

export type PinKind = 'power' | 'ground' | 'signal' | 'pwm' | 'analog' | 'output';
export interface ComponentPin {
  id: string;
  label: string;
  kind: PinKind;
}

export interface RobotComponent {
  id: string;
  type: ComponentType;
  name: string;
  partId?: string;
}

export interface WireEndpoint {
  componentId: string;
  pinId: string;
}
export interface RobotWire {
  id: string;
  from: WireEndpoint;
  to: WireEndpoint;
  color: string;
}

export type BlockType =
  | 'setup'
  | 'loop'
  | 'read-ultrasonic'
  | 'if'
  | 'motor'
  | 'servo'
  | 'wait'
  | 'serial';

export interface RobotBlock {
  id: string;
  type: BlockType;
  value: number | string | boolean;
  pin: string;
  children: RobotBlock[];
  elseChildren: RobotBlock[];
  echoPin?: string;
  operator?: '<' | '>';
  directionPins?: [string, string];
  raw?: boolean;
}

export interface RobotLibraryItem {
  id: string;
  name: string;
  format: ImportFormat | 'sketch';
  dataUrl: string;
  code?: string;
  kind?: 'model' | 'sketch';
}

export interface RobotProject {
  version: 1;
  name: string;
  parts: RobotPart[];
  components: RobotComponent[];
  wires: RobotWire[];
  blocks: RobotBlock[];
  code: string;
  library: RobotLibraryItem[];
  gravity: GravityPreset;
  terrain: TerrainPreset;
  simulationSpeed: number;
  showColliders: boolean;
  showRaycasts: boolean;
}

export interface VirtualPins {
  digitalPins: Record<string, number>;
  pwmPins: Record<string, number>;
  servoAngles: Record<string, number>;
  ultrasonicCm: Record<string, number>;
}

export interface PhysicsSnapshotPart {
  id: string;
  position: Vec3;
  rotation: Vec3;
  linearVelocity: Vec3;
  angularVelocity: Vec3;
}
export interface PhysicsSnapshot {
  parts: PhysicsSnapshotPart[];
  fps: number;
  distanceCm: number | null;
  robotPosition: Vec3 | null;
  robotSpeed: number;
  raycasts: Array<{ origin: Vec3; direction: Vec3; distance: number }>;
  serial: string[];
  status: 'idle' | 'running' | 'paused' | 'error';
  message?: string;
}

export const COMPONENT_DEFINITIONS: Record<ComponentType, { label: string; pins: ComponentPin[]; needsGround: boolean }> = {
  arduino: {
    label: 'Arduino Uno',
    needsGround: true,
    pins: [
      ...Array.from({ length: 14 }, (_, index) => ({ id: `D${index}`, label: `D${index}${[3, 5, 6, 9, 10, 11].includes(index) ? ' ~' : ''}`, kind: ([3, 5, 6, 9, 10, 11].includes(index) ? 'pwm' : 'signal') as PinKind })),
      ...Array.from({ length: 6 }, (_, index) => ({ id: `A${index}`, label: `A${index}`, kind: 'analog' as PinKind })),
      { id: '5V', label: '5V', kind: 'power' },
      { id: '3V3', label: '3.3V', kind: 'power' },
      { id: 'GND', label: 'GND', kind: 'ground' },
    ],
  },
  l298n: {
    label: 'Driver L298N',
    needsGround: true,
    pins: [
      ...['IN1', 'IN2', 'IN3', 'IN4', 'ENA', 'ENB'].map((id) => ({ id, label: id, kind: 'signal' as PinKind })),
      ...['OUT1', 'OUT2', 'OUT3', 'OUT4'].map((id) => ({ id, label: id, kind: 'output' as PinKind })),
      { id: '12V', label: '12V', kind: 'power' },
      { id: 'GND', label: 'GND', kind: 'ground' },
    ],
  },
  'dc-motor': {
    label: 'Moteur DC / BO',
    // BO motors are driven through the L298N outputs, not a logic GND pin.
    needsGround: false,
    pins: [
      { id: 'OUT1', label: 'OUT1', kind: 'output' },
      { id: 'OUT2', label: 'OUT2', kind: 'output' },
      { id: 'GND', label: 'GND', kind: 'ground' },
    ],
  },
  servo: {
    label: 'Servomoteur',
    needsGround: true,
    pins: [
      { id: 'SIG', label: 'SIG', kind: 'pwm' },
      { id: 'VCC', label: 'VCC', kind: 'power' },
      { id: 'GND', label: 'GND', kind: 'ground' },
    ],
  },
  ultrasonic: {
    label: 'HC-SR04',
    needsGround: true,
    pins: [
      { id: 'VCC', label: 'VCC', kind: 'power' },
      { id: 'TRIG', label: 'TRIG', kind: 'output' },
      { id: 'ECHO', label: 'ECHO', kind: 'signal' },
      { id: 'GND', label: 'GND', kind: 'ground' },
    ],
  },
  ir: {
    label: 'Capteur IR',
    needsGround: true,
    pins: [
      { id: 'VCC', label: 'VCC', kind: 'power' },
      { id: 'OUT', label: 'OUT', kind: 'signal' },
      { id: 'GND', label: 'GND', kind: 'ground' },
    ],
  },
  imu: {
    label: 'IMU accel/gyro',
    needsGround: true,
    pins: [
      { id: 'VCC', label: 'VCC', kind: 'power' },
      { id: 'GND', label: 'GND', kind: 'ground' },
      { id: 'SDA', label: 'SDA', kind: 'signal' },
      { id: 'SCL', label: 'SCL', kind: 'signal' },
    ],
  },
  battery: {
    label: 'Batterie LiPo',
    needsGround: false,
    pins: [
      { id: 'VCC', label: 'VCC', kind: 'power' },
      { id: 'GND', label: 'GND', kind: 'ground' },
    ],
  },
};

export const COMPONENT_TYPES = Object.keys(COMPONENT_DEFINITIONS) as ComponentType[];

export function shapeLabel(shape: ShapeId): string {
  if (shape === 'csg') return 'CSG solid';
  if (shape === 'imported') return 'My part';
  return PRIMITIVE_SHAPES.find((item) => item.id === shape)?.label ?? shape;
}

export function shapeSize(shape: PrimitiveShapeId): Vec3 {
  const definition = PRIMITIVE_SHAPES.find((item) => item.id === shape);
  return [...(definition?.size ?? [1, 1, 1])] as Vec3;
}

export function uid(prefix: string): string {
  const value = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${value}`;
}

export function createBlock(type: BlockType): RobotBlock {
  const pin: string = type === 'motor' ? 'D5' : type === 'servo' ? 'D9' : 'D2';
  return {
    id: uid('block'),
    type,
    value: type === 'motor' ? 0 : type === 'servo' ? 90 : type === 'wait' ? 100 : type === 'if' ? 20 : type === 'read-ultrasonic' ? 20 : '',
    pin,
    children: [],
    elseChildren: [],
    ...(type === 'read-ultrasonic' ? { echoPin: 'D9' } : {}),
    ...(type === 'if' ? { operator: '<' as const } : {}),
    ...(type === 'motor' ? { directionPins: (pin === 'D6' ? ['D4', 'D7'] : ['D2', 'D3']) as [string, string] } : {}),
  };
}

export const DEFAULT_CODE = `#include <Servo.h>
Servo servo;

void setup() {
  Serial.begin(9600);
  pinMode(2, OUTPUT);
}

void loop() {
  Serial.println("Robot ready");
  delay(100);
}`;

export function createEmptyProject(): RobotProject {
  return {
    version: 1,
    name: 'Robot sans titre',
    parts: [],
    components: [],
    wires: [],
    blocks: [{ ...createBlock('setup'), id: 'setup-root' }, { ...createBlock('loop'), id: 'loop-root' }],
    code: DEFAULT_CODE,
    library: [],
    gravity: 'earth',
    terrain: 'flat',
    simulationSpeed: 1,
    showColliders: false,
    showRaycasts: true,
  };
}

export function createPart(shape: PrimitiveShapeId, position: Vec3 = [0, 0.5, 0]): RobotPart {
  const dimensions = shapeSize(shape);
  const mechanical = shape.includes('wheel') || shape.includes('gear') || shape === 'ball-caster';
  return {
    id: uid('part'),
    name: shapeLabel(shape),
    shape,
    position,
    rotation: [0, 0, 0],
    dimensions,
    color: mechanical ? '#7db7d9' : '#9aa8b8',
    material: mechanical ? 'rubber' : 'metal',
    massGrams: mechanical ? 80 : 250,
    collider: shape === 'cylinder' || mechanical ? 'cylinder' : 'box',
    friction: mechanical ? 0.9 : 0.55,
    restitution: 0.08,
    text: shape === 'text-3d' ? 'NEXUS' : undefined,
  };
}

export function createComponent(type: ComponentType, partId?: string): RobotComponent {
  return { id: uid('component'), type, name: COMPONENT_DEFINITIONS[type].label, partId };
}

export function wireColor(pin: ComponentPin | undefined): string {
  if (!pin) return '#8bd3ff';
  if (pin.kind === 'ground') return '#e5e7eb';
  if (pin.kind === 'power') return '#ff6b6b';
  if (pin.kind === 'pwm') return '#f2cd87';
  if (pin.kind === 'output') return '#9ce8b5';
  return '#8bd3ff';
}

function arduinoPin(pin: string): string {
  const match = pin.match(/^D(\d+)$/);
  return match ? match[1]! : pin;
}

export function generateArduinoCode(blocks: RobotBlock[]): string {
  const emit = (block: RobotBlock, indent: string): string[] => {
    const pad = `${indent}  `;
    switch (block.type) {
      case 'setup':
      case 'loop':
        return block.children.flatMap((child) => emit(child, indent));
      case 'read-ultrasonic': {
        const trigger = arduinoPin(block.pin);
        const echo = arduinoPin(block.echoPin ?? 'D9');
        return [
          `${pad}digitalWrite(${trigger}, LOW);`,
          `${pad}digitalWrite(${trigger}, HIGH);`,
          `${pad}unsigned long duration = pulseIn(${echo}, HIGH);`,
          `${pad}float distanceCm = duration * 0.0343 / 2.0;`,
        ];
      }
      case 'if': {
        const operator = block.operator ?? '<';
        const lines = [`${pad}if (distanceCm ${operator} ${Number(block.value) || 20}) {`];
        block.children.forEach((child) => lines.push(...emit(child, `${pad}  `)));
        if (block.elseChildren.length) {
          lines.push(`${pad}} else {`);
          block.elseChildren.forEach((child) => lines.push(...emit(child, `${pad}  `)));
        }
        lines.push(`${pad}}`);
        return lines;
      }
      case 'motor': {
        const value = Math.max(-255, Math.min(255, Number(block.value) || 0));
        const lines: string[] = [];
        if (value !== 0) {
          const [forward, reverse] = block.directionPins ?? ['D2', 'D3'];
          const highFirst = value > 0;
          lines.push(
            `${pad}digitalWrite(${arduinoPin(forward)}, ${highFirst ? 'HIGH' : 'LOW'});`,
            `${pad}digitalWrite(${arduinoPin(reverse)}, ${highFirst ? 'LOW' : 'HIGH'});`,
          );
        }
        lines.push(`${pad}analogWrite(${arduinoPin(block.pin)}, ${Math.abs(value)});`);
        return lines;
      }
      case 'servo':
        return [`${pad}robotServo.write(${Math.max(0, Math.min(180, Number(block.value) || 0))});`];
      case 'wait':
        return [`${pad}delay(${Math.max(0, Number(block.value) || 0)});`];
      case 'serial':
        return [block.raw
          ? `${pad}Serial.println(${String(block.value)});`
          : `${pad}Serial.println("${String(block.value).replaceAll('"', '\\"')}");`];
    }
  };
  const setup = blocks.find((block) => block.type === 'setup');
  const loops = blocks.filter((block) => block.type === 'loop');
  const hasServo = JSON.stringify(blocks).includes('"type":"servo"');
  const lines = ['#include <Servo.h>', 'Servo robotServo;', '', 'void setup() {', '  Serial.begin(9600);'];
  if (hasServo) lines.push('  robotServo.attach(9);');
  setup?.children.forEach((child) => lines.push(...emit(child, '  ')));
  lines.push('}', '', 'void loop() {');
  if (loops.length) loops.forEach((loop) => loop.children.forEach((child) => lines.push(...emit(child, '  '))));
  else lines.push('  delay(100);');
  lines.push('}');
  return lines.join('\n');
}

export function validateRobotProject(value: unknown): RobotProject {
  if (!value || typeof value !== 'object') throw new Error('Le fichier ne contient pas un projet Robot.');
  const candidate = value as Partial<RobotProject>;
  if (candidate.version !== 1 || !Array.isArray(candidate.parts) || !Array.isArray(candidate.components) || !Array.isArray(candidate.wires)) {
    throw new Error('Format .robot.json non reconnu (version 1 attendue).');
  }
  const project = createEmptyProject();
  return {
    ...project,
    ...candidate,
    name: typeof candidate.name === 'string' ? candidate.name : project.name,
    parts: candidate.parts as RobotPart[],
    components: candidate.components as RobotComponent[],
    wires: candidate.wires as RobotWire[],
    blocks: Array.isArray(candidate.blocks) ? candidate.blocks as RobotBlock[] : project.blocks,
    code: typeof candidate.code === 'string' ? candidate.code : project.code,
    library: Array.isArray(candidate.library) ? candidate.library as RobotLibraryItem[] : [],
    gravity: ['earth', 'moon', 'zero'].includes(candidate.gravity ?? '') ? candidate.gravity as GravityPreset : 'earth',
    terrain: ['flat', 'obstacles', 'ramp'].includes(candidate.terrain ?? '') ? candidate.terrain as TerrainPreset : 'flat',
    simulationSpeed: [0.25, 1, 2].includes(candidate.simulationSpeed ?? 1) ? candidate.simulationSpeed as number : 1,
    showColliders: Boolean(candidate.showColliders),
    showRaycasts: candidate.showRaycasts !== false,
  };
}
