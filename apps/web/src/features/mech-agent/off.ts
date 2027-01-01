export type MechFaceColor = [number, number, number] | null;

/**
 * Read the per-face RGB values emitted by OpenSCAD's ASCII OFF exporter.
 * OpenSCAD writes one triangular face per line and uses 0–255 RGB values.
 * A null entry means that this face has no explicit color in the SCAD source.
 */
export function parseOffFaceColors(input: ArrayBuffer | Uint8Array): MechFaceColor[] {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const lines = new TextDecoder().decode(bytes)
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean);
  const header = lines[0]?.split(/\s+/) ?? [];
  if (header[0] !== 'OFF') throw new Error('La sortie OFF OpenSCAD est invalide.');
  // OpenSCAD emits `OFF 16 24 0` on one line; other exporters put the
  // counts on the following line, so accept both standard layouts.
  const counts = (header.length >= 4 ? header.slice(1, 4) : lines[1]?.split(/\s+/) ?? []).map(Number);
  const [vertexCount, faceCount] = counts;
  if (!Number.isInteger(vertexCount) || !Number.isInteger(faceCount) || vertexCount! < 0 || faceCount! < 0) {
    throw new Error('Les compteurs OFF OpenSCAD sont invalides.');
  }
  let cursor = header.length >= 4 ? 1 : 2;
  const vertexTokens: string[] = [];
  while (vertexTokens.length < vertexCount! * 3 && cursor < lines.length) {
    vertexTokens.push(...lines[cursor]!.split(/\s+/));
    cursor += 1;
  }
  if (vertexTokens.length !== vertexCount! * 3) throw new Error('Les sommets OFF OpenSCAD sont incomplets.');
  if (cursor + faceCount! > lines.length) throw new Error('Les faces OFF OpenSCAD sont incomplètes.');
  const colors: MechFaceColor[] = [];
  for (const line of lines.slice(cursor, cursor + faceCount!)) {
    const values = line.split(/\s+/).map(Number);
    const sides = values[0];
    if (sides !== 3 || values.length < 4 || values.slice(1, 4).some((value) => !Number.isInteger(value) || value < 0)) {
      // A non-triangular OFF cannot be aligned with the triangulated STL.
      return [];
    }
    if (values.length < 7 || values.slice(4, 7).some((value) => !Number.isFinite(value))) {
      colors.push(null);
      continue;
    }
    const rgb = values.slice(4, 7) as number[];
    const scale = rgb.some((value) => value > 1) ? 255 : 1;
    colors.push(rgb.map((value) => Math.max(0, Math.min(1, value / scale))) as [number, number, number]);
  }
  return colors;
}
