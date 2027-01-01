import { generateMake } from '../../../services/api/src/ai/make.js';
import { sendMakeError, type ServerlessRequest, type ServerlessResponse } from '../../../services/api/src/ai/serverless.js';

/** Route Vercel : les identifiants Make restent dans l’environnement serveur. */
export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'POST') {
    response.status(405).json({ ok: false, error: 'Méthode POST requise.' });
    return;
  }
  try {
    response.status(200).json(await generateMake(request.body));
  } catch (error) {
    sendMakeError(response, error);
  }
}
