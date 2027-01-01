import wasmUrl from '../../vendor/openscad-wasm/openscad.wasm?url';
import type { MechParameter, MechParameterValue } from '@nexus-cad/unified-kernel';
import { loadBinaryAsset } from './binary-cache';
import {
  compileOpenScad,
  exportOpenScadDxf,
  OpenScadCompileError,
  type OpenScadLibraries,
  type OpenScadQuality,
} from './openscad-engine';

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}

interface CompileRequest {
  code: string;
  parameters?: MechParameter[];
  parameterValues?: Record<string, MechParameterValue>;
  quality?: OpenScadQuality;
}

type WorkerRequest =
  | { type: 'compile'; id: string; input: CompileRequest }
  | { type: 'dxf'; id: string; input: CompileRequest }
  | { type: 'preload'; id: string };

type WorkerResponse =
  | { type: 'progress'; phase: 'wasm' | 'libraries' | 'ready'; message: string }
  | { type: 'result'; id: string; result: unknown }
  | { type: 'error'; id: string; error: { code: string; message: string; line?: number; column?: number; logs: string[]; fatal?: boolean } };

const scope = self as unknown as WorkerScope;
const libraryUrls = {
  BOSL: '/libraries/BOSL.zip',
  BOSL2: '/libraries/BOSL2.zip',
  MCAD: '/libraries/MCAD.zip',
} as const;
const libraryKeys = {
  BOSL: 'BOSL-2025-02-17-v1',
  BOSL2: 'BOSL2-2025-02-17-v1',
  MCAD: 'MCAD-2025-02-13-v1',
} as const;

let wasmBinary: Uint8Array | undefined;
let libraries: OpenScadLibraries = {};
let compilationReady = false;

function post(message: WorkerResponse, transfer?: Transferable[]): void {
  scope.postMessage(message, transfer);
}

async function preload(): Promise<void> {
  post({ type: 'progress', phase: 'wasm', message: 'Chargement du moteur OpenSCAD WASM…' });
  const wasm = await loadBinaryAsset(wasmUrl, 'openscad-2025.03.25-wasm24456-v1');
  wasmBinary = wasm.bytes;
  if (wasmBinary[0] !== 0 || wasmBinary[1] !== 0x61 || wasmBinary[2] !== 0x73 || wasmBinary[3] !== 0x6d) {
    throw new Error('Le cache WASM est corrompu ; rechargez la page pour reconstruire le cache.');
  }
  post({ type: 'progress', phase: 'libraries', message: 'Préchargement de BOSL, BOSL2 et MCAD…' });
  const entries = await Promise.all((Object.keys(libraryUrls) as Array<keyof typeof libraryUrls>).map(async (name) => {
    const asset = await loadBinaryAsset(libraryUrls[name], libraryKeys[name]);
    return [name, asset.bytes] as const;
  }));
  libraries = Object.fromEntries(entries) as OpenScadLibraries;
  compilationReady = true;
  post({ type: 'progress', phase: 'ready', message: 'OpenSCAD et les bibliothèques sont prêts.' });
}

const ready = preload().catch((error: unknown) => {
  // Keep the rejection for every queued request; do not turn it into a fake
  // successful compile or hide the asset error in a console-only log.
  if (error instanceof Error) throw error;
  throw new Error('Préchargement OpenSCAD impossible.');
});
// A preload can fail before the first compile request. Mark the rejection as
// handled here while preserving it for each request awaiting `ready`.
void ready.catch(() => undefined);

function serializeError(error: unknown, id: string, fatal = false): WorkerResponse {
  if (error instanceof OpenScadCompileError) {
    return {
      type: 'error',
      id,
      error: {
        code: error.code,
        message: error.message,
        ...(error.line === undefined ? {} : { line: error.line }),
        ...(error.column === undefined ? {} : { column: error.column }),
        logs: error.logs,
        ...(fatal ? { fatal: true } : {}),
      },
    };
  }
  const message = error instanceof Error ? error.message : 'Erreur OpenSCAD inconnue.';
  return { type: 'error', id, error: { code: 'OPENSCAD_ERROR', message, logs: [message], ...(fatal ? { fatal: true } : {}) } };
}

scope.onmessage = (event) => {
  const request = event.data;
  void (async () => {
    try {
      await ready;
      if (!wasmBinary) throw new Error('Le binaire OpenSCAD n’est pas initialisé.');
      if (request.type === 'preload') {
        post({ type: 'result', id: request.id, result: { ready: true } });
        return;
      }
      const input = { ...request.input, wasmBinary, libraries };
      if (request.type === 'dxf') {
        const result = await exportOpenScadDxf(input);
        post({ type: 'result', id: request.id, result });
        return;
      }
      const result = await compileOpenScad(input);
      post({ type: 'result', id: request.id, result }, [result.stlBuffer]);
    } catch (error) {
      post(serializeError(error, request.id, !compilationReady));
    }
  })();
};
