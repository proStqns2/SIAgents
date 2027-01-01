import {
  EngineeringGenerationResultSchema,
  type BlueprintDomain,
  type EngineeringGenerationResult,
  type EngineeringRequest,
} from '@nexus-cad/unified-kernel';
import { getArenaConfig, type ArenaRuntimeOptions } from './config.js';
import { requestArenaChat, resolveArenaModel } from './arena-client.js';
import { getOpenRouterConfig, requestOpenRouterChat } from './openrouter.js';
import { getGeminiConfig, requestGeminiChat } from './gemini.js';
import { getHuggingFaceConfig, requestHuggingFaceChat } from './huggingface.js';
import { formatBlueprintError, parseEngineeringBlueprintContent } from './blueprint-parser.js';
import { buildEngineeringMessages, type ChatMessage } from './prompt.js';
import { AiHttpError } from './errors.js';
import type { JobProvider } from '@nexus-cad/unified-kernel';

export const AI_ROUTER_TIMEOUT_MS = 15_000;
const PROVIDER_ATTEMPT_TIMEOUT_MS = 5_000;
const MAX_PROVIDER_ATTEMPTS = 3;
const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;

export type RouterRequest = Omit<EngineeringRequest, 'provider'> & { provider?: JobProvider };
export interface AiRouterOptions extends ArenaRuntimeOptions {
  fetchImpl?: typeof fetch;
}

interface CircuitState {
  failures: number;
  openedUntil: number;
}

const circuits = new Map<JobProvider, CircuitState>();

function configured(provider: JobProvider, env: NodeJS.ProcessEnv): boolean {
  if (provider === 'arena') return Boolean(env.ARENA_API_KEY?.trim() || env.Arena_API?.trim());
  if (provider === 'openrouter') return Boolean(env.OPENROUTER_API_KEY?.trim() && env.OPENROUTER_MODEL?.trim());
  if (provider === 'gemini') return Boolean(env.GEMINI_API_KEY?.trim() && env.GEMINI_MODEL?.trim());
  return Boolean((env.HF_TOKEN?.trim() || env.HUGGINGFACEHUB_API_TOKEN?.trim()) && env.HF_MODEL?.trim());
}

function circuitOpen(provider: JobProvider, now: number): boolean {
  const state = circuits.get(provider);
  if (!state) return false;
  if (state.openedUntil <= now) {
    circuits.delete(provider);
    return false;
  }
  return true;
}

function recordFailure(provider: JobProvider, now: number): void {
  const state = circuits.get(provider) ?? { failures: 0, openedUntil: 0 };
  state.failures += 1;
  if (state.failures >= CIRCUIT_FAILURE_THRESHOLD) state.openedUntil = now + CIRCUIT_OPEN_MS;
  circuits.set(provider, state);
}

function recordSuccess(provider: JobProvider): void {
  circuits.delete(provider);
}

async function callProvider(
  provider: JobProvider,
  request: RouterRequest,
  repair: { previousJson: string; error: string } | undefined,
  options: AiRouterOptions,
  timeoutMs: number,
): Promise<{ content: string; model: string | null }> {
  const env = options.env ?? process.env;
  const messages: ChatMessage[] = buildEngineeringMessages(request as EngineeringRequest, repair);
  const common = { ...options, env, fetchImpl: options.fetchImpl ?? fetch, timeoutMs };
  if (provider === 'arena') {
    const config = getArenaConfig(env);
    const model = await resolveArenaModel(config, common);
    return requestArenaChat(config, messages, model, common);
  }
  if (provider === 'openrouter') return requestOpenRouterChat(getOpenRouterConfig(env), messages, common);
  if (provider === 'gemini') return requestGeminiChat(getGeminiConfig(env), messages, common);
  return requestHuggingFaceChat(getHuggingFaceConfig(env), messages, { ...common, responseFormat: 'json' });
}

function providerOrder(requested: JobProvider | undefined, env: NodeJS.ProcessEnv): JobProvider[] {
  const all: JobProvider[] = ['arena', 'openrouter', 'gemini', 'huggingface'];
  const configuredProviders = all.filter((provider) => configured(provider, env));
  if (!requested) return configuredProviders;
  return [requested, ...configuredProviders.filter((provider) => provider !== requested)];
}

