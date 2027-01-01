import { getDoomHealth } from '../../services/api/src/doom/health.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../services/api/src/ai/serverless.js';

export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'GET') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode GET requise.' } });
    return;
  }
  try {
    const probe = request.query?.probe;
    response.status(200).json(await getDoomHealth({ probe: probe === 'true' || (Array.isArray(probe) && probe.includes('true')) }));
  } catch (error) {
    sendAiError(response, error);
  }
}
