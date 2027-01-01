import {
  DoomHealthSchema,
  type DoomHealth,
  type DoomProvider,
  type DoomProviderHealth,
} from '@nexus-cad/unified-kernel';
import { normalizeArenaModel, type ArenaRuntimeOptions } from '../ai/config.js';
import { getArenaHealth } from '../ai/health.js';
import { getHuggingFaceHealth } from '../ai/huggingface.js';
import { getGeminiHealth } from '../ai/gemini.js';
import { getOpenRouterHealth } from '../ai/openrouter.js';

export interface DoomHealthOptions extends ArenaRuntimeOptions {
  /** Sans sonde, l’état de configuration est renvoyé immédiatement. */
  probe?: boolean;
}

interface ProviderProbe {
  configured: boolean;
  reachable: boolean;
  model: string | null;
  error?: string;
}

function shortError(value: string | undefined): string | undefined {
  return value?.slice(0, 500);
}

function unprobedStatus(
  provider: DoomProvider,
  configured: boolean,
  model: string | null,
  error?: string,
): DoomProviderHealth {
  return {
    provider,
    configured,
    reachable: null,
    model,
    ...(error ? { error: shortError(error) } : {}),
  };
}

function probedStatus(provider: DoomProvider, status: ProviderProbe): DoomProviderHealth {
  return {
    provider,
    configured: status.configured,
    reachable: status.reachable,
    model: status.model,
    ...(status.error ? { error: shortError(status.error) } : {}),
  };
}

/** État public sans secret ; la sonde réseau est explicite avec ?probe=true. */
export async function getDoomHealth(options: DoomHealthOptions = {}): Promise<DoomHealth> {
  const env = options.env ?? process.env;
  const arenaConfigured = Boolean(env.ARENA_API_KEY?.trim() || env.Arena_API?.trim());
  const huggingFaceConfigured = Boolean(
    (env.HF_TOKEN?.trim() || env.HUGGINGFACEHUB_API_TOKEN?.trim()) && env.HF_MODEL?.trim(),
  );
  const geminiConfigured = Boolean(env.GEMINI_API_KEY?.trim() && env.GEMINI_MODEL?.trim());
  const openRouterConfigured = Boolean(env.OPENROUTER_API_KEY?.trim() && env.OPENROUTER_MODEL?.trim());

  if (options.probe) {
    const [arena, huggingFace, gemini, openRouter] = await Promise.all([
      getArenaHealth({ ...options, env }),
      getHuggingFaceHealth({ ...options, env }),
      getGeminiHealth({ ...options, env }),
      getOpenRouterHealth({ ...options, env }),
    ]);
    const providers: DoomProviderHealth[] = [
      probedStatus('arena', arena),
      probedStatus('huggingface', huggingFace),
      probedStatus('gemini', gemini),
      probedStatus('openrouter', openRouter),
    ];
    return DoomHealthSchema.parse({ providers });
  }

  const providers: DoomProviderHealth[] = [
    unprobedStatus(
      'arena',
      arenaConfigured,
      arenaConfigured ? normalizeArenaModel(env.ARENA_MODEL) : null,
      arenaConfigured ? undefined : 'ARENA_API_KEY n’est pas configurée côté serveur.',
    ),
    unprobedStatus(
      'huggingface',
      huggingFaceConfigured,
      env.HF_MODEL?.trim() || null,
      huggingFaceConfigured ? undefined : 'HF_TOKEN et HF_MODEL doivent être configurés côté serveur.',
    ),
    unprobedStatus(
      'gemini',
      geminiConfigured,
      env.GEMINI_MODEL?.trim() || null,
      geminiConfigured ? undefined : !env.GEMINI_API_KEY?.trim()
        ? 'GEMINI_API_KEY n’est pas configurée côté serveur.'
        : 'GEMINI_MODEL n’est pas configuré côté serveur.',
    ),
    unprobedStatus(
      'openrouter',
      openRouterConfigured,
      env.OPENROUTER_MODEL?.trim() || null,
      openRouterConfigured ? undefined : !env.OPENROUTER_API_KEY?.trim()
        ? 'OPENROUTER_API_KEY n’est pas configurée côté serveur.'
        : 'OPENROUTER_MODEL n’est pas configuré côté serveur.',
    ),
  ];
  return DoomHealthSchema.parse({ providers });
}
