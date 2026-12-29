import { generateEngineering } from '../../services/api/src/ai/generate-engineering.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../services/api/src/ai/serverless.js';

/** Route Vercel : la clé reste dans l’environnement serveur. */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'POST') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode POST requise.' } });
    return;
  }
  try {
    const result = await generateEngineering(request.body);
    response.status(200).json(result);
  } catch (error) {
    sendAiError(response, error);
  }
}
