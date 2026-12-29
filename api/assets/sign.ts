import { signPrivateAsset } from '../../services/api/src/assets.js';
import { toSyncErrorResponse } from '../../services/api/src/sync.js';
import type { ServerlessRequest, ServerlessResponse } from '../../services/api/src/ai/serverless.js';

export default async function handler(request: ServerlessRequest, response: ServerlessResponse): Promise<void> {
  if (request.method && request.method !== 'POST') {
    response.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode POST requise.' } });
    return;
  }
  const authorization = request.headers?.authorization;
  try {
    const token = Array.isArray(authorization) ? authorization[0] : authorization;
    response.status(200).json(await signPrivateAsset(request.body, token));
  } catch (error) {
    const result = toSyncErrorResponse(error);
    response.status(result.status).json(result.body);
  }
}
