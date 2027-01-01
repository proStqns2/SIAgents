import { createHash, randomUUID } from 'node:crypto';
import {
  JobAcceptedSchema,
  JobRequestSchema,
  JobStatusResponseSchema,
  type JobAccepted,
  type JobRequest,
  type JobResult,
  type JobStatusResponse,
} from '@nexus-cad/unified-kernel';
import { AiHttpError, zodIssues } from '../ai/errors.js';
import { GenerationCache } from './cache.js';
import {
  compilePreparedGeneration,
  failedResult,
  prepareGeneration,
  resultFromPayload,
} from './pipeline.js';

interface JobRecord {
  id: string;
  request: JobRequest;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  result?: JobResult;
  listeners: Set<() => void>;
  createdAt: number;
}

export interface JobManagerOptions {
  cache?: GenerationCache;
  now?: () => number;
  id?: () => string;
}

/**
 * File locale explicite. Elle ne prétend pas être Redis/BullMQ ni persistante
 * entre des invocations serverless ; ces limites sont exposées dans l'API.
 */
export class JobManager {
  private readonly records = new Map<string, JobRecord>();
  private readonly cache: GenerationCache;
  private readonly now: () => number;
  private readonly id: () => string;
  readonly queueBackend = 'memory-local' as const;
  readonly persistent = false as const;

  constructor(options: JobManagerOptions = {}) {
    this.cache = options.cache ?? new GenerationCache();
    this.now = options.now ?? Date.now;
    this.id = options.id ?? randomUUID;
  }

  create(input: unknown): JobAccepted {
    const parsed = JobRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new AiHttpError(422, 'JOB_REQUEST_INVALID', 'La requête de job est invalide.', { issues: zodIssues(parsed.error) });
    }
    const id = this.id();
    const record: JobRecord = {
      id,
      request: parsed.data,
      status: 'queued',
      listeners: new Set(),
      createdAt: this.now(),
    };
    this.records.set(id, record);
    queueMicrotask(() => { void this.run(record); });
    return JobAcceptedSchema.parse({
      jobId: id,
      status: 'queued',
      streamUrl: `/api/jobs/${encodeURIComponent(id)}/stream`,
      statusUrl: `/api/jobs/${encodeURIComponent(id)}`,
      queueBackend: this.queueBackend,
      persistent: this.persistent,
    });
  }

  private snapshot(record: JobRecord): JobStatusResponse {
    return JobStatusResponseSchema.parse({
      jobId: record.id,
      status: record.status,
      result: record.result,
      error: record.result?.status === 'failed' ? record.result.error : undefined,
      queueBackend: this.queueBackend,
      persistent: this.persistent,
    });
  }

  private emit(record: JobRecord): void {
    for (const listener of record.listeners) listener();
  }

  private async run(record: JobRecord): Promise<void> {
    const started = this.now();
    record.status = 'running';
    this.emit(record);
    const logs = ['Job accepter par la file mémoire locale (non persistante).'];
    try {
      const prepared = await prepareGeneration(record.request);
      const cached = this.cache.get(prepared.cacheKey);
      let payload;
      let cacheHit = false;
      const extraLogs: string[] = [];
      if (cached) {
        payload = cached;
        cacheHit = true;
        extraLogs.push(`Cache SHA-256 hit · ${prepared.cacheKey}`);
      } else {
        const compiled = await compilePreparedGeneration(prepared);
        payload = compiled.payload;
        this.cache.set(compiled.cacheKey, payload);
        extraLogs.push(`Cache SHA-256 miss · ${compiled.cacheKey} · version ${compiled.payload.engine}`);
      }
      record.result = resultFromPayload(record.id, payload, cacheHit, this.now() - started, [...logs, ...extraLogs]);
      record.status = 'succeeded';
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur de job inconnue.';
      logs.push(`Échec explicite : ${message}`);
      record.result = failedResult(record.id, record.request, error, this.now() - started, logs);
      record.status = 'failed';
    }
    this.emit(record);
  }

  getStatus(id: string): JobStatusResponse {
    const record = this.records.get(id);
    if (!record) throw new AiHttpError(404, 'JOB_NOT_FOUND', 'Job introuvable dans la file mémoire locale.');
    return this.snapshot(record);
  }

  subscribe(id: string, listener: () => void): { initial: JobStatusResponse; unsubscribe: () => void } {
    const record = this.records.get(id);
    if (!record) throw new AiHttpError(404, 'JOB_NOT_FOUND', 'Job introuvable dans la file mémoire locale.');
    record.listeners.add(listener);
    return {
      initial: this.snapshot(record),
      unsubscribe: () => { record.listeners.delete(listener); },
    };
  }

  artifact(id: string, format: string): { data: Buffer; mimeType: string; sha256: string } {
    const record = this.records.get(id);
    const artifact = record?.result?.artifacts.find((item) => item.format === format);
    if (!record || !artifact) throw new AiHttpError(404, 'JOB_ARTIFACT_NOT_FOUND', 'Artefact introuvable ou job pas encore terminé.');
    const data = Buffer.from(artifact.dataBase64, 'base64');
    if (createHash('sha256').update(data).digest('hex') !== artifact.sha256) {
      throw new AiHttpError(500, 'JOB_ARTIFACT_INTEGRITY_ERROR', 'L’empreinte de l’artefact ne correspond pas.');
    }
    return { data, mimeType: artifact.mimeType, sha256: artifact.sha256 };
  }

  get cacheSize(): number { return this.cache.size; }
}

export const jobManager = new JobManager();