async function withinDeadline<T>(operation: Promise<T>, deadline: number, now: () => number): Promise<T> {
  const remaining = deadline - now();
  if (remaining <= 0) throw new AiHttpError(504, 'AI_ROUTER_TIMEOUT', `Le routeur IA a dépassé ${AI_ROUTER_TIMEOUT_MS} ms.`);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new AiHttpError(504, 'AI_ROUTER_TIMEOUT', `Le routeur IA a dépassé ${AI_ROUTER_TIMEOUT_MS} ms.`)), remaining);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function validBlueprint(content: string, domain: BlueprintDomain): EngineeringGenerationResult['blueprint'] {
  const parsed = parseEngineeringBlueprintContent(content);
  if (!parsed.success) throw parsed.error;
  if (domain !== 'multi' && parsed.data.domain !== domain) {
    throw new AiHttpError(422, 'ENGINEERING_DOMAIN_MISMATCH', `Le blueprint reçu ne correspond pas au domaine ${domain}.`);
  }
  return parsed.data;
}

/**
 * Routeur serveur avec timeout global, retries exponentiels, circuit-breaker
 * et fallback. Les clés ne sont lues que dans `env`, jamais dans le client.
 */
export async function generateWithRouter(
  input: RouterRequest,
  options: AiRouterOptions = {},
): Promise<EngineeringGenerationResult> {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const started = now();
  const deadline = started + AI_ROUTER_TIMEOUT_MS;
  const providers = providerOrder(input.provider, env);
  if (providers.length === 0) {
    throw new AiHttpError(503, 'AI_PROVIDERS_NOT_CONFIGURED', 'Aucun fournisseur IA configuré côté serveur. Configurez une clé et un modèle serveur, ou utilisez un prompt CAD déterministe supporté.');
  }
  const failures: string[] = [];
  let repair: { previousJson: string; error: string } | undefined;

  for (const provider of providers) {
    if (circuitOpen(provider, now())) {
      failures.push(`${provider}: circuit-breaker ouvert`);
      continue;
    }
    for (let attempt = 1; attempt <= MAX_PROVIDER_ATTEMPTS; attempt += 1) {
      const remaining = deadline - now();
      if (remaining <= 0) {
        throw new AiHttpError(504, 'AI_ROUTER_TIMEOUT', `Le routeur IA a dépassé ${AI_ROUTER_TIMEOUT_MS} ms.`, { failures });
      }
      let lastContent = '';
      try {
        const chat = await withinDeadline(
          callProvider(provider, input, repair, options, Math.min(PROVIDER_ATTEMPT_TIMEOUT_MS, remaining)),
          deadline,
          now,
        );
        lastContent = chat.content;
        const blueprint = validBlueprint(chat.content, input.domain);
        const result = EngineeringGenerationResultSchema.parse({
          modelUsed: chat.model || provider,
          latencyMs: Math.max(0, now() - started),
          blueprint,
          attempts: attempt,
        });
        recordSuccess(provider);
        return result;
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'erreur fournisseur inconnue';
        failures.push(`${provider} tentative ${attempt}: ${detail}`);
        recordFailure(provider, now());
        if (attempt < MAX_PROVIDER_ATTEMPTS) {
          repair = { previousJson: lastContent, error: formatRepairError(error) };
          const delay = Math.min(250 * 2 ** (attempt - 1), Math.max(0, deadline - now()));
          if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }
  }
  throw new AiHttpError(503, 'AI_ROUTER_EXHAUSTED', 'Tous les fournisseurs IA configurés ont échoué ou sont en circuit-breaker.', { failures });
}

function formatRepairError(error: unknown): string {
  if (error instanceof AiHttpError) return formatBlueprintError(error);
  return error instanceof Error ? error.message : 'Erreur fournisseur inconnue';
}

export function resetAiRouterCircuitsForTests(): void {
  circuits.clear();
}
