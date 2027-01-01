import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { parseStl, type BoundingBoxMm, type StlMeshData } from './stl';
import type { MechFaceColor } from './off';

export interface MechGeometry {
  geometry: BufferGeometry;
  mesh: StlMeshData;
  boundingBoxMm: BoundingBoxMm;
}

/** Convert STL coordinates to a centered Three.js BufferGeometry. */
export function stlToMechGeometry(
  input: ArrayBuffer | Uint8Array,
  faceColors?: MechFaceColor[],
  defaultColor: [number, number, number] = [0.72, 0.76, 0.8],
): MechGeometry {
  const mesh = parseStl(input);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(mesh.positions, 3));
  if (faceColors?.length === mesh.triangleCount) {
    const colors = new Float32Array(mesh.triangleCount * 9);
    faceColors.forEach((faceColor, triangle) => {
      const color = faceColor ?? defaultColor;
      for (let vertex = 0; vertex < 3; vertex += 1) {
        colors.set(color, triangle * 9 + vertex * 3);
      }
    });
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  }
  const center = new Vector3(
    (mesh.boundingBoxMm.min[0] + mesh.boundingBoxMm.max[0]) / 2,
    (mesh.boundingBoxMm.min[1] + mesh.boundingBoxMm.max[1]) / 2,
    (mesh.boundingBoxMm.min[2] + mesh.boundingBoxMm.max[2]) / 2,
  );
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, mesh, boundingBoxMm: mesh.boundingBoxMm };
}
