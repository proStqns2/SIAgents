import { askDoom } from '../../services/api/src/doom/ask.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../services/api/src/ai/serverless.js';

/** Route Vercel : les clés restent exclusivement dans l’environnement serveur. */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'POST') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode POST requise.' } });
    return;
  }
  try {
    response.status(200).json(await askDoom(request.body));
  } catch (error) {
    sendAiError(response, error);
  }
}
