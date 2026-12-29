import {
  COMPONENT_DEFINITIONS,
  DEFAULT_CODE,
  createBlock,
  createComponent,
  createEmptyProject,
  createPart,
  uid,
  wireColor,
  type ComponentPin,
  type RobotComponent,
  type RobotProject,
  type RobotWire,
  type WireEndpoint,
} from './robot-types';

export interface ElectronicsIssue {
  id: string;
  severity: 'error' | 'warning';
  title: string;
  detail: string;
}

function endpointKey(endpoint: WireEndpoint): string { return `${endpoint.componentId}:${endpoint.pinId}`; }
function componentById(project: RobotProject, id: string): RobotComponent | undefined { return project.components.find((component) => component.id === id); }
function pinById(component: RobotComponent | undefined, pinId: string): ComponentPin | undefined {
  return component ? COMPONENT_DEFINITIONS[component.type].pins.find((pin) => pin.id === pinId) : undefined;
}

/** Vérifie le réseau électrique à partir des fils, pas d'un état fictif. */
export function analyzeElectronics(project: RobotProject): ElectronicsIssue[] {
  const issues: ElectronicsIssue[] = [];
  const adjacency = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string): void => {
    if (!adjacency.has(a)) adjacency.set(a, new Set());
    if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a)!.add(b);
    adjacency.get(b)!.add(a);
  };
  project.wires.forEach((wire) => addEdge(endpointKey(wire.from), endpointKey(wire.to)));
  const reachable = (start: string): Set<string> => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const current = queue.shift()!;
      adjacency.get(current)?.forEach((next) => {
        if (!seen.has(next)) { seen.add(next); queue.push(next); }
      });
    }
    return seen;
  };

  project.wires.forEach((wire) => {
    const fromComponent = componentById(project, wire.from.componentId);
    const toComponent = componentById(project, wire.to.componentId);
    const fromPin = pinById(fromComponent, wire.from.pinId);
    const toPin = pinById(toComponent, wire.to.pinId);
    if ((fromPin?.kind === 'power' && toPin?.kind === 'ground') || (fromPin?.kind === 'ground' && toPin?.kind === 'power')) {
      issues.push({ id: `short-${wire.id}`, severity: 'error', title: 'Court-circuit', detail: `Un fil relie directement l’alimentation à GND (${fromComponent?.name} → ${toComponent?.name}).` });
    }
  });

  const groundPins = project.components.flatMap((component) => COMPONENT_DEFINITIONS[component.type].pins.filter((pin) => pin.kind === 'ground').map((pin) => ({ component, pin })));
  const groundReferences = groundPins.filter(({ component }) => component.type === 'arduino' || component.type === 'battery');
  groundPins.forEach(({ component, pin }) => {
    if (component.type === 'battery' || !COMPONENT_DEFINITIONS[component.type].needsGround) return;
    const connected = project.wires.some((wire) => endpointKey(wire.from) === endpointKey({ componentId: component.id, pinId: pin.id }) || endpointKey(wire.to) === endpointKey({ componentId: component.id, pinId: pin.id }));
    if (!connected) {
      issues.push({ id: `gnd-${component.id}`, severity: 'error', title: 'GND manquant', detail: `${component.name} : reliez ${pin.label} à la masse commune.` });
      return;
    }
    const reach = reachable(endpointKey({ componentId: component.id, pinId: pin.id }));
    const hasReference = groundReferences.some(({ component: reference, pin: referencePin }) => reach.has(endpointKey({ componentId: reference.id, pinId: referencePin.id })));
    if (!hasReference) issues.push({ id: `gnd-network-${component.id}`, severity: 'error', title: 'GND isolé', detail: `${component.name} n’est pas relié à une masse Arduino/LiPo.` });
  });

  const arduino = project.components.find((component) => component.type === 'arduino');
  const ultrasonic = project.components.find((component) => component.type === 'ultrasonic');
  if (arduino && ultrasonic) {
    const trigWires = project.wires.filter((wire) => (wire.from.componentId === ultrasonic.id && wire.from.pinId === 'TRIG') || (wire.to.componentId === ultrasonic.id && wire.to.pinId === 'TRIG'));
    const echoWires = project.wires.filter((wire) => (wire.from.componentId === ultrasonic.id && wire.from.pinId === 'ECHO') || (wire.to.componentId === ultrasonic.id && wire.to.pinId === 'ECHO'));
    const trigPins = trigWires.map((wire) => wire.from.componentId === ultrasonic.id ? wire.to : wire.from);
    const echoPins = echoWires.map((wire) => wire.from.componentId === ultrasonic.id ? wire.to : wire.from);
    if (trigPins.some((pin) => echoPins.some((other) => pin.componentId === other.componentId && pin.pinId === other.pinId))) {
      issues.push({ id: 'trig-echo-shared', severity: 'error', title: 'TRIG / ECHO', detail: 'TRIG et ECHO sont câblés sur la même broche Arduino. Utilisez deux broches distinctes.' });
    }
    if (!trigWires.length || !echoWires.length) {
      issues.push({ id: 'trig-echo-missing', severity: 'warning', title: 'HC-SR04 incomplet', detail: 'Câblez TRIG vers une sortie Arduino et ECHO vers une entrée Arduino.' });
    }
  }

  const powerSources = project.components.filter((component) => component.type === 'battery');
  if (powerSources.length) {
    const batteryReach = reachable(endpointKey({ componentId: powerSources[0]!.id, pinId: 'VCC' }));
    project.components.filter((component) => component.type === 'l298n').forEach((component) => {
      if (!batteryReach.has(endpointKey({ componentId: component.id, pinId: '12V' }))) {
        issues.push({ id: `power-${component.id}`, severity: 'warning', title: 'Alimentation L298N', detail: `${component.name} : reliez 12V à la batterie LiPo.` });
      }
    });
  }
  project.components.filter((component) => component.type === 'dc-motor' || component.type === 'ultrasonic' || component.type === 'servo').forEach((component) => {
    if (!component.partId) {
      issues.push({ id: `part-link-${component.id}`, severity: 'warning', title: 'Liaison 3D manquante', detail: `${component.name} doit être lié à une pièce pour piloter son joint Rapier.` });
    } else if (!project.parts.some((part) => part.id === component.partId)) {
      issues.push({ id: `part-link-missing-${component.id}`, severity: 'error', title: 'Pièce introuvable', detail: `${component.name} référence un partId absent de la scène.` });
    }
  });
  return issues;
}

