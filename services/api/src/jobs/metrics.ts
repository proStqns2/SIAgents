import type { CadBuildResult } from '@nexus-cad/cad-kernel';
import type { JobMetrics } from '@nexus-cad/unified-kernel';

interface Vector3 {
  x: number;
  y: number;
  z: number;
}

function cross(a: Vector3, b: Vector3): Vector3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vector3, b: Vector3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function subtract(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vertexAt(positions: number[], index: number): Vector3 {
  return { x: positions[index * 3]!, y: positions[index * 3 + 1]!, z: positions[index * 3 + 2]! };
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/**
 * Mesure le maillage réel. Les arêtes sont subdivisées aux sommets colinéaires
 * afin de gérer les T-junctions produites par la triangulation JSCAD.
 */
export function measureCadMesh(build: CadBuildResult): Pick<JobMetrics, 'triangles' | 'boundingBoxMm' | 'volumeMm3' | 'manifold'> {
  const boundingBoxMm = build.bounds ? { min: build.bounds.min, max: build.bounds.max } : null;
  const base = { triangles: build.triangleCount, boundingBoxMm };
  const { positions, indices } = build.mesh;
  if (positions.length < 9 || indices.length < 3 || indices.length % 3 !== 0) {
    return { ...base, volumeMm3: null, manifold: false };
  }

  const pointIds = new Map<string, number>();
  const points: Vector3[] = [];
  const rawVertexIds: number[] = [];
  const idFor = (index: number): number => {
    const point = vertexAt(positions, index);
    const key = [point.x, point.y, point.z].map((value) => value.toFixed(5)).join(',');
    const existing = pointIds.get(key);
    if (existing !== undefined) return existing;
    const id = points.length;
    pointIds.set(key, id);
    points.push(point);
    return id;
  };
  for (let index = 0; index < positions.length / 3; index += 1) rawVertexIds.push(idFor(index));

  const rawEdges: Array<{ a: number; b: number }> = [];
  let signedVolume = 0;
  let degenerate = false;
  for (let offset = 0; offset < indices.length; offset += 3) {
    const raw = [indices[offset]!, indices[offset + 1]!, indices[offset + 2]!];
    if (raw.some((index) => !Number.isInteger(index) || index < 0 || index * 3 + 2 >= positions.length)) {
      return { ...base, volumeMm3: null, manifold: false };
    }
    const ids = raw.map((index) => rawVertexIds[index]!);
    if (new Set(ids).size !== 3) degenerate = true;
    const a = vertexAt(positions, raw[0]!);
    const b = vertexAt(positions, raw[1]!);
    const c = vertexAt(positions, raw[2]!);
    signedVolume += dot(a, cross(b, c)) / 6;
    for (const [from, to] of [[ids[0]!, ids[1]!], [ids[1]!, ids[2]!], [ids[2]!, ids[0]!]] as const) {
      if (from === to) continue;
      rawEdges.push({ a: Math.min(from, to), b: Math.max(from, to) });
    }
  }

  // Une vérification exhaustive est bornée pour éviter qu'un maillage hostile
  // ne transforme le contrôle en attaquant algorithmique.
  if (points.length > 6_000 || rawEdges.length > 60_000) {
    return { ...base, volumeMm3: null, manifold: null };
  }
  const edgeCounts = new Map<string, number>();
  for (const { a, b } of rawEdges.values()) {
    const start = points[a]!;
    const end = points[b]!;
    const direction = subtract(end, start);
    const lengthSquared = dot(direction, direction);
    if (lengthSquared <= 1e-16) {
      degenerate = true;
      continue;
    }
    const length = Math.sqrt(lengthSquared);
    const tolerance = 1e-4 * Math.max(1, length);
    const onEdge: Array<{ id: number; t: number }> = [
      { id: a, t: 0 },
      { id: b, t: 1 },
    ];
    for (let id = 0; id < points.length; id += 1) {
      if (id === a || id === b) continue;
      const relative = subtract(points[id]!, start);
      const t = dot(relative, direction) / lengthSquared;
      if (t <= 1e-7 || t >= 1 - 1e-7) continue;
      const perpendicular = subtract(relative, {
        x: direction.x * t,
        y: direction.y * t,
        z: direction.z * t,
      });
      if (Math.hypot(perpendicular.x, perpendicular.y, perpendicular.z) <= tolerance) {
        onEdge.push({ id, t });
      }
    }
    onEdge.sort((left, right) => left.t - right.t);
    for (let index = 1; index < onEdge.length; index += 1) {
      const from = onEdge[index - 1]!.id;
      const to = onEdge[index]!.id;
      if (from === to) continue;
      const key = edgeKey(from, to);
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }
  const manifold = !degenerate && edgeCounts.size > 0 && [...edgeCounts.values()].every((count) => count === 2);
  return {
    ...base,
    volumeMm3: manifold && Number.isFinite(signedVolume) ? Math.abs(signedVolume) : null,
    manifold,
  };
}
