import { ArenaHealthSchema, type ArenaHealth } from '@nexus-cad/unified-kernel';
import { listArenaModels } from './arena-client.js';
import { getArenaConfig, normalizeArenaModel, type ArenaRuntimeOptions } from './config.js';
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
  const configuredModel = normalizeArenaModel(env.ARENA_MODEL);
  try {
    const config = getArenaConfig(env);
    // La sonde vérifie l’accès à l’API, mais ne choisit pas arbitrairement un
    // modèle direct : Arena Auto route lui-même la requête.
    await listArenaModels(config, {
      ...options,
      env,
      fetchImpl: options.fetchImpl ?? fetch,
      timeoutMs: 5_000,
    });
    return ArenaHealthSchema.parse({
      configured: true,
      reachable: true,
      latencyMs: Math.max(0, now() - started),
      model: config.model,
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
