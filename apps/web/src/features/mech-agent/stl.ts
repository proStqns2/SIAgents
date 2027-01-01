export type Vec3Tuple = [number, number, number];

export interface BoundingBoxMm {
  min: Vec3Tuple;
  max: Vec3Tuple;
  size: Vec3Tuple;
}

export interface StlMeshData {
  positions: Float32Array;
  triangleCount: number;
  boundingBoxMm: BoundingBoxMm;
  volumeMm3: number;
}

export class StlMeshError extends Error {
  readonly code: 'EMPTY_MESH' | 'INVALID_STL';

  constructor(code: 'EMPTY_MESH' | 'INVALID_STL', message: string) {
    super(message);
    this.name = 'StlMeshError';
    this.code = code;
  }
}

function emptyBounds(): { min: Vec3Tuple; max: Vec3Tuple } {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
}

function finishMesh(
  positions: Float32Array,
  triangleCount: number,
  bounds: { min: Vec3Tuple; max: Vec3Tuple },
  volumeMm3: number,
): StlMeshData {
  if (triangleCount === 0 || !positions.length) {
    throw new StlMeshError('EMPTY_MESH', 'OpenSCAD a produit un maillage de 0 triangle.');
  }
  if (!bounds.min.every(Number.isFinite) || !bounds.max.every(Number.isFinite)) {
    throw new StlMeshError('INVALID_STL', 'Le maillage STL ne contient pas de coordonnées finies.');
  }
  return {
    positions,
    triangleCount,
    boundingBoxMm: {
      min: [...bounds.min],
      max: [...bounds.max],
      size: bounds.max.map((value, index) => value - bounds.min[index]!) as Vec3Tuple,
    },
    volumeMm3: Math.abs(volumeMm3),
  };
}

function parseAsciiStl(text: string): StlMeshData {
  const positions: number[] = [];
  const bounds = emptyBounds();
  let volume = 0;
  const vertexPattern = /vertex\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/gi;
  const vertices: Vec3Tuple[] = [];
  let match: RegExpExecArray | null;
  while ((match = vertexPattern.exec(text)) !== null) {
    const vertex: Vec3Tuple = [Number(match[1]), Number(match[2]), Number(match[3])];
    vertices.push(vertex);
    positions.push(...vertex);
    for (let axis = 0; axis < 3; axis += 1) {
      bounds.min[axis] = Math.min(bounds.min[axis]!, vertex[axis]!);
      bounds.max[axis] = Math.max(bounds.max[axis]!, vertex[axis]!);
    }
    if (vertices.length === 3) {
      const [a, b, c] = vertices;
      volume += (
        a![0] * (b![1] * c![2] - b![2] * c![1])
        + a![1] * (b![2] * c![0] - b![0] * c![2])
        + a![2] * (b![0] * c![1] - b![1] * c![0])
      ) / 6;
      vertices.length = 0;
    }
  }
  if (!positions.length) throw new StlMeshError('INVALID_STL', 'STL illisible : aucun sommet trouvé.');
  return finishMesh(new Float32Array(positions), positions.length / 9, bounds, volume);
}

/** Parse binary STL (and a standards-compliant ASCII fallback). */
export function parseStl(input: ArrayBuffer | Uint8Array): StlMeshData {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 84) {
    const text = new TextDecoder().decode(bytes);
    if (/solid\b/i.test(text)) return parseAsciiStl(text);
    throw new StlMeshError('INVALID_STL', 'STL binaire trop court.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triangleCount = view.getUint32(80, true);
  const expectedLength = 84 + triangleCount * 50;
  if (expectedLength !== bytes.byteLength) {
    const text = new TextDecoder().decode(bytes);
    if (/solid\b/i.test(text) && /vertex\s+/i.test(text)) return parseAsciiStl(text);
    throw new StlMeshError('INVALID_STL', `STL binaire invalide : ${triangleCount} triangles annoncés, ${bytes.byteLength} octets reçus.`);
  }
  if (triangleCount === 0) throw new StlMeshError('EMPTY_MESH', 'OpenSCAD a produit un maillage de 0 triangle.');

  const positions = new Float32Array(triangleCount * 9);
  const bounds = emptyBounds();
  let volume = 0;
  let offset = 84;
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    // Skip the normal; Three.js recomputes smooth normals after centering.
    offset += 12;
    const triangleVertices: Vec3Tuple[] = [];
    for (let vertex = 0; vertex < 3; vertex += 1) {
      const point: Vec3Tuple = [0, 0, 0];
      for (let axis = 0; axis < 3; axis += 1) {
        const value = view.getFloat32(offset, true);
        offset += 4;
        if (!Number.isFinite(value)) throw new StlMeshError('INVALID_STL', 'Coordonnée STL non finie.');
        point[axis] = value;
        positions[triangle * 9 + vertex * 3 + axis] = value;
        bounds.min[axis] = Math.min(bounds.min[axis]!, value);
        bounds.max[axis] = Math.max(bounds.max[axis]!, value);
      }
      triangleVertices.push(point);
    }
    const [a, b, c] = triangleVertices;
    volume += (
      a![0] * (b![1] * c![2] - b![2] * c![1])
      + a![1] * (b![2] * c![0] - b![0] * c![2])
      + a![2] * (b![0] * c![1] - b![1] * c![0])
    ) / 6;
    offset += 2; // attribute byte count
  }
  return finishMesh(positions, triangleCount, bounds, volume);
}

/** Convert a parsed mesh to the binary STL format required by the export. */
export function binaryStlFromMesh(mesh: StlMeshData): ArrayBuffer {
  const triangleCount = mesh.triangleCount;
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode('OpenSCAD Model - MechAgent');
  new Uint8Array(buffer, 0, Math.min(header.length, 80)).set(header.subarray(0, 80));
  view.setUint32(80, triangleCount, true);
  let offset = 84;
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const point = (vertex: number): Vec3Tuple => [
      mesh.positions[triangle * 9 + vertex * 3]!,
      mesh.positions[triangle * 9 + vertex * 3 + 1]!,
      mesh.positions[triangle * 9 + vertex * 3 + 2]!,
    ];
    const a = point(0);
    const b = point(1);
    const c = point(2);
    const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
    const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length; ny /= length; nz /= length;
    for (const value of [nx, ny, nz]) { view.setFloat32(offset, value, true); offset += 4; }
    for (const vertex of [a, b, c]) {
      for (const value of vertex) { view.setFloat32(offset, value, true); offset += 4; }
    }
    view.setUint16(offset, 0, true); offset += 2;
  }
  return buffer;
}

export function formatVolume(volumeMm3: number): string {
  if (!Number.isFinite(volumeMm3)) return '—';
  if (volumeMm3 >= 1_000_000) return `${(volumeMm3 / 1_000_000).toFixed(2)} L`;
  if (volumeMm3 >= 1_000) return `${(volumeMm3 / 1_000).toFixed(2)} cm³`;
  return `${volumeMm3.toFixed(1)} mm³`;
}
