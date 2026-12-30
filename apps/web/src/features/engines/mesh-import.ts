import type { CadBuildResult } from '@nexus-cad/cad-kernel';
import { Box3, Mesh, Object3D, Vector3, type BufferGeometry } from 'three';

export type MeshImportFormat = 'glb' | 'gltf' | 'obj' | 'stl';

function geometryFromObject(root: Object3D): CadBuildResult['mesh'] {
  root.updateMatrixWorld(true);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const geometry = child.geometry.clone() as BufferGeometry;
    geometry.applyMatrix4(child.matrixWorld);
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const offset = positions.length / 3;
    for (let index = 0; index < position.count; index += 1) {
      positions.push(position.getX(index), position.getY(index), position.getZ(index));
      normals.push(normal?.getX(index) ?? 0, normal?.getY(index) ?? 1, normal?.getZ(index) ?? 0);
    }
    if (geometry.index) {
      for (let index = 0; index < geometry.index.count; index += 1) indices.push(offset + geometry.index.getX(index));
    } else {
      for (let index = 0; index < position.count; index += 1) indices.push(offset + index);
    }
    geometry.dispose();
  });
  if (!positions.length || indices.length < 3) throw new Error('Le fichier ne contient aucun maillage triangulable.');
  return { positions, normals, indices };
}

async function loadObject(file: File, format: MeshImportFormat): Promise<Object3D> {
  const buffer = await file.arrayBuffer();
  if (format === 'glb') {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    return (await new GLTFLoader().parseAsync(buffer, '')).scene;
  }
  if (format === 'gltf') {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const json = new TextDecoder().decode(buffer);
    JSON.parse(json) as unknown;
    return (await new GLTFLoader().parseAsync(json, '')).scene;
  }
  if (format === 'obj') {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
    return new OBJLoader().parse(new TextDecoder().decode(buffer));
  }
  const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
  const root = new Object3D();
  root.add(new Mesh(new STLLoader().parse(buffer)));
  return root;
}

/** Import a browser-local mesh into the same data contract as the JSCAD worker. */
export async function importMeshFile(file: File): Promise<CadBuildResult> {
  const format = file.name.split('.').at(-1)?.toLowerCase() as MeshImportFormat | undefined;
  if (!format || !['glb', 'gltf', 'obj', 'stl'].includes(format)) {
    throw new Error('Format non pris en charge. Importez un fichier GLB, GLTF, OBJ ou STL.');
  }
  try {
    const root = await loadObject(file, format);
    const mesh = geometryFromObject(root);
    const bounds = new Box3();
    const point = new Vector3();
    for (let index = 0; index < mesh.positions.length; index += 3) {
      point.set(mesh.positions[index] ?? 0, mesh.positions[index + 1] ?? 0, mesh.positions[index + 2] ?? 0);
      bounds.expandByPoint(point);
    }
    return {
      artifacts: [],
      bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
      triangleCount: mesh.indices.length / 3,
      parameters: {},
      mesh,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'fichier illisible';
    throw new Error(`Import ${format.toUpperCase()} impossible : ${detail}. Pour GLTF, utilisez un fichier autonome ou un GLB avec ressources intégrées.`);
  }
}
