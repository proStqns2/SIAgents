// Référencement ambient requis par le tsconfig Vite qui suit ce fichier.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./jscad-modules.ts" />
import modeling from '@jscad/modeling';
import objSerializer from '@jscad/obj-serializer';
import stlSerializer from '@jscad/stl-serializer';
import type { CadBlueprint } from '@nexus-cad/unified-kernel';
import earcut from 'earcut';
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { CadKernelError } from './errors.js';
import { ensureFileReader } from './file-reader.js';
import { executeJscadProgram, type JscadExecutionOptions } from './interpreter.js';
import { parseSafeJscadSource } from './source-policy.js';

export type CadFormat = 'stl' | 'obj' | 'glb' | 'jscad';

export interface JscadPolygon {
  vertices: number[][];
  plane?: number[];
}

export interface JscadGeometry {
  type?: string;
  polygons: JscadPolygon[];
  transforms?: unknown[];
}

export interface CadExecutionInput {
  blueprint: CadBlueprint;
  parameterValues?: Record<string, number>;
  /** Limites optionnelles pour les tests ou un runner serveur isolé. */
  execution?: JscadExecutionOptions;
}

export interface CadExecutionResult {
  geometry: JscadGeometry;
  parameters: Record<string, number>;
}

export interface CadArtifact {
  format: CadFormat;
  mimeType: string;
  data: string | Uint8Array | ArrayBuffer;
}

export interface CadMeshData {
  positions: number[];
  normals: number[];
  indices: number[];
}

export interface CadBuildResult {
  artifacts: CadArtifact[];
  bounds: { min: [number, number, number]; max: [number, number, number] } | null;
  triangleCount: number;
  parameters: Record<string, number>;
  mesh: CadMeshData;
}

const jscad = Object.freeze({
  primitives: modeling.primitives,
  // Certains orchestrateurs Make regroupent translate avec les booléens.
  // L’alias reste limité à cette fonction et aux API déjà validées.
  booleans: Object.freeze({ ...modeling.booleans, translate: modeling.transforms.translate }),
  transforms: modeling.transforms,
  extrusions: modeling.extrusions,
  expansions: modeling.expansions,
  measurements: modeling.measurements,
});

const api: Record<string, unknown> = {
  ...modeling.primitives,
  ...modeling.booleans,
  ...modeling.transforms,
  ...modeling.extrusions,
  ...modeling.expansions,
  ...modeling.measurements,
  difference: modeling.booleans.subtract,
  intersection: modeling.booleans.intersect,
  // Namespace utilisé par les sources JSCAD classiques :
  // const { cuboid } = jscad.primitives.
  jscad,
};
const apiNames = Object.keys(api);

function parameterValues(blueprint: CadBlueprint, overrides: Record<string, number> = {}): Record<string, number> {
  if (typeof overrides !== 'object' || overrides === null || Array.isArray(overrides)) {
    throw new CadKernelError('INVALID_PARAMETER', 'Les surcharges de paramètres doivent être un objet.');
  }
  const definitions = new Map(blueprint.parameters.map((parameter) => [parameter.name, parameter]));
  for (const name of Object.keys(overrides)) {
    if (!definitions.has(name)) throw new CadKernelError('UNKNOWN_PARAMETER', `Paramètre inconnu : ${name}.`);
  }
  // Null prototype : params.constructor/prototype ne peuvent pas exposer les
  // constructeurs natifs même si une source tente un accès hérité.
  const values = Object.create(null) as Record<string, number>;
  for (const parameter of blueprint.parameters) {
    const value = overrides[parameter.name] ?? parameter.default;
    if (!Number.isFinite(value)) throw new CadKernelError('INVALID_PARAMETER', `${parameter.name} doit être fini.`);
    if (parameter.min !== undefined && value < parameter.min) throw new CadKernelError('PARAMETER_OUT_OF_RANGE', `${parameter.name} est inférieur à min.`);
    if (parameter.max !== undefined && value > parameter.max) throw new CadKernelError('PARAMETER_OUT_OF_RANGE', `${parameter.name} est supérieur à max.`);
    values[parameter.name] = value;
  }
  return values;
}

