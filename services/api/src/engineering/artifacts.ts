import { createHash } from 'node:crypto';
import sharp from 'sharp';
import {
  CadKernelError,
  type CadArtifact,
  type CadBuildResult,
  type CadFormat,
} from '@nexus-cad/cad-kernel';
import {
  EngineeringArtifactRequestSchema,
  EngineeringArtifactResultSchema,
  type EngineeringArtifact,
  type EngineeringArtifactFormat,
  type EngineeringArtifactResult,
  type EngineeringBlueprint,
} from '@nexus-cad/unified-kernel';
import { ZodError } from 'zod';
import { AiHttpError, zodIssues } from '../ai/errors.js';
import { buildCadArtifactsIsolated } from './cad-worker.js';

const IMAGE_TRIANGLE_LIMIT = 50_000;
const MAX_ARTIFACT_BYTES = 6_000_000;
const SERVER_EXECUTION_LIMITS = {
  maxSteps: 50_000,
  maxExecutionMs: 2_000,
  maxLoopIterations: 5_000,
  maxCallDepth: 24,
  maxGeometryPolygons: 50_000,
} as const;

const CAD_FORMATS = new Set<EngineeringArtifactFormat>(['stl', 'obj', 'glb', 'jscad']);

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function digest(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function bytesOf(data: CadArtifact['data']): Buffer {
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  return Buffer.from(data);
}

function artifact(format: EngineeringArtifactFormat, mimeType: string, data: string | Buffer): EngineeringArtifact {
  const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  if (bytes.byteLength > MAX_ARTIFACT_BYTES) {
    throw new AiHttpError(413, 'ARTIFACT_TOO_LARGE', `L’artefact ${format} dépasse ${MAX_ARTIFACT_BYTES} octets.`);
  }
  return {
    format,
    mimeType,
    dataBase64: bytes.toString('base64'),
    byteSize: bytes.byteLength,
    sha256: digest(bytes),
  };
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character] ?? character);
}

function colorChannels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function cross(a: number[], b: number[]): number[] {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
}

/** Projection orthographique du maillage réel, sans image de remplacement. */
export function renderEngineeringMeshSvg(build: CadBuildResult, blueprint: EngineeringBlueprint): string {
  if (build.triangleCount > IMAGE_TRIANGLE_LIMIT) {
    throw new AiHttpError(422, 'IMAGE_TRIANGLE_LIMIT', `Le PNG/SVG est limité à ${IMAGE_TRIANGLE_LIMIT} triangles ; exportez STL/GLB pour ce modèle.`);
  }
  const positions = build.mesh.positions;
  const indices = build.mesh.indices;
  if (positions.length < 9 || indices.length < 3 || !build.bounds) {
    throw new AiHttpError(422, 'IMAGE_MESH_INVALID', 'Le maillage ne contient pas de triangles exploitables pour l’image.');
  }
  const [min, max] = [build.bounds.min, build.bounds.max];
  const center = min.map((value, index) => (value + max[index]!) / 2);
  const yaw = Math.PI / 4;
  const pitch = Math.PI / 6;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const projected: Array<{ x: number; y: number; depth: number }> = [];
  for (let index = 0; index < positions.length; index += 3) {
    const x = positions[index]! - center[0]!;
    const y = positions[index + 1]! - center[1]!;
    const z = positions[index + 2]! - center[2]!;
    const rotatedX = x * cosYaw + z * sinYaw;
    const rotatedZ = -x * sinYaw + z * cosYaw;
    projected.push({
      x: rotatedX,
      y: y * cosPitch - rotatedZ * sinPitch,
      depth: y * sinPitch + rotatedZ * cosPitch,
    });
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of projected) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const width = 768;
  const height = 768;
  const margin = 48;
  const scale = Math.min((width - margin * 2) / Math.max(maxX - minX, 1e-9), (height - margin * 2) / Math.max(maxY - minY, 1e-9));
  const offsetX = (width - (maxX - minX) * scale) / 2;
  const offsetY = (height - (maxY - minY) * scale) / 2;
  const screen = projected.map((point) => ({
    ...point,
    x: offsetX + (point.x - minX) * scale,
    y: height - offsetY - (point.y - minY) * scale,
  }));
  const baseColor = colorChannels(blueprint.cad3d?.material.albedo ?? '#4ea1ff');
  const triangles: Array<{ depth: number; points: string; fill: string }> = [];
  for (let index = 0; index < indices.length; index += 3) {
    const ia = indices[index]!;
    const ib = indices[index + 1]!;
    const ic = indices[index + 2]!;
    const a = screen[ia];
    const b = screen[ib];
    const c = screen[ic];
    if (!a || !b || !c) continue;
    const pa = positions.slice(ia * 3, ia * 3 + 3);
    const pb = positions.slice(ib * 3, ib * 3 + 3);
    const pc = positions.slice(ic * 3, ic * 3 + 3);
    const ab = pb.map((value, axis) => value - pa[axis]!);
    const ac = pc.map((value, axis) => value - pa[axis]!);
    const normal = cross(ab, ac);
    const length = Math.hypot(...normal) || 1;
    const light = [0.35, 0.75, 0.55];
    const dot = Math.abs((normal[0]! * light[0]! + normal[1]! * light[1]! + normal[2]! * light[2]!) / length);
    const intensity = 0.45 + 0.55 * Math.min(1, dot);
    const fill = `rgb(${baseColor.map((channel) => Math.max(0, Math.min(255, Math.round(channel * intensity)))).join(',')})`;
    triangles.push({
      depth: (a.depth + b.depth + c.depth) / 3,
      points: [a, b, c].map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' '),
      fill,
    });
  }
  triangles.sort((left, right) => left.depth - right.depth);
  const polygons = triangles.map((triangle) => `<polygon points="${triangle.points}" fill="${triangle.fill}" stroke="${triangle.fill}" stroke-width="0.6"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(blueprint.title)}"><rect width="100%" height="100%" fill="#111923"/><title>${escapeXml(blueprint.title)}</title><desc>Projection orthographique du maillage JSCAD réel.</desc>${polygons}</svg>`;
}

