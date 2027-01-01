import { getMakeHealth } from '../../../services/api/src/ai/make.js';
import type { ServerlessRequest, ServerlessResponse } from '../../../services/api/src/ai/serverless.js';

/** Sonde de configuration légère, sans génération Gemini. */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'GET') {
    response.status(405).json({ ok: false, error: 'Méthode GET requise.' });
    return;
  }
  response.status(200).json(getMakeHealth());
}