export function createWire(project: RobotProject, from: WireEndpoint, to: WireEndpoint): RobotWire {
  if (from.componentId === to.componentId && from.pinId === to.pinId) throw new Error('Une broche ne peut pas être reliée à elle-même.');
  if (project.wires.some((wire) => (endpointKey(wire.from) === endpointKey(from) && endpointKey(wire.to) === endpointKey(to)) || (endpointKey(wire.from) === endpointKey(to) && endpointKey(wire.to) === endpointKey(from)))) throw new Error('Ce câblage existe déjà.');
  const pin = pinById(componentById(project, from.componentId), from.pinId) ?? pinById(componentById(project, to.componentId), to.pinId);
  return { id: uid('wire'), from, to, color: wireColor(pin) };
}

export function wirePath(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const middleX = (from.x + to.x) / 2;
  const middleY = (from.y + to.y) / 2;
  return `M ${from.x} ${from.y} H ${middleX} V ${middleY} H ${to.x} V ${to.y}`;
}

export function createRobotDemo(): RobotProject {
  const project = createEmptyProject();
  project.name = 'Châssis · arrêt à 20 cm';
  project.terrain = 'obstacles';
  const chassis = createPart('cube', [0, 0.65, 0]);
  chassis.name = 'Châssis principal';
  chassis.dimensions = [2.4, 0.35, 1.4];
  chassis.massGrams = 900;
  chassis.color = '#7290a8';
  const leftWheel = createPart('robot-wheel', [0, 0.38, -0.86]);
  leftWheel.name = 'Roue gauche';
  leftWheel.dimensions = [0.72, 0.72, 0.34];
  leftWheel.rotation = [0, 0, 0];
  leftWheel.massGrams = 120;
  leftWheel.joint = 'revolute';
  leftWheel.fixedTo = chassis.id;
  leftWheel.axis = [0, 0, 1];
  const rightWheel = createPart('robot-wheel', [0, 0.38, 0.86]);
  rightWheel.name = 'Roue droite';
  rightWheel.dimensions = [0.72, 0.72, 0.34];
  rightWheel.rotation = [0, 0, 0];
  rightWheel.massGrams = 120;
  rightWheel.joint = 'revolute';
  rightWheel.fixedTo = chassis.id;
  rightWheel.axis = [0, 0, 1];
  const caster = createPart('ball-caster', [-1.0, 0.18, 0]);
  caster.name = 'Roue libre arrière';
  caster.dimensions = [0.36, 0.36, 0.36];
  caster.fixedTo = chassis.id;
  caster.massGrams = 60;
  caster.color = '#8799a8';
  const sensorHousing = createPart('cube', [1.0, 0.75, 0]);
  sensorHousing.name = 'HC-SR04 · housing';
  sensorHousing.dimensions = [0.2, 0.2, 0.5];
  sensorHousing.fixedTo = chassis.id;
  sensorHousing.massGrams = 30;
  sensorHousing.color = '#65d4c4';
  project.parts = [chassis, leftWheel, rightWheel, caster, sensorHousing];

  const arduino = createComponent('arduino');
  const driver = createComponent('l298n');
  const leftMotor = createComponent('dc-motor', leftWheel.id);
  const rightMotor = createComponent('dc-motor', rightWheel.id);
  const ultrasonic = createComponent('ultrasonic', sensorHousing.id);
  const battery = createComponent('battery', chassis.id);
  project.components = [arduino, driver, leftMotor, rightMotor, ultrasonic, battery];
  const wire = (fromComponent: RobotComponent, fromPin: string, toComponent: RobotComponent, toPin: string): void => {
    project.wires.push(createWire(project, { componentId: fromComponent.id, pinId: fromPin }, { componentId: toComponent.id, pinId: toPin }));
  };
  wire(arduino, 'GND', driver, 'GND');
  wire(battery, 'GND', arduino, 'GND');
  wire(battery, 'VCC', driver, '12V');
  wire(arduino, '5V', ultrasonic, 'VCC');
  wire(arduino, 'GND', ultrasonic, 'GND');
  wire(arduino, 'D5', driver, 'ENA');
  wire(arduino, 'D6', driver, 'ENB');
  wire(arduino, 'D2', driver, 'IN1');
  wire(arduino, 'D3', driver, 'IN2');
  wire(arduino, 'D4', driver, 'IN3');
  wire(arduino, 'D7', driver, 'IN4');
  wire(driver, 'OUT1', leftMotor, 'OUT1');
  wire(driver, 'OUT2', leftMotor, 'OUT2');
  wire(driver, 'OUT3', rightMotor, 'OUT1');
  wire(driver, 'OUT4', rightMotor, 'OUT2');
  wire(arduino, 'D8', ultrasonic, 'TRIG');
  wire(arduino, 'D9', ultrasonic, 'ECHO');

  project.code = `#include <Servo.h>
Servo robotServo;
void setup() {
  Serial.begin(9600);
  pinMode(8, OUTPUT);
}
void loop() {
  digitalWrite(8, LOW);
  digitalWrite(8, HIGH);
  unsigned long duration = pulseIn(9, HIGH);
  float distanceCm = duration * 0.0343 / 2.0;
  if (distanceCm < 20) {
    analogWrite(5, 0);
    analogWrite(6, 0);
    Serial.println("STOP 20 cm");
  } else {
    digitalWrite(2, HIGH);
    digitalWrite(3, LOW);
    digitalWrite(4, HIGH);
    digitalWrite(7, LOW);
    analogWrite(5, 180);
    analogWrite(6, 180);
    Serial.println(distanceCm);
  }
  delay(100);
}`;
  const setup = createBlock('setup');
  setup.id = 'demo-setup';
  const loop = createBlock('loop');
  loop.id = 'demo-loop';
  const read = createBlock('read-ultrasonic'); read.pin = 'D8'; read.value = 20;
  const condition = createBlock('if'); condition.value = 20; condition.pin = 'D8';
  const stopLeft = createBlock('motor'); stopLeft.pin = 'D5'; stopLeft.value = 0;
  const stopRight = createBlock('motor'); stopRight.pin = 'D6'; stopRight.directionPins = ['D4', 'D7']; stopRight.value = 0;
  const goLeft = createBlock('motor'); goLeft.pin = 'D5'; goLeft.value = 180;
  const goRight = createBlock('motor'); goRight.pin = 'D6'; goRight.directionPins = ['D4', 'D7']; goRight.value = 180;
  const message = createBlock('serial'); message.value = 'STOP 20 cm';
  const distanceMessage = createBlock('serial'); distanceMessage.value = 'distanceCm'; distanceMessage.raw = true;
  condition.children = [stopLeft, stopRight, message];
  condition.elseChildren = [goLeft, goRight, distanceMessage];
  loop.children = [read, condition, createBlock('wait')];
  project.blocks = [setup, loop];
  return project;
}

export const DEMO_CODE = DEFAULT_CODE;
