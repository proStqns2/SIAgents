import type { CadBuildResult, CadExecutionInput, CadFormat } from './cad.js';
import { CadKernelError } from './errors.js';
import type { CadWorkerRequest, CadWorkerResponse } from './protocol.js';

interface PendingRequest {
  resolve: (result: CadBuildResult) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Client unique du worker JSCAD ; chaque requête a son propre timeout. */
export class CadWorkerClient {
  private readonly worker: Worker;
  private readonly pending = new Map<string, PendingRequest>();
  private sequence = 0;

  constructor(worker?: Worker) {
    this.worker = worker ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'nexus-jscad' });
    this.worker.addEventListener('message', (event: MessageEvent<CadWorkerResponse>) => this.receive(event.data));
    this.worker.addEventListener('error', (event) => this.failAll(new CadKernelError('CAD_WORKER_ERROR', event.message || 'Le worker JSCAD a échoué.')));
  }

  private receive(response: CadWorkerResponse): void {
    const request = this.pending.get(response.id);
    if (!request) return;
    this.pending.delete(response.id);
    clearTimeout(request.timer);
    if (response.ok) request.resolve(response.result);
    else request.reject(new CadKernelError(response.error.code, response.error.message, response.error.line, response.error.column));
  }

  private failAll(error: Error): void {
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    this.pending.clear();
  }

  execute(input: CadExecutionInput, formats: CadFormat[], timeoutMs = 5_000): Promise<CadBuildResult> {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 5_000) {
      return Promise.reject(new CadKernelError('INVALID_TIMEOUT', 'Le timeout CAD doit être dans l’intervalle (0, 5000] ms.'));
    }
    this.sequence += 1;
    const id = `cad-${this.sequence}`;
    return new Promise<CadBuildResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.worker.terminate();
        reject(new CadKernelError('CAD_TIMEOUT', `Le worker JSCAD a dépassé ${timeoutMs} ms.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      const request: CadWorkerRequest = { id, input, formats };
      this.worker.postMessage(request);
    });
  }

  dispose(): void {
    this.failAll(new CadKernelError('CAD_WORKER_DISPOSED', 'Le worker JSCAD a été arrêté.'));
    this.worker.terminate();
  }
}

export async function executeCadInWorker(
  input: CadExecutionInput,
  formats: CadFormat[],
  timeoutMs = 5_000,
): Promise<CadBuildResult> {
  const client = new CadWorkerClient();
  try {
    return await client.execute(input, formats, timeoutMs);
  } finally {
    client.dispose();
  }
}
