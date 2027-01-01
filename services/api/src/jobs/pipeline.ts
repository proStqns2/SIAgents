import {
  EngineeringBlueprintSchema,
  JobRequestSchema,
  JobResultSchema,
  type EngineeringBlueprint,
  type GenerationIR,
  type JobEngine,
  type JobMetrics,
  type JobRequest,
  type JobResult,
} from '@nexus-cad/unified-kernel';
import { CadKernelError } from '@nexus-cad/cad-kernel';
import { AiHttpError, zodIssues } from '../ai/errors.js';
import { generateWithRouter, type RouterRequest } from '../ai/router.js';
import { buildCadArtifactsIsolated } from '../engineering/cad-worker.js';
import { artifactToJobArtifact, compileArtifacts } from './artifacts.js';
import { CAD_ENGINE_VERSION, GenerationCache, generationCacheKey, type CompiledPayload } from './cache.js';
import { measureCadMesh } from './metrics.js';
import { planDeterministicPlate, plateToCadBlueprint } from './planner.js';

const CAD_FORMATS = ['stl', 'glb', 'jscad'] as const;
const MAX_REPAIR_ATTEMPTS = 3;
const COMPILATION_TIMEOUT_MS = 15_000;

export interface GenerationPlan {
  ir: GenerationIR;
  engine: JobEngine;
  blueprint: EngineeringBlueprint;
}

export interface PreparedGeneration {
  request: JobRequest;
  plan: GenerationPlan;
  cacheKey: string;
}

export interface CompiledGeneration {
  payload: CompiledPayload;
  cacheKey: string;
}

function parseRequest(input: unknown): JobRequest {
  const parsed = JobRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(422, 'JOB_REQUEST_INVALID', 'La requête de job est invalide.', { issues: zodIssues(parsed.error) });
  }
  return parsed.data;
}

function plateBlueprint(ir: Extract<GenerationIR, { schemaVersion: 'siagents.plate-ir/v1' }>): EngineeringBlueprint {
  return EngineeringBlueprintSchema.parse({
    schemaVersion: 'nexus.engineering-blueprint/v1',
    domain: 'cad3d',
    title: ir.title,
    units: 'mm',
    assumptions: [
      `Quatre trous de diamètre ${ir.holeDiameter} mm aux coins.`,
      `Retrait des axes de perçage : ${ir.edgeInset} mm des bords.`,
      'Aluminium : densité 2700 kg/m³ et module de Young 70000 MPa.',
    ],
    cad3d: plateToCadBlueprint(ir),
  });
}

async function resolvePlan(request: JobRequest): Promise<GenerationPlan> {
  const plate = request.domain === 'cad3d' ? planDeterministicPlate(request.prompt) : null;
  if (plate && (!request.engine || request.engine === 'jscad')) {
    return { ir: plate, engine: 'jscad', blueprint: plateBlueprint(plate) };
  }
  if (request.engine && request.engine !== 'jscad') {
    throw new AiHttpError(422, 'JOB_ENGINE_UNAVAILABLE', `Le moteur ${request.engine} n’est pas encore connecté à ce pipeline. Utilisez jscad ou laissez engine vide.`);
  }
  const generated = await generateWithRouter(request as RouterRequest);
  if (!generated.blueprint.cad3d) {
    throw new AiHttpError(422, 'JOB_CAD_SECTION_REQUIRED', 'Le blueprint IA ne contient pas de section cad3d compilable. Aucun artefact 3D n’a été simulé.');
  }
  return { ir: generated.blueprint, engine: 'jscad', blueprint: generated.blueprint };
}

function repairCadSource(source: string, error: unknown): string | null {
  let next = source.replace(/^```(?:jscad|javascript|js)?\s*\n/i, '').replace(/\n```\s*$/i, '');
  if (error instanceof Error && /center must be an array/i.test(error.message)) {
    next = next.replace(/center\s*:\s*true/g, 'center: [0, 0, 0]');
  }
  return next === source ? null : next;
}

function errorDetails(error: unknown, repairAttempts: number): { code: string; message: string; details: unknown; status: number } {
  if (error instanceof AiHttpError) {
    return { status: error.status, code: error.code, message: error.message, details: { ...(typeof error.details === 'object' && error.details !== null ? error.details : {}), repairAttempts } };
  }
  if (error instanceof CadKernelError) {
    const status = error.code === 'CAD_TIMEOUT' ? 504 : error.code.startsWith('CAD_WORKER_') ? 503 : 422;
    return {
      status,
      code: error.code,
      message: error.message,
      details: {
        line: error.line,
        column: error.column,
        repairAttempts,
        stderr: `${error.name}: ${error.message}`,
        stack: error.stack ?? null,
      },
    };
  }
  return {
    status: 500,
    code: 'JOB_COMPILATION_FAILED',
    message: error instanceof Error ? error.message : 'Compilation CAD impossible.',
    details: { repairAttempts, stack: error instanceof Error ? error.stack ?? null : null },
  };
}

