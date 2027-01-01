import { askMechanics } from '../../services/api/src/mechanics/ask.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../services/api/src/ai/serverless.js';

/** Route Vercel : ARENA_API_KEY reste exclusivement dans l’environnement serveur. */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'POST') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode POST requise.' } });
    return;
  }
  try {
    const result = await askMechanics(request.body);
    response.status(200).json(result);
  } catch (error) {
    sendAiError(response, error);
  }
}
