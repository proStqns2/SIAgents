/// <reference lib="webworker" />
import RAPIER, {
  ColliderDesc,
  JointData,
  Ray,
  RigidBodyDesc,
  World,
  type Collider,
  type RigidBody,
  type RevoluteImpulseJoint,
  type Vector,
} from '@dimforge/rapier3d-compat';
import { ArduinoRuntime } from './arduino-runtime';
import type { PhysicsSnapshot, RobotPart, RobotProject, Vec3 } from './robot-types';
import type { SimulationCommand, SimulationMessage } from './simulation-protocol';

type Quat = { x: number; y: number; z: number; w: number };
interface LocalTransform { position: Vec3; rotation: Quat }
interface PartRuntime {
  part: RobotPart;
  body: RigidBody;
  collider: Collider;
  joint?: RevoluteImpulseJoint;
  wheel: boolean;
  /** Non-null when a rigid part is a collider compound on the root body. */
  local?: LocalTransform;
  /** Initial part orientation relative to a separately simulated joint body. */
  visualOffset?: Quat;
}
interface MotorBinding { wheel: PartRuntime; command: number }
interface WorldTransform { position: Vector; rotation: Quat }

const FIXED_DT = 1 / 60;
const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };
const vec = (value: Vec3): Vector => ({ x: value[0], y: value[1], z: value[2] });
const vec3 = (value: Vector): Vec3 => [value.x, value.y, value.z];
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

