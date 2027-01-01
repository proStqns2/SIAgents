import {
  PlateIRSchema,
  type PlateIR,
} from '@nexus-cad/unified-kernel';
import type { CadBlueprint } from '@nexus-cad/unified-kernel';
import { AiHttpError } from '../ai/errors.js';

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;

function decimal(value: string): number {
  const parsed = Number(value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new AiHttpError(422, 'CAD_DIMENSIONS_INVALID', 'Les dimensions CAD doivent être des nombres strictement positifs.');
  }
  return parsed;
}

function normalized(prompt: string): string {
  return prompt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Parse uniquement une plaque paramétrique explicitement décrite. Aucune
 * géométrie n'est inventée pour une demande ambiguë.
 */
export function planDeterministicPlate(prompt: string): PlateIR | null {
  const text = normalized(prompt);
  const dimensions = new RegExp(
    `${NUMBER}\\s*(?:×|x)\\s*${NUMBER}\\s*(?:×|x)\\s*${NUMBER}\\s*mm`,
    'i',
  ).exec(text);
  if (!dimensions) return null;
  const isPlate = /boitier|boîtier|aluminium|\balu\b/.test(text);
  const hasFourHoles = /(?:4|quatre)\s*trous?/.test(text);
  const thread = /\bm\s*(\d+(?:[.,]\d+)?)\b/.exec(text);
  if (!isPlate || !hasFourHoles || !thread) return null;

  const length = decimal(dimensions[1]!);
  const width = decimal(dimensions[2]!);
  const height = decimal(dimensions[3]!);
  const holeDiameter = decimal(thread[1]!);
  const edgeInset = Math.min(10, Math.min(length, width, height) / 4);
  if (edgeInset + holeDiameter / 2 >= Math.min(length, width) / 2) {
    throw new AiHttpError(
      422,
      'CAD_HOLES_OUTSIDE_PLATE',
      'Le diamètre et le retrait des trous ne laissent pas de matière suffisante aux coins.',
    );
  }
  const candidate = {
    schemaVersion: 'siagents.plate-ir/v1',
    domain: 'cad3d',
    title: `Boîtier aluminium ${length} × ${width} × ${height} mm`,
    units: 'mm',
    length,
    width,
    height,
    holeCount: 4,
    holeDiameter,
    edgeInset,
    material: {
      albedo: '#a8b0b8',
      metalness: 0.85,
      roughness: 0.28,
      density: 2700,
      youngModulus: 70_000,
    },
  } as const;
  return PlateIRSchema.parse(candidate);
}

/** Compile l'IR en source paramétrique, jamais en vertices/faces LLM. */
export function plateToCadBlueprint(ir: PlateIR): CadBlueprint {
  const sourceCode = `function main(params) {
  let result = cuboid({ size: [params.length, params.width, params.height], center: [0, 0, 0] });
  result = difference(result, translate([params.length / 2 - params.edge_inset, params.width / 2 - params.edge_inset, 0], cylinder({ radius: params.hole_diameter / 2, height: params.height + 2, center: [0, 0, 0] })));
  result = difference(result, translate([-params.length / 2 + params.edge_inset, params.width / 2 - params.edge_inset, 0], cylinder({ radius: params.hole_diameter / 2, height: params.height + 2, center: [0, 0, 0] })));
  result = difference(result, translate([params.length / 2 - params.edge_inset, -params.width / 2 + params.edge_inset, 0], cylinder({ radius: params.hole_diameter / 2, height: params.height + 2, center: [0, 0, 0] })));
  result = difference(result, translate([-params.length / 2 + params.edge_inset, -params.width / 2 + params.edge_inset, 0], cylinder({ radius: params.hole_diameter / 2, height: params.height + 2, center: [0, 0, 0] })));
  return result;
}`;
  return {
    codeLang: 'jscad',
    sourceCode,
    parameters: [
      { name: 'length', label: 'Longueur', default: ir.length, min: 0.1, max: 10_000, unit: 'mm' },
      { name: 'width', label: 'Largeur', default: ir.width, min: 0.1, max: 10_000, unit: 'mm' },
      { name: 'height', label: 'Hauteur', default: ir.height, min: 0.1, max: 10_000, unit: 'mm' },
      { name: 'hole_diameter', label: 'Diamètre des trous', default: ir.holeDiameter, min: 0.1, max: 1_000, unit: 'mm' },
      { name: 'edge_inset', label: 'Retrait des trous', default: ir.edgeInset, min: 0.1, max: 5_000, unit: 'mm' },
    ],
    material: ir.material,
  };
}
