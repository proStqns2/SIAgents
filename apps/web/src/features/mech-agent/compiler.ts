import type { MechParameter, MechParameterValue } from '@nexus-cad/unified-kernel';
import type { BoundingBoxMm } from './stl';
import type { MechFaceColor } from './off';
import { parseScadParameters } from './scad-parser';
import type { OpenScadQuality } from './openscad-engine';

export interface CompileScadResult {
  stlBuffer: ArrayBuffer;
  warnings: string[];
  logs: string[];
  durationMs: number;
  triangleCount: number;
  boundingBoxMm: BoundingBoxMm;
  faceColors?: MechFaceColor[];
}

export interface CompileScadOptions {
  quality?: OpenScadQuality;
  parameters?: MechParameter[];
  parameterValues?: Record<string, MechParameterValue>;
  onProgress?: (message: string) => void;
}

export type CompileParameters = MechParameter[] | Record<string, MechParameterValue>;

export class MechCompileError extends Error {
  readonly code: string;
  readonly line?: number;
  readonly column?: number;
  readonly logs: string[];

  constructor(code: string, message: string, logs: string[] = [], line?: number, column?: number) {
    super(message);
    this.name = 'MechCompileError';
    this.code = code;
    this.logs = logs;
    this.line = line;
    this.column = column;
  }
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

interface WorkerResultMessage {
  type: 'result';
  id: string;
  result: CompileScadResult;
}

interface WorkerErrorMessage {
  type: 'error';
  id: string;
  error: { code: string; message: string; line?: number; column?: number; logs?: string[]; fatal?: boolean };
}

interface WorkerProgressMessage {
  type: 'progress';
  phase: 'wasm' | 'libraries' | 'ready';
  message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function validateCompileResult(value: unknown): CompileScadResult {
  if (!isRecord(value) || !(value.stlBuffer instanceof ArrayBuffer)) throw new MechCompileError('INVALID_WORKER_RESPONSE', 'Le Worker OpenSCAD a renvoyé un STL invalide.');
  if (typeof value.triangleCount !== 'number' || !isRecord(value.boundingBoxMm)) throw new MechCompileError('INVALID_WORKER_RESPONSE', 'Les métriques OpenSCAD sont invalides.');
  return value as unknown as CompileScadResult;
}

/**
 * Owns one dedicated Worker. OpenSCAD callMain is synchronous inside WASM, so
 * terminating the old worker is the only reliable way to cancel an active
 * compile. A new request always supersedes the previous one (latest-wins).
 */
export class OpenScadWorkerClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingRequest>();
  private sequence = 0;
  private progress: ((message: string) => void) | undefined;

  private rejectPending(error: MechCompileError): void {
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
  }

  private makeWorker(): Worker {
    // Reuse an idle worker: each compile still creates a fresh Emscripten
    // instance, while slider changes do not repeatedly reload the 9 MB WASM.
    if (this.worker && this.pending.size === 0) return this.worker;
    this.worker?.terminate();
    this.rejectPending(new MechCompileError('SUPERSEDED', 'Compilation annulée par une demande plus récente.'));
    const worker = new Worker(new URL('./openscad.worker.ts', import.meta.url), {
      type: 'module',
      name: 'MechAgent OpenSCAD',
    });
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<WorkerResultMessage | WorkerErrorMessage | WorkerProgressMessage>) => {
      if (worker !== this.worker) return;
      const message = event.data;
      if (message.type === 'progress') {
        this.progress?.(message.message);
        return;
      }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.type === 'error') {
        const error = message.error;
        const compileError = new MechCompileError(error.code, error.message, error.logs ?? [], error.line, error.column);
        pending.reject(compileError);
        if (error.fatal) {
          // Preload failed: reject any other requests waiting on the same
          // promise, then discard the broken worker so the next compile retries.
          this.rejectPending(compileError);
          worker.terminate();
          if (this.worker === worker) this.worker = null;
        }
      } else {
        pending.resolve(message.result);
      }
    };
    worker.onerror = (event) => {
      if (worker !== this.worker) return;
      const error = new MechCompileError('WORKER_ERROR', event.message || 'Le Worker OpenSCAD s’est arrêté.');
      this.rejectPending(error);
      worker.terminate();
      if (this.worker === worker) this.worker = null;
    };
    worker.onmessageerror = () => {
      if (worker !== this.worker) return;
      this.rejectPending(new MechCompileError('WORKER_MESSAGE_ERROR', 'Message Worker OpenSCAD illisible.'));
    };
    return worker;
  }

  compileScad(code: string, params: CompileParameters = {}, options: CompileScadOptions = {}): Promise<CompileScadResult> {
    const worker = this.makeWorker();
    const id = `mech-${++this.sequence}`;
    this.progress = options.onProgress;
    const parameters = Array.isArray(params) ? params : options.parameters ?? parseScadParameters(code);
    const parameterValues = Array.isArray(params) ? options.parameterValues ?? {} : params;
    return new Promise<CompileScadResult>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => {
          try { resolve(validateCompileResult(value)); }
          catch (error) { reject(error instanceof Error ? error : new Error('Réponse Worker invalide.')); }
        },
        reject,
      });
      worker.postMessage({
        type: 'compile',
        id,
        input: { code, parameters, parameterValues, quality: options.quality ?? 'preview' },
      });
    });
  }

  exportDxf(code: string, params: CompileParameters = {}, options: CompileScadOptions = {}): Promise<{ dxf: string; warnings: string[]; logs: string[]; durationMs: number }> {
    const worker = this.makeWorker();
    const id = `mech-${++this.sequence}`;
    this.progress = options.onProgress;
    const parameters = Array.isArray(params) ? params : options.parameters ?? parseScadParameters(code);
    const parameterValues = Array.isArray(params) ? options.parameterValues ?? {} : params;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => {
          if (!value || typeof value !== 'object' || typeof (value as { dxf?: unknown }).dxf !== 'string') {
            reject(new MechCompileError('INVALID_WORKER_RESPONSE', 'Le Worker OpenSCAD a renvoyé un DXF invalide.'));
            return;
          }
          resolve(value as { dxf: string; warnings: string[]; logs: string[]; durationMs: number });
        },
        reject,
      });
      worker.postMessage({ type: 'dxf', id, input: { code, parameters, parameterValues, quality: options.quality ?? 'export' } });
    });
  }

  cancel(): void {
    this.worker?.terminate();
    this.worker = null;
    this.rejectPending(new MechCompileError('ABORTED', 'Compilation annulée.'));
  }

  dispose(): void {
    this.cancel();
    this.progress = undefined;
  }
}

const defaultClient = new OpenScadWorkerClient();

/** Public client-only pipeline used by the MechAgent viewport and exports. */
export function compileScad(code: string, params: CompileParameters = {}, options: CompileScadOptions = {}): Promise<CompileScadResult> {
  return defaultClient.compileScad(code, params, options);
}

export function exportDxf(code: string, params: CompileParameters = {}, options: CompileScadOptions = {}) {
  return defaultClient.exportDxf(code, params, options);
}

export function cancelOpenScadCompiles(): void {
  defaultClient.cancel();
}