function isGeometry(value: unknown): value is JscadGeometry {
  if (typeof value !== 'object' || value === null) return false;
  if (!modeling.geometries.geom3.isA(value)) return false;
  const candidate = value as { polygons?: unknown };
  return Array.isArray(candidate.polygons)
    && candidate.polygons.every((polygon) => typeof polygon === 'object' && polygon !== null
      && Array.isArray((polygon as { vertices?: unknown }).vertices));
}

/** Exécute uniquement le sous-ensemble JSCAD injecté, sans compilation dynamique. */
export function executeCad(input: CadExecutionInput): CadExecutionResult {
  const { blueprint } = input;
  const program = parseSafeJscadSource(
    blueprint.sourceCode,
    blueprint.parameters.map((parameter) => parameter.name),
    apiNames,
  );
  const values = parameterValues(blueprint, input.parameterValues);
  let geometry: unknown;
  try {
    geometry = executeJscadProgram(program, values, api, input.execution);
  } catch (error) {
    if (error instanceof CadKernelError) throw error;
    throw new CadKernelError('JSCAD_EXECUTION_ERROR', `Exécution JSCAD impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}.`);
  }
  if (typeof geometry === 'object' && geometry !== null && 'then' in geometry) {
    throw new CadKernelError('ASYNC_NOT_SUPPORTED', 'Une fonction main asynchrone n’est pas acceptée.');
  }
  if (!isGeometry(geometry)) {
    throw new CadKernelError('INVALID_GEOMETRY', 'main(params) doit retourner une géométrie JSCAD 3D solide.');
  }
  return { geometry, parameters: values };
}

function cross(a: number[], b: number[]): number[] {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
}

function polygonNormal(polygon: JscadPolygon): number[] {
  if (polygon.plane && polygon.plane.length >= 3) return polygon.plane.slice(0, 3);
  const vertices = polygon.vertices;
  for (let index = 1; index < vertices.length - 1; index += 1) {
    const first = vertices[0]!;
    const second = vertices[index]!;
    const third = vertices[index + 1]!;
    const normal = cross(
      [second[0]! - first[0]!, second[1]! - first[1]!, second[2]! - first[2]!],
      [third[0]! - first[0]!, third[1]! - first[1]!, third[2]! - first[2]!],
    );
    if (Math.hypot(...normal) > 1e-12) return normal;
  }
  throw new CadKernelError('DEGENERATE_POLYGON', 'Un polygone JSCAD est dégénéré.');
}

/** Convertit les polygones JSCAD en triangles Three.js sans géométrie factice. */
export function geometryToBufferGeometry(geometry: JscadGeometry): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const polygon of geometry.polygons) {
    if (polygon.vertices.length < 3) continue;
    const normal = polygonNormal(polygon);
    const drop = normal.reduce((best, value, index) => Math.abs(value) > Math.abs(normal[best] ?? 0) ? index : best, 0);
    const axes = [0, 1, 2].filter((axis) => axis !== drop);
    const coordinates = polygon.vertices.flatMap((vertex) => [vertex[axes[0]!]!, vertex[axes[1]!]!]);
    const triangles = earcut(coordinates, undefined, 2);
    if (triangles.length === 0) throw new CadKernelError('TRIANGULATION_FAILED', 'Triangulation d’un polygone JSCAD impossible.');
    const offset = positions.length / 3;
    for (const vertex of polygon.vertices) positions.push(vertex[0]!, vertex[1]!, vertex[2]!);
    for (let index = 0; index < triangles.length; index += 3) {
      const a = triangles[index]!;
      const b = triangles[index + 1]!;
      const c = triangles[index + 2]!;
      const pa = polygon.vertices[a]!;
      const pb = polygon.vertices[b]!;
      const pc = polygon.vertices[c]!;
      const ab = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
      const ac = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
      const triangleNormal = cross(ab, ac);
      const orientation = triangleNormal.reduce((sum, value, axis) => sum + value * normal[axis]!, 0);
      if (orientation < 0) indices.push(offset + a, offset + c, offset + b);
      else indices.push(offset + a, offset + b, offset + c);
    }
  }
  if (indices.length === 0) throw new CadKernelError('EMPTY_MESH', 'La géométrie ne contient aucun triangle exploitable.');
  const result = new BufferGeometry();
  result.setAttribute('position', new Float32BufferAttribute(positions, 3));
  result.setIndex(indices);
  result.computeVertexNormals();
  result.computeBoundingBox();
  return result;
}

