import { createHash } from 'node:crypto';
import type { GenerationIR, JobEngine, JobMetrics, JobRequest } from '@nexus-cad/unified-kernel';

export const CAD_ENGINE_VERSION = 'jscad-kernel@0.1.0+oriented-triangles-v1';

export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function generationCacheKey(request: JobRequest, ir: GenerationIR, engine: JobEngine): string {
  return createHash('sha256').update(canonicalJson({
    prompt: request.prompt,
    domain: request.domain,
    ir,
    engine,
    engineVersion: CAD_ENGINE_VERSION,
  })).digest('hex');
}

export interface CachedArtifact {
  format: 'stl' | 'obj' | 'glb' | 'jscad' | 'svg' | 'png';
  mimeType: string;
  data: Buffer;
  sha256: string;
}

export interface CompiledPayload {
  domain: JobRequest['domain'];
  engine: JobEngine;
  sourceCode: string;
  blueprint?: import('@nexus-cad/unified-kernel').EngineeringBlueprint;
  artifacts: CachedArtifact[];
  metrics: Omit<JobMetrics, 'durationMs' | 'cacheHit'>;
  logs: string[];
}

/** Cache local borné ; le mode Redis sera sélectionné explicitement via l'environnement. */
export class GenerationCache {
  private readonly entries = new Map<string, CompiledPayload>();

  constructor(private readonly maxEntries = 32) {}

  get(key: string): CompiledPayload | undefined {
    const value = this.entries.get(key);
    if (!value) return undefined;
    // LRU simple : une lecture recentre l'entrée.
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  set(key: string, value: CompiledPayload): void {
    this.entries.delete(key);
    this.entries.set(key, value);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest) this.entries.delete(oldest);
    }
  }

  get size(): number { return this.entries.size; }
  clear(): void { this.entries.clear(); }
}
