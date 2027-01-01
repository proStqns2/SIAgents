import { getArenaHealth } from '../../services/api/src/ai/health.js';
import { getHuggingFaceHealth } from '../../services/api/src/ai/huggingface.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../services/api/src/ai/serverless.js';

/**
 * Sonde Arena par défaut. La rewrite Vercel de /api/ai/huggingface/health
 * ajoute provider=huggingface pour partager cette fonction avec Hugging Face.
 */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'GET') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode GET requise.' } });
    return;
  }
  const provider = request.query?.provider;
  const huggingFace = provider === 'huggingface'
    || (Array.isArray(provider) && provider.includes('huggingface'));
  try {
    response.status(200).json(huggingFace ? await getHuggingFaceHealth() : await getArenaHealth());
  } catch (error) {
    sendAiError(response, error);
  }
}
