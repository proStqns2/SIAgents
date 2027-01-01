import { getArenaHealth } from '../../services/api/src/ai/health.js';
import { getHuggingFaceHealth } from '../../services/api/src/ai/huggingface.js';
import { generateMechAgent, toMechErrorResponse } from '../../services/api/src/ai/mech-agent.js';
import { generateCadamAgent } from '../../services/api/src/ai/cadam-agent.js';
import { sendAiError, type ServerlessRequest, type ServerlessResponse } from '../../services/api/src/ai/serverless.js';

/**
 * Sonde Arena par défaut. Les rewrites Vercel de Hugging Face et MechAgent
 * partagent cette fonction pour rester sous la limite Hobby de 12 fonctions.
 */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  const provider = request.query?.provider;
  const huggingFace = provider === 'huggingface'
    || (Array.isArray(provider) && provider.includes('huggingface'));
  const mechAgent = provider === 'mech-agent'
    || (Array.isArray(provider) && provider.includes('mech-agent'));
  const cadam = provider === 'cadam'
    || (Array.isArray(provider) && provider.includes('cadam'));

  if (cadam) {
    if (request.method && request.method !== 'POST') {
      response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode POST requise.' } });
      return;
    }
    try {
      response.status(200).json(await generateCadamAgent(request.body));
    } catch (error) {
      sendAiError(response, error);
    }
    return;
  }

  if (mechAgent) {
    if (request.method && request.method !== 'POST') {
      response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode POST requise.' } });
      return;
    }
    try {
      response.status(200).json(await generateMechAgent(request.body));
    } catch (error) {
      const result = toMechErrorResponse(error);
      response.status(result.status).json(result.body);
    }
    return;
  }

  if (request.method && request.method !== 'GET') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode GET requise.' } });
    return;
  }
  try {
    response.status(200).json(huggingFace ? await getHuggingFaceHealth() : await getArenaHealth());
  } catch (error) {
    sendAiError(response, error);
  }
}
