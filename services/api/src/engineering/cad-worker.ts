import { Worker } from 'node:worker_threads';
import {
  CadKernelError,
  type CadBuildResult,
  type CadExecutionInput,
  type CadFormat,
} from '@nexus-cad/cad-kernel';

const DEFAULT_TIMEOUT_MS = 5_000;

/**
 * Code fixe du worker, pas une compilation du source JSCAD. Le package CAD est
 * importé dans un thread séparé afin qu'un calcul bloquant ne bloque pas le
 * routeur Fastify. Aucun fallback in-process n'est prévu pour cette route.
 */
const WORKER_SOURCE = String.raw`
function serializeError(error) {
  return {
    code: typeof error?.code === 'string' ? error.code : 'CAD_WORKER_ERROR',
    message: error instanceof Error ? error.message : 'Erreur CAD inconnue.',
    ...(typeof error?.line === 'number' ? { line: error.line } : {}),
    ...(typeof error?.column === 'number' ? { column: error.column } : {}),
  };
}
let port = null;
(async () => {
  const { parentPort } = await import('node:worker_threads');
  port = parentPort;
  const { buildCadArtifacts } = await import('@nexus-cad/cad-kernel');
  port.on('message', async (message) => {
    try {
      const result = await buildCadArtifacts(message.input, message.formats);
      port.postMessage({ ok: true, result });
    } catch (error) {
      port.postMessage({ ok: false, error: serializeError(error) });
    }
  });
})().catch((error) => {
  if (port) port.postMessage({ ok: false, error: serializeError(error) });
  else process.exit(1);
});
`;

interface WorkerSuccess {
  ok: true;
  result: CadBuildResult;
}
interface WorkerFailure {
  ok: false;
  error: { code?: string; message?: string; line?: number; column?: number };
}
type WorkerMessage = WorkerSuccess | WorkerFailure;

function workerExecArgv(): string[] {
  // Les options d’évaluation du processus parent ne sont pas valides pour un
  // worker eval. Les autres options (par exemple un loader TS) sont conservées.
  return process.execArgv.filter((argument) =>
    !argument.startsWith('--input-type') && argument !== '-e' && argument !== '--eval'
    && argument !== '-p' && argument !== '--print');
}

function validTimeout(timeoutMs: number): boolean {
  return Number.isFinite(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30_000;
}

/** Exécute le maillage et les exports CAD dans un worker jetable. */
export async function buildCadArtifactsIsolated(
  input: CadExecutionInput,
  formats: CadFormat[],
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<CadBuildResult> {
  if (!validTimeout(timeoutMs)) {
    throw new CadKernelError('INVALID_TIMEOUT', 'Le timeout du worker CAD doit être dans l’intervalle (0, 30000] ms.');
  }
  return new Promise<CadBuildResult>((resolve, reject) => {
    let settled = false;
    let worker: Worker;
    try {
      worker = new Worker(WORKER_SOURCE, {
        eval: true,
        execArgv: workerExecArgv(),
        resourceLimits: {
          maxOldGenerationSizeMb: 256,
          maxYoungGenerationSizeMb: 32,
          stackSizeMb: 4,
        },
        name: 'nexus-cad-artifact-worker',
      });
    } catch (error) {
      reject(new CadKernelError('CAD_WORKER_ERROR', error instanceof Error ? error.message : 'Impossible de créer le worker CAD.'));
      return;
    }

    const finish = (error?: CadKernelError, result?: CadBuildResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      if (error) reject(error);
      else resolve(result!);
    };
    const timer = setTimeout(() => {
      finish(new CadKernelError('CAD_TIMEOUT', `Le worker JSCAD a dépassé ${timeoutMs} ms et a été terminé.`));
    }, timeoutMs);

    worker.on('message', (message: WorkerMessage) => {
      if (!message || typeof message.ok !== 'boolean') {
        finish(new CadKernelError('CAD_WORKER_ERROR', 'Réponse invalide du worker CAD.'));
        return;
      }
      if (message.ok) {
        finish(undefined, message.result);
        return;
      }
      const details = message.error;
      finish(new CadKernelError(
        details?.code ?? 'CAD_WORKER_ERROR',
        details?.message ?? 'Erreur CAD inconnue.',
        details?.line,
        details?.column,
      ));
    });
    worker.on('error', (error) => {
      finish(new CadKernelError('CAD_WORKER_ERROR', error.message || 'Le worker JSCAD a échoué.'));
    });
    worker.on('exit', (code) => {
      if (!settled) finish(new CadKernelError('CAD_WORKER_EXIT', `Le worker JSCAD s’est arrêté avant la réponse (code ${code}).`));
    });
    try {
      worker.postMessage({ input, formats });
    } catch (error) {
      finish(new CadKernelError('CAD_WORKER_ERROR', error instanceof Error ? error.message : 'Impossible d’envoyer la requête au worker CAD.'));
    }
  });
}
