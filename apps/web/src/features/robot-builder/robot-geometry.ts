import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Euler,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TetrahedronGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  TubeGeometry,
  Quaternion,
  Vector2,
  Vector3,
} from 'three';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { Font, FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import helvetiker from 'three/examples/fonts/helvetiker_regular.typeface.json';
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';
import type { RobotPart, RobotProject, SerializedGeometry, ShapeId, Vec3 } from './robot-types';
import { createPart, shapeSize, type PrimitiveShapeId } from './robot-types';

const font = new FontLoader().parse(helvetiker) as Font;

function nonzero(value: number): number {
  return Math.abs(value) < 1e-6 ? 1 : value;
}

/** Centre et normalise une géométrie dans une boîte unité, sans supprimer ses triangles. */
export function normalizeGeometry(source: BufferGeometry): BufferGeometry {
  const geometry = source.clone();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) return geometry;
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.scale(1 / nonzero(size.x), 1 / nonzero(size.y), 1 / nonzero(size.z));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function polygonShape(points: Array<[number, number]>): Shape {
  const shape = new Shape();
  points.forEach(([x, y], index) => index === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y));
  shape.closePath();
  return shape;
}

function starShape(points = 5, outer = 0.5, inner = 0.22): Shape {
  const vertices: Array<[number, number]> = [];
  for (let index = 0; index < points * 2; index += 1) {
    const angle = Math.PI / 2 + index * Math.PI / points;
    const radius = index % 2 === 0 ? outer : inner;
    vertices.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  return polygonShape(vertices);
}

function heartShape(): Shape {
  const shape = new Shape();
  shape.moveTo(0, -0.45);
  shape.bezierCurveTo(-0.75, 0.05, -0.45, 0.55, 0, 0.25);
  shape.bezierCurveTo(0.45, 0.55, 0.75, 0.05, 0, -0.45);
  return shape;
}

function extruded(shape: Shape, depth = 0.2): BufferGeometry {
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
}

function primitiveBase(shape: PrimitiveShapeId, text?: string): BufferGeometry {
  switch (shape) {
    case 'cube': return new BoxGeometry(1, 1, 1);
    case 'sphere': return new SphereGeometry(0.5, 32, 20);
    case 'cylinder': return new CylinderGeometry(0.5, 0.5, 1, 32);
    case 'cone': return new ConeGeometry(0.5, 1, 32);
    case 'long-box': return new BoxGeometry(2, 0.5, 0.5);
    case 'plane': {
      const geometry = new PlaneGeometry(2, 2);
      geometry.rotateX(-Math.PI / 2);
      return geometry;
    }
    case 'torus': return new TorusGeometry(0.35, 0.15, 16, 48);
    case 'capsule': return new CapsuleGeometry(0.35, 0.7, 8, 24);
    case 'text-3d': return new TextGeometry(text || 'NEXUS', { font, size: 1, depth: 0.2, curveSegments: 8 });
    case 'tetrahedron': return new TetrahedronGeometry(0.6);
    case 'octahedron': return new OctahedronGeometry(0.6);
    case 'dodecahedron': return new DodecahedronGeometry(0.6);
    case 'icosahedron': return new IcosahedronGeometry(0.6);
    case 'triangle-prism': return new CylinderGeometry(0.5, 0.5, 1, 3);
    case 'hexagon-prism': return new CylinderGeometry(0.5, 0.5, 1, 6);
    case 'pyramid': return new ConeGeometry(0.5, 1, 4);
    case 'five-sided-pyramid': return new ConeGeometry(0.5, 1, 5);
    case 'half-sphere': return new SphereGeometry(0.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    case 'round-roof': {
      const geometry = new CylinderGeometry(0.5, 0.5, 1, 32, 1, false, 0, Math.PI);
      geometry.rotateZ(Math.PI / 2);
      return geometry;
    }
    case 'wedge': return extruded(polygonShape([[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5]]), 1);
    case 'tube': return new TorusGeometry(0.32, 0.18, 16, 48);
    case 'polygon': return extruded(polygonShape(Array.from({ length: 6 }, (_, index) => {
      const angle = index * Math.PI / 3;
      return [Math.cos(angle) * 0.5, Math.sin(angle) * 0.5] as [number, number];
    })));
    case 'paraboloid': {
      const points = Array.from({ length: 18 }, (_, index) => {
        const y = index / 17;
        return new Vector2(0.05 + y * y * 0.45, y - 0.5);
      });
      return new LatheGeometry(points, 32);
    }
    case 'star': return extruded(starShape());
    case 'heart': return extruded(heartShape());
    case 'scribble': {
      const curve = new CatmullRomCurve3([
        new Vector3(-0.5, 0, 0), new Vector3(-0.2, 0.35, 0.1), new Vector3(0.1, -0.3, -0.1),
        new Vector3(0.4, 0.25, 0.1), new Vector3(0.5, -0.1, 0),
      ]);
      return new TubeGeometry(curve, 48, 0.07, 8, false);
    }
    case 'robot-wheel':
    case 'mecanum-wheel-a':
    case 'mecanum-wheel-b': {
      const geometry = new CylinderGeometry(0.5, 0.5, 0.35, 32);
      geometry.rotateX(Math.PI / 2);
      return geometry;
    }
    case 'ball-caster': return new SphereGeometry(0.5, 24, 16);
    case 'spur-gear': {
      const teeth = 12;
      const points: Array<[number, number]> = [];
      for (let index = 0; index < teeth * 4; index += 1) {
        const angle = index * Math.PI * 2 / (teeth * 4);
        const radius = index % 4 < 2 ? 0.5 : 0.38;
        points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
      }
      return extruded(polygonShape(points), 0.15);
    }
    case 'bolt':
    case 'screw': {
      const group = new Group();
      const shaft = new CylinderGeometry(0.16, 0.16, 0.8, 16);
      shaft.translate(0, -0.1, 0);
      const head = new CylinderGeometry(0.32, 0.32, 0.22, 6);
      head.translate(0, 0.4, 0);
      // Merge by using a single geometry with groups through BufferGeometryUtils is
      // unnecessary for rendering: return the shaft and add the head in PartObject.
      group.add(new Mesh(shaft), new Mesh(head));
      return mergeGeometries(group);
    }
    case 'star-knot': return new TorusKnotGeometry(0.35, 0.12, 64, 8);
    default: return new BoxGeometry(1, 1, 1);
  }
}

// Keep the mechanical bolt/screw as one real BufferGeometry without adding a
// second geometry dependency to the public API.
function mergeGeometries(group: Group): BufferGeometry {
  const geometries: BufferGeometry[] = [];
  group.traverse((object) => {
    if (object instanceof Mesh) geometries.push(object.geometry.clone());
  });
  if (!geometries.length) return new BoxGeometry(1, 1, 1);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  geometries.forEach((geometry) => {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    for (let index = 0; index < position.count; index += 1) {
      positions.push(position.getX(index), position.getY(index), position.getZ(index));
      normals.push(normal?.getX(index) ?? 0, normal?.getY(index) ?? 1, normal?.getZ(index) ?? 0);
    }
    if (geometry.index) {
      for (let index = 0; index < geometry.index.count; index += 1) indices.push(geometry.index.getX(index) + offset);
    } else {
      for (let index = 0; index < position.count; index += 1) indices.push(index + offset);
    }
    offset += position.count;
    geometry.dispose();
  });
  const merged = new BufferGeometry();
  merged.setAttribute('position', new Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  return merged;
}

export function geometryForPart(part: RobotPart): BufferGeometry {
  if (part.shape === 'csg' && part.geometry) return geometryFromSerialized(part.geometry, part.dimensions);
  if (part.shape === 'imported') return new BoxGeometry(...part.dimensions);
  if (part.shape === 'csg') throw new Error('Geometry CSG missing');
  const base = primitiveBase(part.shape, part.text);
  const normalized = normalizeGeometry(base);
  base.dispose();
  normalized.scale(...part.dimensions);
  normalized.computeBoundingBox();
  normalized.computeBoundingSphere();
  return normalized;
}

export function geometryFromSerialized(serialized: SerializedGeometry, dimensions: Vec3): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(serialized.positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(serialized.normals, 3));
  geometry.setIndex(serialized.indices);
  geometry.scale(...dimensions);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function serializeGeometry(source: BufferGeometry): { geometry: SerializedGeometry; dimensions: Vec3; center: Vec3 } {
  const normalized = normalizeGeometry(source);
  const box = normalized.boundingBox;
  const originalBox = source.boundingBox ?? (source.computeBoundingBox(), source.boundingBox);
  const size = originalBox?.getSize(new Vector3()) ?? new Vector3(1, 1, 1);
  const center = originalBox?.getCenter(new Vector3()) ?? new Vector3();
  const position = normalized.getAttribute('position');
  const normal = normalized.getAttribute('normal');
  const indices = normalized.index
    ? Array.from({ length: normalized.index.count }, (_, index) => normalized.index?.getX(index) ?? 0)
    : Array.from({ length: position.count }, (_, index) => index);
  const result: SerializedGeometry = {
    positions: Array.from({ length: position.count * 3 }, (_, index) => position.array[index] ?? 0),
    normals: Array.from({ length: position.count * 3 }, (_, index) => normal?.array[index] ?? 0),
    indices,
  };
  normalized.dispose();
  return {
    geometry: result,
    dimensions: [nonzero(size.x), nonzero(size.y), nonzero(size.z)],
    center: [center.x, center.y, center.z],
  };
}

export function partFromGeometry(geometry: BufferGeometry, name = 'CSG solid'): RobotPart {
  geometry.computeBoundingBox();
  const serialized = serializeGeometry(geometry);
  const part = createPart('cube', serialized.center);
  part.name = name;
  part.shape = 'csg';
  part.dimensions = serialized.dimensions;
  part.geometry = serialized.geometry;
  part.collider = 'mesh';
  part.position = serialized.center;
  return part;
}

function worldGeometry(part: RobotPart): BufferGeometry {
  if (part.shape === 'imported') throw new Error('Le CSG sur un import nécessite d’abord de convertir ce modèle en maillage.');
  const geometry = geometryForPart(part);
  const transform = new Matrix4().compose(
    new Vector3(...part.position),
    new Quaternion().setFromEuler(new Euler(...part.rotation)),
    new Vector3(1, 1, 1),
  );
  geometry.applyMatrix4(transform);
  return geometry;
}

export type BooleanOperation = 'union' | 'subtract' | 'intersect';

export function booleanParts(parts: RobotPart[], firstId: string, secondId: string, operation: BooleanOperation): RobotPart[] {
  const first = parts.find((part) => part.id === firstId);
  const second = parts.find((part) => part.id === secondId);
  if (!first || !second || first.id === second.id) throw new Error('Sélectionnez deux pièces distinctes.');
  const geometryA = worldGeometry(first);
  const geometryB = worldGeometry(second);
  const brushA = new Brush(geometryA);
  const brushB = new Brush(geometryB);
  const evaluator = new Evaluator();
  const csgOperation = operation === 'union' ? ADDITION : operation === 'intersect' ? INTERSECTION : SUBTRACTION;
  const result = evaluator.evaluate(brushA, brushB, csgOperation);
  const resultGeometry = result.geometry as BufferGeometry;
  resultGeometry.computeBoundingBox();
  const part = partFromGeometry(resultGeometry, `${operation === 'union' ? 'Union' : operation === 'intersect' ? 'Intersection' : 'Soustraction'} · ${first.name} / ${second.name}`);
  part.material = first.material;
  part.color = first.color;
  part.massGrams = first.massGrams + second.massGrams;
  geometryA.dispose();
  geometryB.dispose();
  resultGeometry.dispose();
  brushA.disposeCacheData();
  brushB.disposeCacheData();
  result.disposeCacheData();
  return [...parts.filter((item) => item.id !== firstId && item.id !== secondId), part];
}

export function slicePart(parts: RobotPart[], id: string): RobotPart[] {
  const part = parts.find((item) => item.id === id);
  if (!part) throw new Error('Sélectionnez une pièce à découper.');
  const cutter = createPart('cube', [part.position[0], part.position[1] + part.dimensions[1], part.position[2]]);
  cutter.dimensions = [part.dimensions[0] * 2, part.dimensions[1] * 2, part.dimensions[2] * 2];
  return booleanParts([...parts, cutter], id, cutter.id, 'subtract').filter((item) => item.id !== cutter.id);
}

export function extrudePart(parts: RobotPart[], id: string): RobotPart[] {
  const part = parts.find((item) => item.id === id);
  if (!part || part.shape === 'imported' || part.shape === 'csg') throw new Error('Extrusion disponible pour les formes 2D natives.');
  if (!['polygon', 'star', 'heart', 'scribble', 'wedge'].includes(part.shape)) throw new Error('Cette pièce n’a pas de contour 2D extrudable.');
  return parts.map((item) => item.id === id ? { ...item, name: `Extrudé · ${item.name}`, dimensions: [item.dimensions[0], item.dimensions[1], Math.max(0.2, item.dimensions[2] * 2)] as Vec3 } : item);
}

export function materialForPart(part: RobotPart): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: part.color,
    metalness: part.material === 'metal' ? 0.82 : part.material === 'plastic' ? 0.12 : 0.02,
    roughness: part.material === 'metal' ? 0.28 : part.material === 'plastic' ? 0.42 : 0.88,
    side: part.shape === 'plane' ? DoubleSide : undefined,
  });
}