function quaternionFromEuler(rotation: Vec3): Quat {
  const [x, y, z] = rotation;
  const c1 = Math.cos(x / 2); const c2 = Math.cos(y / 2); const c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2); const s2 = Math.sin(y / 2); const s3 = Math.sin(z / 2);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  };
}
function multiplyQuaternion(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
function inverseQuaternion(q: Quat): Quat { return { x: -q.x, y: -q.y, z: -q.z, w: q.w }; }
function rotate(vector: Vec3, q: Quat): Vec3 {
  const [x, y, z] = vector;
  const ix = q.w * x + q.y * z - q.z * y;
  const iy = q.w * y + q.z * x - q.x * z;
  const iz = q.w * z + q.x * y - q.y * x;
  const iw = -q.x * x - q.y * y - q.z * z;
  return [
    ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  ];
}
function inverseRotate(vector: Vec3, q: Quat): Vec3 { return rotate(vector, inverseQuaternion(q)); }
function eulerFromQuaternion(q: Quat): Vec3 {
  const { x, y, z, w } = q;
  const m11 = 1 - 2 * (y * y + z * z);
  const m12 = 2 * (x * y - z * w);
  const m13 = 2 * (x * z + y * w);
  const m23 = 2 * (y * z - x * w);
  const m33 = 1 - 2 * (x * x + y * y);
  return [Math.atan2(-m23, m33), Math.asin(clamp(m13, -1, 1)), Math.atan2(-m12, m11)];
}
function isWheel(part: RobotPart): boolean { return part.shape.includes('wheel') || part.shape === 'ball-caster'; }
function normalizedPin(pin: string): string { return pin.replace(/^D/, ''); }
function baseColliderRotation(part: RobotPart): Quat {
  if (!part.shape.includes('wheel')) return IDENTITY;
  // Three's wheel mesh and Rapier's cylinder are both aligned to local Z.
  return { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
}

class RobotPhysics {
  private world: World | null = null;
  private project: RobotProject | null = null;
  private parts: PartRuntime[] = [];
  private root: PartRuntime | null = null;
  private robotColliderHandles = new Set<number>();
  private runtime: ArduinoRuntime | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private accumulator = 0;
  private lastTime = 0;
  private frames = 0;
  private fps = 0;
  private lastSnapshot = 0;
  private lastFpsTime = 0;
  private serial: string[] = [];
  private codeError: string | null = null;

  async init(project: RobotProject): Promise<void> {
    await RAPIER.init();
    this.project = project;
    this.build();
    this.postReady();
  }
  private postReady(): void { const message: SimulationMessage = { type: 'ready' }; self.postMessage(message); }

  private build(): void {
    this.disposeWorld();
    const project = this.project;
    if (!project) return;
    const gravity: Vec3 = project.gravity === 'moon' ? [0, -1.62, 0] : project.gravity === 'zero' ? [0, 0, 0] : [0, -9.81, 0];
    this.world = new World(vec(gravity));
    this.world.timestep = FIXED_DT;
    this.world.numSolverIterations = 8;
    this.parts = [];
    this.robotColliderHandles = new Set();
    this.runtime = null;
    this.codeError = null;
    this.serial = [];
    this.accumulator = 0;
    this.running = false;

    const ground = this.world.createRigidBody(RigidBodyDesc.fixed().setTranslation(0, -0.12, 0));
    this.world.createCollider(ColliderDesc.cuboid(30, 0.12, 30).setFriction(0.82).setRestitution(0.04), ground);
    this.buildTerrain(project);
    if (!project.parts.length) { this.postSnapshot(); return; }

    const candidates = [...project.parts].sort((a, b) => b.dimensions[0] * b.dimensions[1] * b.dimensions[2] - a.dimensions[0] * a.dimensions[1] * a.dimensions[2]);
    const rootPart = candidates.find((part) => !isWheel(part)) ?? candidates[0]!;
    const rootRotation = quaternionFromEuler(rootPart.rotation);
    const rootBody = this.createBody(rootPart, rootRotation);
    const root: PartRuntime = { part: rootPart, body: rootBody, collider: this.createCollider(rootPart, rootBody), wheel: isWheel(rootPart) };
    this.root = root;
    this.parts.push(root);
    this.robotColliderHandles.add(root.collider.handle);

    // Every explicitly linked part is a compound of the root. Unlinked parts
    // remain independent dynamic bodies rather than silently glued to chassis.
    for (const part of project.parts) {
      if (part.id === rootPart.id || part.fixedTo !== rootPart.id) continue;
      const wheel = isWheel(part);
      const separate = Boolean(part.joint);
      const partRotation = quaternionFromEuler(part.rotation);
      const rootPosition = rootBody.translation();
      const relativePosition: Vec3 = [part.position[0] - rootPosition.x, part.position[1] - rootPosition.y, part.position[2] - rootPosition.z];
      const localPosition = inverseRotate(relativePosition, rootRotation);
      const localRotation = multiplyQuaternion(inverseQuaternion(rootRotation), partRotation);
      if (!separate) {
        // A compound collider is an actual Rapier rigid assembly, not a visual
        // approximation: it keeps fixed mechanical parts rigid under motor load.
        const collider = this.createCollider(part, rootBody, { position: vec(localPosition), rotation: localRotation });
        this.parts.push({ part, body: rootBody, collider, wheel, local: { position: localPosition, rotation: localRotation } });
        this.robotColliderHandles.add(collider.handle);
        continue;
      }

      // Joint bodies start in the root frame. The initial part orientation is
      // kept in the collider/visual offset, so the revolute axis stays valid.
      const body = this.createBody(part, rootRotation);
      const collider = this.createCollider(part, body, { position: { x: 0, y: 0, z: 0 }, rotation: localRotation });
      const runtime: PartRuntime = { part, body, collider, wheel, visualOffset: localRotation };
      this.parts.push(runtime);
      this.robotColliderHandles.add(collider.handle);
      const worldAxis = part.axis ?? [0, 0, 1];
      const axis = inverseRotate(worldAxis, rootRotation);
      const joint = this.world.createImpulseJoint(
        part.joint === 'prismatic'
          ? JointData.prismatic(vec(localPosition), { x: 0, y: 0, z: 0 }, vec(axis))
          : JointData.revolute(vec(localPosition), { x: 0, y: 0, z: 0 }, vec(axis)),
        rootBody,
        body,
        true,
      );
      joint.setContactsEnabled(false);
      if (part.joint === 'revolute' || wheel) {
        const motor = joint as RevoluteImpulseJoint;
        motor.configureMotorVelocity(0, 2);
        runtime.joint = motor;
      }
    }

    try { this.runtime = new ArduinoRuntime(project.code); }
    catch (caught) { this.codeError = caught instanceof Error ? caught.message : 'Code Arduino invalide.'; }
    this.world.updateSceneQueries();
    this.postSnapshot();
  }

  private buildTerrain(project: RobotProject): void {
    if (!this.world) return;
    const addFixedBox = (position: Vec3, dimensions: Vec3, rotation: Vec3 = [0, 0, 0]): void => {
      const body = this.world!.createRigidBody(RigidBodyDesc.fixed().setTranslation(...position).setRotation(quaternionFromEuler(rotation)));
      this.world!.createCollider(ColliderDesc.cuboid(dimensions[0] / 2, dimensions[1] / 2, dimensions[2] / 2).setFriction(0.75), body);
    };
    if (project.terrain === 'obstacles') {
      addFixedBox([3.2, 0.55, 0], [0.35, 1.1, 2.4]);
      addFixedBox([-2.5, 0.35, 2.1], [1.2, 0.7, 0.8]);
      addFixedBox([1.5, 0.25, -2.4], [1.8, 0.5, 0.5]);
    } else if (project.terrain === 'ramp') {
      addFixedBox([3.4, 0.45, 0], [3.2, 0.18, 2.8], [0, 0, -0.28]);
      addFixedBox([5.5, 0.12, 0], [1.5, 0.24, 2.8]);
    }
  }

  private createBody(part: RobotPart, rotation: Quat): RigidBody {
    return this.world!.createRigidBody(RigidBodyDesc.dynamic()
      .setTranslation(...part.position)
      .setRotation(rotation)
      .setLinearDamping(0.06)
      .setAngularDamping(0.12)
      .setCcdEnabled(true));
  }

  private createCollider(part: RobotPart, body: RigidBody, transform?: { position: Vector; rotation: Quat }): Collider {
    let description: ColliderDesc;
    let baseRotation = baseColliderRotation(part);
    if (part.collider === 'mesh' && part.geometry) {
      const positions = new Float32Array(part.geometry.positions.map((value, index) => index % 3 === 0 ? value * part.dimensions[0] : index % 3 === 1 ? value * part.dimensions[1] : value * part.dimensions[2]));
      description = ColliderDesc.trimesh(positions, new Uint32Array(part.geometry.indices));
      baseRotation = IDENTITY;
    } else if (part.collider === 'cylinder' && part.shape !== 'ball-caster') {
      const wheel = part.shape.includes('wheel');
      const radius = Math.max(0.02, (wheel ? Math.min(part.dimensions[0], part.dimensions[1]) : Math.min(part.dimensions[0], part.dimensions[2])) / 2);
      const halfHeight = Math.max(0.02, (wheel ? part.dimensions[2] : part.dimensions[1]) / 2);
      description = ColliderDesc.cylinder(halfHeight, radius);
    } else if (part.shape === 'ball-caster') {
      description = ColliderDesc.ball(Math.max(...part.dimensions) / 2);
      baseRotation = IDENTITY;
    } else {
      description = ColliderDesc.cuboid(Math.max(0.01, part.dimensions[0] / 2), Math.max(0.01, part.dimensions[1] / 2), Math.max(0.01, part.dimensions[2] / 2));
      baseRotation = IDENTITY;
    }
    if (transform) {
      description.setTranslation(transform.position.x, transform.position.y, transform.position.z);
      description.setRotation(multiplyQuaternion(transform.rotation, baseRotation));
    } else if (baseRotation !== IDENTITY) description.setRotation(baseRotation);
    description.setMass(Math.max(0.001, part.massGrams / 1000)).setFriction(part.friction).setRestitution(part.restitution);
    return this.world!.createCollider(description, body);
  }

  private worldTransform(runtime: PartRuntime): WorldTransform {
    if (runtime.local && this.root) {
      const rootPosition = this.root.body.translation();
      const rootRotation = this.root.body.rotation();
      const offset = rotate(runtime.local.position, rootRotation);
      return { position: { x: rootPosition.x + offset[0], y: rootPosition.y + offset[1], z: rootPosition.z + offset[2] }, rotation: multiplyQuaternion(rootRotation, runtime.local.rotation) };
    }
    const rotation = runtime.body.rotation();
    return { position: runtime.body.translation(), rotation: runtime.visualOffset ? multiplyQuaternion(rotation, runtime.visualOffset) : rotation };
  }

  private connectedArduinoPin(componentId: string, pinId: string): string | null {
    const project = this.project;
    if (!project) return null;
    for (const wire of project.wires) {
      if (wire.from.componentId === componentId && wire.from.pinId === pinId) {
        const other = project.components.find((component) => component.id === wire.to.componentId);
        if (other?.type === 'arduino') return wire.to.pinId;
      }
      if (wire.to.componentId === componentId && wire.to.pinId === pinId) {
        const other = project.components.find((component) => component.id === wire.from.componentId);
        if (other?.type === 'arduino') return wire.from.pinId;
      }
    }
    return null;
  }
  private pinValue(pin: string | null, state: ReturnType<ArduinoRuntime['step']>): number {
    if (!pin) return 0;
    const key = normalizedPin(pin);
    return state.pwm[key] ?? state.digital[key] ?? 0;
  }

  private motorBindings(): MotorBinding[] {
    const project = this.project;
    if (!project || !this.runtime) return [];
    const state = this.runtime.state;
    const bindings: MotorBinding[] = [];
    const drivers = project.components.filter((component) => component.type === 'l298n');
    drivers.forEach((driver) => {
      const channels = [
        { inputA: 'IN1', inputB: 'IN2', enable: 'ENA', outputA: 'OUT1', outputB: 'OUT2' },
        { inputA: 'IN3', inputB: 'IN4', enable: 'ENB', outputA: 'OUT3', outputB: 'OUT4' },
      ];
      channels.forEach((channel) => {
        const motor = project.components.find((component) => component.type === 'dc-motor' && project.wires.some((wire) => {
          const endpoints = [wire.from, wire.to];
          return endpoints.some((endpoint) => endpoint.componentId === driver.id && (endpoint.pinId === channel.outputA || endpoint.pinId === channel.outputB)) && endpoints.some((endpoint) => endpoint.componentId === component.id);
        }));
        const wheel = motor?.partId ? this.parts.find((part) => part.part.id === motor.partId) : undefined;
        if (!wheel) return;
        const inA = this.pinValue(this.connectedArduinoPin(driver.id, channel.inputA), state);
        const inB = this.pinValue(this.connectedArduinoPin(driver.id, channel.inputB), state);
        const enable = this.pinValue(this.connectedArduinoPin(driver.id, channel.enable), state);
        const direction = inA > 0 && inB === 0 ? 1 : inB > 0 && inA === 0 ? -1 : 0;
        bindings.push({ wheel, command: direction * enable / 255 });
      });
    });
    return bindings;
  }

  private applyControls(sensorCm: number | null): void {
    if (!this.runtime || !this.world) return;
    const state = this.runtime.step(sensorCm);
    this.serial = state.serial;
    this.motorBindings().forEach(({ wheel, command }) => {
      if (wheel.joint) wheel.joint.configureMotorVelocity(-command * 18, 2);
      else {
        const transform = this.worldTransform(wheel);
        const axis = rotate(wheel.part.axis ?? [0, 0, 1], transform.rotation);
        wheel.body.applyTorqueImpulse(vec([-axis[0] * command * 0.08, -axis[1] * command * 0.08, -axis[2] * command * 0.08]), true);
      }
    });
    this.project?.components.filter((component) => component.type === 'servo').forEach((servo) => {
      const signal = this.connectedArduinoPin(servo.id, 'SIG');
      const angle = signal ? this.pinValue(signal, state) : state.servo.robotServo ?? state.servo.Servo ?? 90;
      const part = this.parts.find((item) => item.part.id === servo.partId);
      if (part?.joint) part.joint.configureMotorPosition(angle * Math.PI / 180, 8, 1);
    });
  }

  private measureUltrasonic(): { distanceCm: number | null; sensorCm: number; rays: PhysicsSnapshot['raycasts'] } {
    const project = this.project;
    if (!project || !this.world) return { distanceCm: null, sensorCm: 400, rays: [] };
    const ultrasonic = project.components.find((component) => component.type === 'ultrasonic');
    if (!ultrasonic) return { distanceCm: null, sensorCm: 400, rays: [] };
    const trig = this.connectedArduinoPin(ultrasonic.id, 'TRIG');
    const echo = this.connectedArduinoPin(ultrasonic.id, 'ECHO');
    if (!trig || !echo || trig === echo) return { distanceCm: null, sensorCm: 400, rays: [] };
    const sensorPart = ultrasonic.partId ? this.parts.find((part) => part.part.id === ultrasonic.partId) : undefined;
    if (!sensorPart) return { distanceCm: null, sensorCm: 400, rays: [] };
    const transform = this.worldTransform(sensorPart);
    const position = transform.position;
    const direction = rotate([1, 0, 0], transform.rotation);
    const origin: Vec3 = [position.x + direction[0] * 0.05, position.y + 0.04, position.z + direction[2] * 0.05];
    this.world.updateSceneQueries();
    const hit = this.world.queryPipeline.castRay(
      this.world.bodies, this.world.colliders, new Ray(vec(origin), vec(direction)), 4, true,
      undefined, undefined, undefined, undefined, (handle) => !this.robotColliderHandles.has(handle),
    );
    const distanceCm = hit ? hit.toi * 100 : null;
    return { distanceCm, sensorCm: distanceCm ?? 400, rays: [{ origin, direction, distance: hit?.toi ?? 4 }] };
  }

  private postSnapshot(): void {
    if (!this.world) return;
    const measurement = this.measureUltrasonic();
    const parts = this.parts.map((runtime) => {
      const transform = this.worldTransform(runtime);
      const linear = runtime.body.linvel(); const angular = runtime.body.angvel();
      return { id: runtime.part.id, position: vec3(transform.position), rotation: eulerFromQuaternion(transform.rotation), linearVelocity: vec3(linear), angularVelocity: vec3(angular) };
    });
    const rootPosition = this.root?.body.translation() ?? null;
    const rootVelocity = this.root?.body.linvel() ?? null;
    const snapshot: PhysicsSnapshot = {
      parts, fps: this.fps, distanceCm: measurement.distanceCm,
      robotPosition: rootPosition ? vec3(rootPosition) : null,
      robotSpeed: rootVelocity ? Math.hypot(rootVelocity.x, rootVelocity.y, rootVelocity.z) : 0,
      raycasts: measurement.rays, serial: [...this.serial], status: this.running ? 'running' : 'paused',
      ...(this.codeError ? { message: this.codeError } : {}),
    };
    const message: SimulationMessage = { type: 'snapshot', snapshot };
    self.postMessage(message);
  }

  run(): void {
    if (!this.world) return;
    this.running = true; this.lastTime = performance.now(); this.lastFpsTime = this.lastTime; this.frames = 0;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 16);
    this.postSnapshot();
  }
  pause(): void { this.running = false; this.postSnapshot(); }
  step(steps = 1, project?: RobotProject): void {
    if (project && project !== this.project) {
      this.project = project;
      this.build();
    }
    if (!this.world || !this.project) return;
    this.running = false;
    try {
      const measurement = this.measureUltrasonic();
      this.parts.forEach((runtime) => runtime.body.wakeUp());
      this.applyControls(measurement.sensorCm);
      const count = Math.max(1, Math.min(60, Math.floor(steps)));
      for (let index = 0; index < count; index += 1) this.world.step();
      this.accumulator = 0;
      this.postSnapshot();
    } catch (caught) {
      this.codeError = caught instanceof Error ? caught.message : 'Pas-à-pas Rapier interrompu.';
      self.postMessage({ type: 'error', message: this.codeError } satisfies SimulationMessage);
    }
  }
  reset(project?: RobotProject): void {
    if (project) this.project = project;
    // Reset/New/Open always leave the worker paused. Run is a separate command
    // sent immediately after reset by the simulation client.
    this.build();
  }

  private tick(): void {
    if (!this.running || !this.world || !this.project) return;
    try {
      const now = performance.now();
      const elapsed = Math.min(0.1, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.frames += 1;
      if (now - this.lastFpsTime > 500) {
        this.fps = Math.round(this.frames * 1000 / Math.max(1, now - this.lastFpsTime));
        this.frames = 0; this.lastFpsTime = now;
      }
      const measurement = this.measureUltrasonic();
      this.parts.forEach((runtime) => runtime.body.wakeUp());
      this.applyControls(measurement.sensorCm);
      this.accumulator += elapsed * this.project.simulationSpeed;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 8) { this.world.step(); this.accumulator -= FIXED_DT; steps += 1; }
      if (now - this.lastSnapshot > 32) { this.lastSnapshot = now; this.postSnapshot(); }
    } catch (caught) {
      this.running = false;
      this.codeError = caught instanceof Error ? caught.message : 'Exécution Arduino interrompue.';
      const message: SimulationMessage = { type: 'error', message: this.codeError };
      self.postMessage(message);
    }
  }

  private disposeWorld(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.running = false;
    this.world?.free(); this.world = null;
    this.parts = []; this.root = null; this.runtime = null;
  }
  dispose(): void { this.disposeWorld(); self.close(); }
}

const physics = new RobotPhysics();
let commandQueue: Promise<void> = Promise.resolve();
self.onmessage = (event: MessageEvent<SimulationCommand>): void => {
  const command = event.data;
  commandQueue = commandQueue.then(async () => {
    if (command.type === 'init') await physics.init(command.project);
    else if (command.type === 'run') physics.run();
    else if (command.type === 'pause') physics.pause();
    else if (command.type === 'step') physics.step(command.steps ?? 1, command.project);
    else if (command.type === 'reset') physics.reset(command.project);
    else if (command.type === 'dispose') physics.dispose();
  }).catch((caught: unknown) => {
    const message: SimulationMessage = { type: 'error', message: caught instanceof Error ? caught.message : 'Erreur Rapier inconnue.' };
    self.postMessage(message);
  });
};
