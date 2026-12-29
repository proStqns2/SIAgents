import { buildCadArtifacts } from './cad.js';
import { CadKernelError } from './errors.js';
import type { CadWorkerRequest, CadWorkerResponse } from './protocol.js';

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<CadWorkerRequest>) => void) | null;
  postMessage: (message: CadWorkerResponse) => void;
};

scope.onmessage = (event) => {
  const request = event.data;
  void (async () => {
    try {
      const result = await buildCadArtifacts(request.input, request.formats);
      scope.postMessage({ id: request.id, ok: true, result });
    } catch (error) {
      const kernelError = error instanceof CadKernelError ? error : null;
      scope.postMessage({
        id: request.id,
        ok: false,
        error: {
          code: kernelError?.code ?? 'CAD_WORKER_ERROR',
          message: error instanceof Error ? error.message : 'Erreur CAD inconnue.',
          ...(kernelError?.line !== undefined ? { line: kernelError.line } : {}),
          ...(kernelError?.column !== undefined ? { column: kernelError.column } : {}),
        },
      });
    }
  })();
};
