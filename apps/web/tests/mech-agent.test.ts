import { describe, expect, it } from 'vitest';
import {
  MechGenerationResultSchema,
  MechRequestSchema,
} from '@nexus-cad/unified-kernel';
import {
  createDxfProjectionCode,
  findScadAssignments,
  parseOpenScadError,
  parseScadParameters,
  scadParameterArguments,
  withScadParameterValues,
} from '../src/features/mech-agent/scad-parser';
import { binaryStlFromMesh, parseStl, StlMeshError } from '../src/features/mech-agent/stl';
import { parseOffFaceColors } from '../src/features/mech-agent/off';
import { computeMechMass, resolveMechMaterial } from '../src/features/mech-agent/materials';
import { MECH_PRESETS } from '../src/features/mech-agent/presets';

const validGeneration = {
  scadCode: 'length = 80; // [40:5:120]\ncube([length, 10, 5]);',
  title: 'Plaque test',
  summaryFr: 'Plaque paramétrique de test.',
  parameters: [{ name: 'length', label: 'Longueur', type: 'number', value: 80, min: 40, max: 120, step: 5, unit: 'mm', group: 'Dimensions' }],
  materialDefault: 'pla',
  warnings: [],
  providerUsed: 'gemini',
  modelUsed: 'test-model',
} as const;

function binaryCubeStl(): ArrayBuffer {
  const vertices = [
    [0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0],
    [0, 0, 10], [10, 0, 10], [10, 10, 10], [0, 10, 10],
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
    [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
  ];
  const buffer = new ArrayBuffer(84 + faces.length * 50);
  const view = new DataView(buffer);
  view.setUint32(80, faces.length, true);
  let offset = 84;
  for (const face of faces) {
    offset += 12;
    for (const index of face) {
      for (const coordinate of vertices[index]!) {
        view.setFloat32(offset, coordinate, true);
        offset += 4;
      }
    }
    offset += 2;
  }
  return buffer;
}

describe('MechAgent SCAD parser', () => {
  const source = `// length = 999;\nlength = 80; // [40:5:120]\nenabled = true;\nfinish = "petg"; // [pla:abs:petg]\npaint = "#ff0000"; // [color]\nmodule internal() {\n  hidden = 4;\n  cube([length, 2, 2]);\n}\ntext = "brace { not code }";`;
  it('lit les variables top-level et les annotations Customizer', () => {
    const parameters = parseScadParameters(source);
    expect(parameters.map((parameter) => parameter.name)).toEqual(['length', 'enabled', 'finish', 'paint', 'text']);
    expect(parameters[0]).toMatchObject({ type: 'number', value: 80, min: 40, max: 120, step: 5, unit: 'mm' });
    expect(parameters[1]).toMatchObject({ type: 'boolean', value: true });
    expect(parameters[2]).toMatchObject({ type: 'select', value: 'petg', options: [{ value: 'pla', label: 'pla' }, { value: 'abs', label: 'abs' }, { value: 'petg', label: 'petg' }] });
    expect(parameters[3]).toMatchObject({ type: 'color', value: '#ff0000' });
    expect(parameters.some((parameter) => parameter.name === 'hidden')).toBe(false);
  });
  it('ignore les assignments dans les boucles et les appels', () => {
    const source = 'for (index = 0; index < 3; index += 1) cube([1, 1, 1]);\nsize = 2;';
    expect(parseScadParameters(source).map((parameter) => parameter.name)).toEqual(['size']);
  });
  it('ne modifie que les assignments top-level et conserve les commentaires', () => {
    const updated = withScadParameterValues(source, { length: 95 });
    expect(updated).toContain('length = 95; // [40:5:120]');
    expect(updated).toContain('hidden = 4;');
    expect(updated).toContain('// length = 999;');
    expect(findScadAssignments(updated)).toHaveLength(5);
  });
  it('sérialise les valeurs OpenSCAD sans eval', () => {
    const parameters = parseScadParameters(source);
    expect(scadParameterArguments(parameters, { length: 90, enabled: false, paint: '#00ff00' })).toEqual([
      '-Dlength=90', '-Denabled=false', '-Dpaint=[0,1,0]',
    ]);
    expect(createDxfProjectionCode('include <BOSL2/std.scad>\ncube([2, 2, 2]);')).toContain('projection(cut = false)');
  });
  it('extrait la ligne et la colonne exactes d’une erreur OpenSCAD', () => {
    expect(parseOpenScadError('ERROR: syntax error, line 12, column 4')).toMatchObject({ line: 12, column: 4 });
  });
});

describe('MechAgent STL et matériaux', () => {
  it('lit un STL binaire et calcule les dimensions et le volume', () => {
    const mesh = parseStl(binaryCubeStl());
    expect(mesh.triangleCount).toBe(12);
    expect(mesh.boundingBoxMm.size).toEqual([10, 10, 10]);
    expect(mesh.volumeMm3).toBeCloseTo(1000, 4);
  });
  it('conserve les couleurs OFF et produit un STL binaire valide', () => {
    const off = new TextEncoder().encode('OFF 3 2 0\n0 0 0\n1 0 0\n0 1 0\n3 0 1 2 255 0 0\n3 0 2 1 0 0 255\n');
    expect(parseOffFaceColors(off)).toEqual([[1, 0, 0], [0, 0, 1]]);
    const mesh = parseStl(binaryCubeStl());
    const binary = binaryStlFromMesh(mesh);
    expect(binary.byteLength).toBe(84 + 12 * 50);
    expect(new DataView(binary).getUint32(80, true)).toBe(12);
    expect(parseStl(binary).volumeMm3).toBeCloseTo(1000, 4);
  });
  it('refuse explicitement un maillage vide', () => {
    const buffer = new ArrayBuffer(84);
    new DataView(buffer).setUint32(80, 0, true);
    expect(() => parseStl(buffer)).toThrow(StlMeshError);
  });
  it('calcule les masses pour les six matériaux demandés', () => {
    expect(MECH_PRESETS).toHaveLength(4);
    expect(computeMechMass(1000).massByMaterial).toHaveLength(6);
    expect(computeMechMass(1000).massByMaterial.find((entry) => entry.id === 'aluminium-6061-t6')?.massG).toBeCloseTo(2.7);
    expect(resolveMechMaterial('Titane').id).toBe('titane');
  });
});

describe('MechAgent contrats Zod', () => {
  it('valide le contrat exact de génération', () => {
    expect(MechGenerationResultSchema.parse(validGeneration)).toMatchObject({ title: 'Plaque test', providerUsed: 'gemini' });
    expect(MechGenerationResultSchema.safeParse({ ...validGeneration, parameters: [{ ...validGeneration.parameters[0], type: 'color', value: 'red' }] }).success).toBe(false);
  });
  it('rejette les champs inconnus et une image sans MIME', () => {
    expect(MechRequestSchema.safeParse({ prompt: 'Une pièce', unexpected: true }).success).toBe(false);
    expect(MechRequestSchema.safeParse({ prompt: 'Une pièce', imageBase64: 'abc' }).success).toBe(false);
    expect(MechRequestSchema.safeParse({ prompt: 'Une pièce', provider: 'arena-auto' }).success).toBe(true);
  });
});