function normalizeImported(object: Object3D, dimensions: Vec3): Group {
  object.updateMatrixWorld(true);
  const box = new Box3().setFromObject(object);
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const wrapper = new Group();
  object.position.sub(center);
  wrapper.add(object);
  wrapper.scale.set(1 / nonzero(size.x), 1 / nonzero(size.y), 1 / nonzero(size.z));
  wrapper.scale.multiply(new Vector3(...dimensions));
  return wrapper;
}

export async function loadImportedObject(part: RobotPart, project: RobotProject): Promise<Group> {
  const asset = project.library.find((item) => item.id === part.assetId);
  if (!asset || asset.format === 'sketch') throw new Error(`Asset introuvable pour ${part.name}.`);
  let object: Object3D;
  if (asset.format === 'glb' || asset.format === 'gltf') {
    object = (await new GLTFLoader().loadAsync(asset.dataUrl)).scene;
  } else if (asset.format === 'stl') {
    object = new Mesh(await new STLLoader().loadAsync(asset.dataUrl), materialForPart(part));
  } else {
    const svg = await new SVGLoader().loadAsync(asset.dataUrl);
    const group = new Group();
    svg.paths.forEach((path) => {
      SVGLoader.createShapes(path).forEach((shape) => {
        group.add(new Mesh(new ShapeGeometry(shape), materialForPart(part)));
      });
    });
    object = group;
  }
  return normalizeImported(object, part.dimensions);
}

export async function buildExportGroup(project: RobotProject): Promise<Group> {
  const group = new Group();
  for (const part of project.parts) {
    let object: Object3D;
    if (part.shape === 'imported') {
      object = await loadImportedObject(part, project);
    } else {
      object = new Mesh(geometryForPart(part), materialForPart(part));
    }
    object.position.set(...part.position);
    object.rotation.set(...part.rotation);
    group.add(object);
  }
  return group;
}

export function disposeObject(object: Object3D): void {
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => material.dispose());
  });
}

export function defaultDimensions(shape: PrimitiveShapeId): Vec3 {
  return shapeSize(shape);
}
