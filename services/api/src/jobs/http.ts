import type { FastifyInstance, FastifyReply } from 'fastify';
import { AiHttpError, toAiErrorResponse } from '../ai/errors.js';
import { jobManager } from './store.js';

const ARTIFACT_FORMATS = new Set(['stl', 'obj', 'glb', 'jscad', 'svg', 'png']);

function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  const response = toAiErrorResponse(error);
  return reply.code(response.status).send(response.body);
}

function streamOrigin(request: { headers: { origin?: string } }): string | undefined {
  const origin = request.headers.origin;
  if (!origin) return undefined;
  const configured = (process.env.NEXUS_WEB_ORIGIN ?? '').split(',').map((value) => value.trim());
  if (configured.includes(origin)) return origin;
  if (process.env.NODE_ENV !== 'production' && /^https:\/\/[a-z0-9-]+\.e2b\.app$/.test(origin)) return origin;
  return undefined;
}

export function registerJobRoutes(app: FastifyInstance): void {
  // Le contrat accepte jusqu'à 2 Mo d'image Base64, 1 Mo de JSON de référence
  // et l'historique ; la limite HTTP doit donc être cohérente avec Zod.
  app.post('/api/jobs/generate', { bodyLimit: 4_000_000 }, async (request, reply) => {
    try {
      return reply.code(202).send(jobManager.create(request.body));
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get('/api/jobs/:id', async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      return jobManager.getStatus(id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get('/api/jobs/:id/artifacts/:format', async (request, reply) => {
    try {
      const { id, format } = request.params as { id: string; format: string };
      if (!ARTIFACT_FORMATS.has(format)) throw new AiHttpError(422, 'JOB_ARTIFACT_FORMAT_INVALID', 'Format d’artefact invalide.');
      const artifact = jobManager.artifact(id, format);
      return reply
        .header('Content-Type', artifact.mimeType)
        .header('Content-Length', artifact.data.byteLength)
        .header('Content-Disposition', `inline; filename="siagents-${id}.${format}"`)
        .header('Cache-Control', 'private, no-store')
        .header('X-Content-Type-Options', 'nosniff')
        .send(artifact.data);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get('/api/jobs/:id/stream', async (request, reply) => {
    const { id } = request.params as { id: string };
    let subscription: ReturnType<typeof jobManager.subscribe> | undefined;
    const onUpdate = (): void => {
      if (!subscription || reply.raw.destroyed) return;
      try {
        const snapshot = jobManager.getStatus(id);
        const terminal = snapshot.status === 'succeeded' || snapshot.status === 'failed';
        writeSse(reply, terminal ? 'result' : 'status', snapshot);
        if (terminal) finish();
      } catch {
        // La connexion sera fermée par le prochain état ou par le heartbeat ;
        // l'état reste interrogeable via GET /api/jobs/:id.
      }
    };
    try {
      subscription = jobManager.subscribe(id, onUpdate);
    } catch (error) {
      return sendError(reply, error);
    }

    let finished = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const cleanup = (): void => {
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = undefined;
      subscription?.unsubscribe();
    };
    const finish = (): void => {
      if (finished) return;
      finished = true;
      cleanup();
      if (!reply.raw.destroyed) reply.raw.end();
    };
    const initial = subscription.initial;
    const initialTerminal = initial.status === 'succeeded' || initial.status === 'failed';
    const origin = streamOrigin(request);
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    });
    reply.raw.write('retry: 3000\n\n');
    writeSse(reply, initialTerminal ? 'result' : 'status', initial);
    if (initialTerminal) {
      finish();
      return;
    }
    heartbeat = setInterval(() => {
      if (!reply.raw.destroyed) reply.raw.write(': keep-alive\n\n');
    }, 15_000);
    heartbeat.unref();
    reply.raw.on('close', cleanup);
  });
}

function writeSse(reply: FastifyReply, event: string, value: unknown): void {
  if (reply.raw.destroyed) return;
  reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
}