export function geometryToMesh(geometry: JscadGeometry, blueprint: CadBlueprint): Mesh {
  const material = new MeshStandardMaterial({
    color: new Color(blueprint.material.albedo),
    metalness: blueprint.material.metalness,
    roughness: blueprint.material.roughness,
  });
  const mesh = new Mesh(geometryToBufferGeometry(geometry), material);
  mesh.name = 'JSCAD geometry';
  return mesh;
}

export async function geometryToGlb(geometry: JscadGeometry, blueprint: CadBlueprint): Promise<ArrayBuffer> {
  ensureFileReader();
  const mesh = geometryToMesh(geometry, blueprint);
  try {
    const result = await new GLTFExporter().parseAsync(mesh, { binary: true, onlyVisible: false });
    if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter n’a pas produit de GLB binaire.');
    return result;
  } finally {
    mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
  }
}

/** Construit les artefacts demandés depuis la même exécution JSCAD. */
export async function buildCadArtifacts(
  input: CadExecutionInput,
  formats: CadFormat[],
): Promise<CadBuildResult> {
  const { geometry, parameters } = executeCad(input);
  const artifacts: CadArtifact[] = [];
  for (const format of new Set(formats)) {
    if (format === 'stl') {
      const chunks = stlSerializer.serialize({ binary: false }, geometry);
      const data = Array.isArray(chunks) ? chunks.join('') : chunks;
      if (typeof data !== 'string') throw new CadKernelError('EXPORT_INVALID', 'Le serializer STL ASCII n’a pas produit de texte.');
      artifacts.push({ format, mimeType: 'model/stl', data });
    } else if (format === 'obj') {
      const chunks = objSerializer.serialize({}, geometry);
      const data = Array.isArray(chunks) ? chunks.join('') : chunks;
      artifacts.push({ format, mimeType: 'text/plain', data });
    } else if (format === 'jscad') {
      artifacts.push({ format, mimeType: 'text/plain', data: input.blueprint.sourceCode });
    } else if (format === 'glb') {
      artifacts.push({ format, mimeType: 'model/gltf-binary', data: await geometryToGlb(geometry, input.blueprint) });
    }
  }
  const buffer = geometryToBufferGeometry(geometry);
  const bounds = buffer.boundingBox ? {
    min: [buffer.boundingBox.min.x, buffer.boundingBox.min.y, buffer.boundingBox.min.z] as [number, number, number],
    max: [buffer.boundingBox.max.x, buffer.boundingBox.max.y, buffer.boundingBox.max.z] as [number, number, number],
  } : null;
  const triangleCount = (buffer.index?.count ?? buffer.getAttribute('position').count) / 3;
  const position = buffer.getAttribute('position');
  const normal = buffer.getAttribute('normal');
  const mesh: CadMeshData = {
    positions: Array.from(position.array),
    normals: Array.from(normal.array),
    indices: Array.from(buffer.index?.array ?? []),
  };
  buffer.dispose();
  return { artifacts, bounds, triangleCount, parameters, mesh };
}
