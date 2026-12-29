import { toAiErrorResponse } from './errors.js';

export interface ServerlessRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

export interface ServerlessResponse {
  status(code: number): ServerlessResponse;
  json(body: unknown): void;
}

export function sendAiError(response: ServerlessResponse, error: unknown): void {
  const result = toAiErrorResponse(error);
  response.status(result.status).json(result.body);
}
