import {
  DofAnalysisSchema,
  type DofAnalysis,
  type MechanicalBlueprint,
  type MechanicalLink,
} from '@nexus-cad/unified-kernel';
import { svdRank } from './svd.js';

export type Vec3 = [number, number, number];
export type Twist = [number, number, number, number, number, number];

export interface Wrench {
  force: Vec3;
  moment: Vec3;
}

export class KinematicSolverError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'KinematicSolverError';
    this.code = code;
  }
}

export interface KinematicAnalysis {
  dofAnalysis: DofAnalysis;
  twists: Record<string, Twist[]>;
  rank: number;
  method: 'qr' | 'svd';
  verification: 'Non vérifié';
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(value: Vec3, factor: number): Vec3 {
  return [value[0] * factor, value[1] * factor, value[2] * factor];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm(value: Vec3): number {
  return Math.hypot(...value);
}

function normalized(value: Vec3, label: string): Vec3 {
  const length = norm(value);
  if (length <= 1e-12) throw new KinematicSolverError('ZERO_AXIS', `${label} ne peut pas être nul.`);
  return scale(value, 1 / length);
}

/** Transport d’un torseur statique {T} : M(q) = M(p) + (q-p) × F. */
export function transportWrench(wrench: Wrench, from: Vec3, to: Vec3): Wrench {
  return {
    force: [...wrench.force],
    moment: add(wrench.moment, cross(subtract(to, from), wrench.force)),
  };
}

function axisBasis(axis: Vec3): [Vec3, Vec3, Vec3] {
  const normal = normalized(axis, 'axis');
  const helper: Vec3 = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const first = normalized(cross(normal, helper), 'base orthogonale');
  const second = normalized(cross(normal, first), 'base orthogonale');
  return [first, second, normal];
}

function rotationTwist(point: Vec3, axis: Vec3): Twist {
  const angular = normalized(axis, 'axis');
  const linear = cross(point, angular);
  return [...angular, ...linear];
}

function translationTwist(axis: Vec3): Twist {
  const linear = normalized(axis, 'axis');
  return [0, 0, 0, ...linear];
}

/** Torseurs locaux des liaisons simples supportées, dans le repère commun. */
export function twistsForLink(link: MechanicalLink): Twist[] {
  const point = link.point;
  const axis = link.axis;
  switch (link.type) {
    case 'encastrement':
      return [];
    case 'pivot':
      if (!axis) throw new KinematicSolverError('MISSING_AXIS', `${link.id} requiert axis.`);
      return [rotationTwist(point, axis)];
    case 'glissiere':
      if (!axis) throw new KinematicSolverError('MISSING_AXIS', `${link.id} requiert axis.`);
      return [translationTwist(axis)];
    case 'pivot_glissant':
      if (!axis) throw new KinematicSolverError('MISSING_AXIS', `${link.id} requiert axis.`);
      return [rotationTwist(point, axis), translationTwist(axis)];
    case 'helicoidale': {
      if (!axis || link.pitch === undefined || link.pitch === 0) {
        throw new KinematicSolverError('MISSING_HELIX_PARAMETER', `${link.id} requiert axis et pitch non nul.`);
      }
      const angular = normalized(axis, 'axis');
      const linear = add(cross(point, angular), scale(angular, link.pitch));
      return [[...angular, ...linear]];
    }
    case 'rotule': {
      if (!axis) throw new KinematicSolverError('MISSING_AXIS', `${link.id} requiert axis.`);
      return axisBasis(axis).map((direction) => rotationTwist(point, direction));
    }
    default:
      throw new KinematicSolverError('UNSUPPORTED_LINK', `${link.type} sur ${link.id} — Bientôt.`);
  }
}

interface RankResult {
  rank: number;
  tolerance: number;
}

function vectorNorm(value: number[]): number {
  return Math.hypot(...value);
}

function vectorDot(a: number[], b: number[]): number {
  return a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
}

function vectorScale(value: number[], factor: number): number[] {
  return value.map((entry) => entry * factor);
}

function vectorSubtract(a: number[], b: number[]): number[] {
  return a.map((entry, index) => entry - (b[index] ?? 0));
}

/** Rang numérique par orthogonalisation de Gram-Schmidt (QR modifié). */
export function qrRank(matrix: number[][], tolerance = 1e-9): RankResult {
  if (matrix.length === 0) return { rank: 0, tolerance };
  const columnCount = matrix[0]?.length ?? 0;
  const columns = Array.from({ length: columnCount }, (_, column) => matrix.map((row) => row[column] ?? 0));
  const basis: number[][] = [];
  let largestNorm = 0;
  for (const column of columns) largestNorm = Math.max(largestNorm, vectorNorm(column));
  const threshold = tolerance * Math.max(1, largestNorm);
  let rank = 0;
  for (const column of columns) {
    let vector = [...column];
    for (const base of basis) {
      const projection = vectorDot(vector, base);
      vector = vectorSubtract(vector, vectorScale(base, projection));
    }
    const length = vectorNorm(vector);
    if (length > threshold) {
      basis.push(vectorScale(vector, 1 / length));
      rank += 1;
    }
  }
  return { rank, tolerance: threshold };
}

function assertTree(blueprint: MechanicalBlueprint): void {
  const parent = new Map(blueprint.solids.map((solid) => [solid.id, solid.id]));
  const find = (id: string): string => {
    const value = parent.get(id);
    if (value === undefined) throw new KinematicSolverError('UNKNOWN_SOLID', `Solide ${id} introuvable.`);
    if (value === id) return id;
    const root = find(value);
    parent.set(id, root);
    return root;
  };
  for (const link of blueprint.links) {
    const rootA = find(link.solidA);
    const rootB = find(link.solidB);
    if (rootA === rootB) {
      throw new KinematicSolverError('LOOP_CLOSURE_NOT_IMPLEMENTED', 'Les boucles cinématiques — Bientôt.');
    }
    parent.set(rootA, rootB);
  }
  const roots = new Set(blueprint.solids.map((solid) => find(solid.id)));
  if (roots.size !== 1) {
    throw new KinematicSolverError('DISCONNECTED_GRAPH', 'Le graphe doit former un arbre cinématique connecté.');
  }
}

export interface AnalyzeMechanismOptions {
  method?: 'qr' | 'svd';
  tolerance?: number;
}

export interface GrublerKutzbachResult {
  mobility: number;
  solids: number;
  links: number;
  declaredDof: number;
  spatial: boolean;
}

/** Grübler/Kutzbach spatial : 6(S − L) + Σddl, avec L = liaisons + bâti. */
export function grublerKutzbach(blueprint: MechanicalBlueprint): GrublerKutzbachResult {
  const solids = blueprint.solids.length;
  const links = blueprint.links.length + 1;
  const declaredDof = blueprint.links.reduce((sum, link) => sum + link.dof, 0);
  return { mobility: 6 * (solids - links) + declaredDof, solids, links, declaredDof, spatial: true };
}

/**
 * Analyse d’un arbre cinématique sans boucle. QR et SVD sont des méthodes
 * numériques alternatives ; la conformité ISO 3952 reste Non vérifié.
 */
export function analyzeMechanism(
  blueprint: MechanicalBlueprint,
  options: AnalyzeMechanismOptions = {},
): KinematicAnalysis {
  const method = options.method ?? 'qr';
  const requestedTolerance = options.tolerance ?? 1e-9;
  const groundClasses = blueprint.equivalenceClasses.filter((classItem) => classItem.isGround);
  if (groundClasses.length !== 1) {
    throw new KinematicSolverError('GROUND_CLASS_REQUIRED', 'Exactement une classe isGround est requise.');
  }
  const classIds = new Set(blueprint.equivalenceClasses.map((classItem) => classItem.id));
  for (const solid of blueprint.solids) {
    if (!classIds.has(solid.equivalenceClassId)) {
      throw new KinematicSolverError('UNKNOWN_EQUIVALENCE_CLASS', `Classe ${solid.equivalenceClassId} introuvable.`);
    }
  }
  assertTree(blueprint);
  const twists: Record<string, Twist[]> = {};
  const columns: number[][] = [];
  for (const link of blueprint.links) {
    const linkTwists = twistsForLink(link);
    twists[link.id] = linkTwists;
    columns.push(...linkTwists);
  }
  const matrix = Array.from({ length: 6 }, (_, row) => columns.map((column) => column[row] ?? 0));
  const rankResult = method === 'svd' ? svdRank(matrix, requestedTolerance) : qrRank(matrix, requestedTolerance);
  const { rank, tolerance } = rankResult;
  const Ic = columns.length;
  const L = blueprint.links.length + 1;
  const S = blueprint.solids.length;
  const gamma = L - S + 1;
  const Ec = 6 * gamma;
  const rc = Ic - rank;
  const m = rank;
  const h = Ec - rc;
  const grubler = grublerKutzbach(blueprint).mobility;
  const controlValid = Math.abs((m - h) - (Ic - Ec)) <= tolerance;
  const divergenceWarning = rank !== Ic || !controlValid || Math.abs(m - grubler) > tolerance;
  const dofAnalysis = DofAnalysisSchema.parse({
    gamma,
    Ic,
    Ec,
    rc,
    m,
    h,
    grubler,
    divergenceWarning,
    divergenceMessage: divergenceWarning ? `Rang ${method.toUpperCase()} inférieur aux DDL déclarés, divergence Grübler ou contrôle invalide.` : undefined,
    tolerance,
    ...(method === 'svd' && 'singularValues' in rankResult ? { singularValues: rankResult.singularValues } : {}),
  });
  return { dofAnalysis, twists, rank, method, verification: 'Non vérifié' };
}

export function analyzeMechanismWithSvd(
  blueprint: MechanicalBlueprint,
  options: Omit<AnalyzeMechanismOptions, 'method'> = {},
): KinematicAnalysis {
  return analyzeMechanism(blueprint, { ...options, method: 'svd' });
}