async function compilePlan(plan: GenerationPlan, request: JobRequest): Promise<CompiledGeneration> {
  const cacheKey = generationCacheKey(request, plan.ir, plan.engine);
  let blueprint = plan.blueprint;
  let repairAttempts = 0;
  const logs = [
    `IR Zod validée · moteur ${plan.engine} · ${CAD_ENGINE_VERSION}`,
    'Compilation du source paramétrique dans un worker séparé.',
  ];
  for (;;) {
    const cad = blueprint.cad3d;
    if (!cad) throw new AiHttpError(422, 'JOB_CAD_SECTION_REQUIRED', 'La section cad3d est absente.');
    try {
      const build = await buildCadArtifactsIsolated({
        blueprint: cad,
        execution: {
          limits: {
            maxSteps: 50_000,
            maxExecutionMs: 2_000,
            maxLoopIterations: 5_000,
            maxCallDepth: 24,
            maxGeometryPolygons: 50_000,
          },
        },
      }, [...CAD_FORMATS], COMPILATION_TIMEOUT_MS);
      const artifacts = await compileArtifacts(build, blueprint);
      const measured = measureCadMesh(build);
      logs.push(`Maillage compilé : ${build.triangleCount} triangles, bounds et volume calculés depuis les triangles.`);
      const payload: CompiledPayload = {
        domain: request.domain,
        engine: plan.engine,
        sourceCode: cad.sourceCode,
        blueprint,
        artifacts,
        metrics: { ...measured, repairAttempts },
        logs,
      };
      return { payload, cacheKey };
    } catch (error) {
      const repaired = repairAttempts < MAX_REPAIR_ATTEMPTS && blueprint.cad3d
        ? repairCadSource(blueprint.cad3d.sourceCode, error)
        : null;
      if (!repaired || !blueprint.cad3d) {
        const details = errorDetails(error, repairAttempts);
        throw new AiHttpError(details.status, details.code, details.message, details.details);
      }
      repairAttempts += 1;
      logs.push(`Réparation conservative ${repairAttempts}/3 : ${error instanceof Error ? error.message : 'erreur CAD'}.`);
      blueprint = EngineeringBlueprintSchema.parse({
        ...blueprint,
        cad3d: { ...blueprint.cad3d, sourceCode: repaired },
      });
    }
  }
}

export async function prepareGeneration(input: unknown): Promise<PreparedGeneration> {
  const request = parseRequest(input);
  const plan = await resolvePlan(request);
  return { request, plan, cacheKey: generationCacheKey(request, plan.ir, plan.engine) };
}

export async function compilePreparedGeneration(prepared: PreparedGeneration): Promise<CompiledGeneration> {
  return compilePlan(prepared.plan, prepared.request);
}

export async function generateCompiledGeneration(input: unknown): Promise<CompiledGeneration> {
  return compilePreparedGeneration(await prepareGeneration(input));
}

export function resultFromPayload(
  jobId: string,
  payload: CompiledPayload,
  cacheHit: boolean,
  durationMs: number,
  extraLogs: string[] = [],
): JobResult {
  const metrics: JobMetrics = {
    ...payload.metrics,
    durationMs: Math.max(0, durationMs),
    cacheHit,
  };
  return JobResultSchema.parse({
    schemaVersion: 'siagents.job/v1',
    jobId,
    status: 'succeeded',
    domain: payload.domain,
    engine: payload.engine,
    sourceCode: payload.sourceCode,
    artifacts: payload.artifacts.map((artifact) => artifactToJobArtifact(jobId, artifact)),
    metrics,
    logs: [...payload.logs, ...extraLogs],
    blueprint: payload.blueprint,
  });
}

function reportedRepairAttempts(error: unknown): number {
  if (!(error instanceof AiHttpError) || typeof error.details !== 'object' || error.details === null) return 0;
  const value = (error.details as { repairAttempts?: unknown }).repairAttempts;
  return typeof value === 'number' && Number.isInteger(value) ? Math.max(0, Math.min(MAX_REPAIR_ATTEMPTS, value)) : 0;
}

export function failedResult(
  jobId: string,
  request: JobRequest,
  error: unknown,
  durationMs: number,
  logs: string[] = [],
): JobResult {
  const repairAttempts = reportedRepairAttempts(error);
  const details = errorDetails(error, repairAttempts);
  return JobResultSchema.parse({
    schemaVersion: 'siagents.job/v1',
    jobId,
    status: 'failed',
    domain: request.domain,
    engine: request.engine ?? 'jscad',
    sourceCode: '',
    artifacts: [],
    metrics: {
      triangles: 0,
      boundingBoxMm: null,
      volumeMm3: null,
      manifold: null,
      repairAttempts,
      durationMs: Math.max(0, durationMs),
      cacheHit: false,
    },
    logs,
    error: { code: details.code, message: details.message, details: details.details },
  });
}

/** Exporte pour les tests du cache sans ouvrir de port réseau. */
export function cacheKeyForTest(request: JobRequest, ir: GenerationIR, engine: JobEngine): string {
  return generationCacheKey(request, ir, engine);
}

export { GenerationCache };
