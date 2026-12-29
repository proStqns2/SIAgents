import type { CadExecutionInput, CadFormat } from './cad.js';

export interface CadWorkerRequest {
  id: string;
  input: CadExecutionInput;
  formats: CadFormat[];
}

export interface CadWorkerError {
  code: string;
  message: string;
  line?: number;
  column?: number;
}

export type CadWorkerResponse =
  | { id: string; ok: true; result: import('./cad.js').CadBuildResult }
  | { id: string; ok: false; error: CadWorkerError };
