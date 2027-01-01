import Fastify from 'fastify';
import cors from '@fastify/cors';
import { HealthSchema } from '@nexus-cad/unified-kernel';
import { getVersionMetadata } from './build-metadata.js';
import { generateEngineering } from './ai/generate-engineering.js';
import { getArenaHealth } from './ai/health.js';
import { getHuggingFaceHealth } from './ai/huggingface.js';
import { generateMake, getMakeHealth, toMakeErrorResponse } from './ai/make.js';
import { generateMechAgent, toMechErrorResponse } from './ai/mech-agent.js';
import { generateCadamAgent } from './ai/cadam-agent.js';
import { toAiErrorResponse } from './ai/errors.js';
import { syncOperations, toSyncErrorResponse } from './sync.js';
import { signPrivateAsset } from './assets.js';
import { askMechanics } from './mechanics/ask.js';
import { askDoom } from './doom/ask.js';
import { getDoomHealth } from './doom/health.js';
import { hydraulicPipe } from './engineering/hydraulic.js';
import { buildEngineeringArtifacts } from './engineering/artifacts.js';
import { registerJobRoutes } from './jobs/http.js';

const app = Fastify({ logger: true });

const configuredOrigins = (process.env.NEXUS_WEB_ORIGIN ?? 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const vercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
].filter(Boolean);
const allowedOrigins = [...configuredOrigins, ...vercelOrigins];

function isAllowedOrigin(origin: string): boolean {
  if (allowedOrigins.includes(origin)) return true;
  // Les previews Arena ont un sous-domaine dynamique. En développement seulement,
  // autoriser ce motif évite de coder le sandboxId dans la configuration.
  return process.env.NODE_ENV !== 'production' && /^https:\/\/[a-z0-9-]+\.e2b\.app$/.test(origin);
}

await app.register(cors, {
  origin: (origin, callback) => {
    // Les requêtes non navigateur (health checks, workers) n'ont pas d'Origin.
    if (!origin || isAllowedOrigin(origin)) callback(null, true);
    else callback(null, false);
  },
  credentials: true,
});

app.addHook('onRequest', async (request, reply) => {
  const origin = request.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    return reply.code(403).send({
      error: { code: 'FORBIDDEN_ORIGIN', message: 'Origin non autorisée' },
    });
  }
});

app.addHook('onSend', async (_request, reply, payload) => {
  reply
    .header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https: wss:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'")
    .header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')
    .header('X-Content-Type-Options', 'nosniff')
    .header('X-Frame-Options', 'DENY')
    .header('Referrer-Policy', 'strict-origin-when-cross-origin')
    .header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  return payload;
});

app.get('/api/health', async () => HealthSchema.parse({
  status: 'ok',
  service: 'nexus-cad-api',
  phase: 1,
}));

app.get('/api/version', async () => getVersionMetadata());

app.post('/api/ai/generate-engineering', async (request, reply) => {
  try {
    return await generateEngineering(request.body);
  } catch (error) {
    const response = toAiErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.get('/api/ai/health', async () => getArenaHealth());

app.get('/api/ai/huggingface/health', async () => getHuggingFaceHealth());

app.post('/api/ai/make/generate', { bodyLimit: 4_000_000 }, async (request, reply) => {
  try {
    return await generateMake(request.body);
  } catch (error) {
    const response = toMakeErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.get('/api/ai/make/health', async () => getMakeHealth());

app.post('/api/mech-agent/generate', { bodyLimit: 4_000_000 }, async (request, reply) => {
  try {
    return await generateMechAgent(request.body);
  } catch (error) {
    const response = toMechErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.post('/api/cadam/generate', { bodyLimit: 4_000_000 }, async (request, reply) => {
  try {
    return await generateCadamAgent(request.body);
  } catch (error) {
    const response = toAiErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.post('/api/engineering/hydraulic', async (request, reply) => {
  try {
    return hydraulicPipe(request.body);
  } catch (error) {
    const response = toAiErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.post('/api/engineering/artifacts', { bodyLimit: 2_000_000 }, async (request, reply) => {
  try {
    return await buildEngineeringArtifacts(request.body);
  } catch (error) {
    const response = toAiErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.post('/api/mechanics/ask', async (request, reply) => {
  try {
    return await askMechanics(request.body);
  } catch (error) {
    const response = toAiErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.post('/api/doom/ask', async (request, reply) => {
  try {
    return await askDoom(request.body);
  } catch (error) {
    const response = toAiErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.get('/api/doom/health', async (request, reply) => {
  try {
    const query = request.query as { probe?: string };
    return await getDoomHealth({ probe: query.probe === 'true' });
  } catch (error) {
    const response = toAiErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.post('/api/sync/operations', async (request, reply) => {
  try {
    return await syncOperations(request.body, request.headers.authorization);
  } catch (error) {
    const response = toSyncErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

app.post('/api/assets/sign', async (request, reply) => {
  try {
    return await signPrivateAsset(request.body, request.headers.authorization);
  } catch (error) {
    const response = toSyncErrorResponse(error);
    return reply.code(response.status).send(response.body);
  }
});

registerJobRoutes(app);

const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: '0.0.0.0' });

export { app };
