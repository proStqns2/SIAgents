import { ArenaHealthSchema, type ArenaHealth } from '@nexus-cad/unified-kernel';
import { listArenaModels } from './arena-client.js';
import { getArenaConfig, type ArenaRuntimeOptions } from './config.js';
import { AiHttpError } from './errors.js';

export async function getArenaHealth(options: ArenaRuntimeOptions = {}): Promise<ArenaHealth> {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const hasKey = Boolean(env.ARENA_API_KEY?.trim() || env.Arena_API?.trim());
  if (!hasKey) {
    return ArenaHealthSchema.parse({
      configured: false,
      reachable: false,
      latencyMs: null,
      model: null,
      error: 'ARENA_API_KEY n’est pas configurée côté serveur.',
    });
  }

  const started = now();
  let configuredModel: string | null = env.ARENA_MODEL?.trim() || 'auto';
  if (configuredModel === 'auto') configuredModel = null;
  try {
    const config = getArenaConfig(env);
    const models = await listArenaModels(config, {
      ...options,
      env,
      fetchImpl: options.fetchImpl ?? fetch,
      timeoutMs: 5_000,
    });
    const model = config.model === 'auto' ? models[0] ?? null : config.model;
    return ArenaHealthSchema.parse({
      configured: true,
      reachable: true,
      latencyMs: Math.max(0, now() - started),
      model,
    });
  } catch (error) {
    const aiError = error instanceof AiHttpError
      ? error
      : new AiHttpError(502, 'ARENA_HEALTH_ERROR', 'Le test de connectivité Arena AI a échoué.');
    return ArenaHealthSchema.parse({
      configured: true,
      reachable: false,
      latencyMs: Math.max(0, now() - started),
      model: configuredModel,
      error: aiError.message,
    });
  }
}
