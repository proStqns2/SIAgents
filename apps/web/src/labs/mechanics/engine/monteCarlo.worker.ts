/// <reference lib="webworker" />

import { MechanicalSceneSchema, type MechanicalSceneIR } from '../schema';
import { runMonteCarlo, type MonteCarloResult } from './monteCarlo';

export interface MonteCarloWorkerRequest {
  type: 'run';
  scene: MechanicalSceneIR;
  runs?: number;
  seed?: number;
  requestId: number;
}

export type MonteCarloWorkerResponse =
  | { type: 'result'; requestId: number; result: MonteCarloResult }
  | { type: 'error'; requestId: number; message: string };

const worker = self as unknown as DedicatedWorkerGlobalScope;

worker.onmessage = (event: MessageEvent<MonteCarloWorkerRequest>) => {
  try {
    if (event.data.type !== 'run') throw new Error('Message Monte Carlo inconnu.');
    const scene = MechanicalSceneSchema.parse(event.data.scene);
    const result = runMonteCarlo(scene, { runs: event.data.runs, seed: event.data.seed });
    const response: MonteCarloWorkerResponse = { type: 'result', requestId: event.data.requestId, result };
    worker.postMessage(response);
  } catch (error) {
    const response: MonteCarloWorkerResponse = {
      type: 'error',
      requestId: event.data.requestId,
      message: error instanceof Error ? error.message : 'Erreur Monte Carlo inconnue.',
    };
    worker.postMessage(response);
  }
};
