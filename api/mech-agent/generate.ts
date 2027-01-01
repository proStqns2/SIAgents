import { generateMechAgent, toMechErrorResponse } from '../../services/api/src/ai/mech-agent.js';
import type { ServerlessRequest, ServerlessResponse } from '../../services/api/src/ai/serverless.js';

/** Vercel route: credentials remain in the serverless environment. */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'POST') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode POST requise.' } });
    return;
  }
  try {
    const result = await generateMechAgent(request.body);
    response.status(200).json(result);
  } catch (error) {
    const result = toMechErrorResponse(error);
    response.status(result.status).json(result.body);
  }
}
