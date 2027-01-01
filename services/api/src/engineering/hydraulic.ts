import { ZodError } from 'zod';
import {
  HydraulicCalculationError,
  solveHydraulicPipe,
  type HydraulicPipeResult,
} from '@nexus-cad/unified-kernel';
import { AiHttpError, zodIssues } from '../ai/errors.js';

/** Validation et erreur HTTP du solveur hydraulique, sans appel IA. */
export function hydraulicPipe(input: unknown): HydraulicPipeResult {
  try {
    return solveHydraulicPipe(input);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new AiHttpError(422, 'HYDRAULIC_REQUEST_INVALID', 'La requête hydraulique est invalide.', {
        issues: zodIssues(error),
      });
    }
    if (error instanceof HydraulicCalculationError) {
      throw new AiHttpError(422, error.code, error.message);
    }
    throw error;
  }
}