function mapBuildError(error: unknown): never {
  if (error instanceof AiHttpError) throw error;
  if (error instanceof CadKernelError) {
    const status = error.code === 'CAD_TIMEOUT' ? 504
      : error.code.startsWith('CAD_WORKER_') ? 503 : 422;
    throw new AiHttpError(status, error.code, error.message, {
      ...(error.line !== undefined ? { line: error.line } : {}),
      ...(error.column !== undefined ? { column: error.column } : {}),
    });
  }
  if (error instanceof ZodError) {
    throw new AiHttpError(422, 'ENGINEERING_ARTIFACT_REQUEST_INVALID', 'La requête d’artefacts est invalide.', { issues: zodIssues(error) });
  }
  throw new AiHttpError(500, 'ENGINEERING_ARTIFACT_BUILD_FAILED', error instanceof Error ? error.message : 'Construction des artefacts impossible.');
}

/** Construit les fichiers après confirmation HITL, jamais pendant la proposition IA. */
export async function buildEngineeringArtifacts(input: unknown): Promise<EngineeringArtifactResult> {
  const parsed = EngineeringArtifactRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(422, 'ENGINEERING_ARTIFACT_REQUEST_INVALID', 'La requête d’artefacts est invalide.', { issues: zodIssues(parsed.error) });
  }
  const request = parsed.data;
  const cad = request.blueprint.cad3d;
  if (!cad) throw new AiHttpError(422, 'CAD_SECTION_REQUIRED', 'Les artefacts 3D demandent la section cad3d.');
  try {
    const cadFormats = request.formats.filter((format): format is CadFormat => CAD_FORMATS.has(format));
    const build = await buildCadArtifactsIsolated({
      blueprint: cad,
      parameterValues: request.parameterValues,
      execution: { limits: SERVER_EXECUTION_LIMITS },
    }, cadFormats);
    const cadArtifacts = new Map(build.artifacts.map((item) => [item.format, item]));
    let svg: string | undefined;
    const artifacts: EngineeringArtifact[] = [];
    for (const format of request.formats) {
      if (CAD_FORMATS.has(format)) {
        const item = cadArtifacts.get(format as CadFormat);
        if (!item) throw new AiHttpError(500, 'ARTIFACT_MISSING', `L’export ${format} n’a pas été produit.`);
        artifacts.push(artifact(format, item.mimeType, bytesOf(item.data)));
        continue;
      }
      svg ??= renderEngineeringMeshSvg(build, request.blueprint);
      if (format === 'svg') artifacts.push(artifact('svg', 'image/svg+xml; charset=utf-8', svg));
      else {
        const png = await sharp(Buffer.from(svg, 'utf8')).png({ compressionLevel: 9 }).toBuffer();
        artifacts.push(artifact('png', 'image/png', png));
      }
    }
    return EngineeringArtifactResultSchema.parse({
      schemaVersion: 'nexus.engineering-artifacts/v1',
      blueprintDigest: digest(canonicalJson(request.blueprint)),
      artifacts,
      triangleCount: build.triangleCount,
      bounds: build.bounds ? { min: build.bounds.min, max: build.bounds.max } : null,
      parameters: build.parameters,
      hitl: { required: true, status: 'accepted' },
    });
  } catch (error) {
    return mapBuildError(error);
  }
}
