import { getArenaHealth } from '../../services/api/src/ai/health.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../services/api/src/ai/serverless.js';

export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'GET') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode GET requise.' } });
    return;
  }
  try {
    response.status(200).json(await getArenaHealth());
  } catch (error) {
    sendAiError(response, error);
  }
}
