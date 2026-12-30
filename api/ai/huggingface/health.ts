import { getHuggingFaceHealth } from '../../../services/api/src/ai/huggingface.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../../services/api/src/ai/serverless.js';

/** Santé du fournisseur HF, sans exposer le token côté client. */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'GET') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode GET requise.' } });
    return;
  }
  try {
    response.status(200).json(await getHuggingFaceHealth());
  } catch (error) {
    sendAiError(response, error);
  }
}
