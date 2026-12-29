import type { z } from 'zod';

export interface AiIssue {
  path: string;
  message: string;
  line?: number;
  column?: number;
}

export interface AiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class AiHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AiHttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function zodIssues(error: z.ZodError): AiIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.') || 'root',
    message: issue.message,
  }));
}

export function toAiErrorResponse(error: unknown): { status: number; body: AiErrorBody } {
  if (error instanceof AiHttpError) {
    return {
      status: error.status,
      body: { error: { code: error.code, message: error.message, details: error.details } },
    };
  }
  if (error instanceof Error) {
    return {
      status: 500,
      body: { error: { code: 'INTERNAL_AI_ERROR', message: error.message } },
    };
  }
  return {
    status: 500,
    body: { error: { code: 'INTERNAL_AI_ERROR', message: 'Erreur interne du routeur IA' } },
  };
}
