import {
  CadamArtifactSchema,
  CadamGenerationResponseSchema,
  MechRequestSchema,
  type CadamGenerationResponse,
  type MechProvider,
  type MechRequest,
} from '@nexus-cad/unified-kernel';
import { getArenaConfig, type ArenaRuntimeOptions } from './config.js';
import { resolveArenaModel, requestArenaChat } from './arena-client.js';
import { getGeminiConfig, requestGeminiChat } from './gemini.js';
import { getOpenRouterConfig, requestOpenRouterChat } from './openrouter.js';
import { AiHttpError, zodIssues } from './errors.js';
import type { ChatMessage } from './prompt.js';
import { CADAM_ARTIFACT_INSTRUCTION, CADAM_PARAMETRIC_AGENT_PROMPT } from './cadam-prompt.js';

export const CADAM_GENERATION_TIMEOUT_MS = 55_000;
export const CADAM_PROVIDER_TIMEOUT_MS = 25_000;

export interface CadamRuntimeOptions extends ArenaRuntimeOptions {
  timeoutMs?: number;
}

type CadamServerProvider = Exclude<MechProvider, 'auto' | 'arena-auto'>;
type ProviderChat = { content: string; model: string };

function parseRequest(input: unknown): MechRequest {
  const parsed = MechRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(400, 'CADAM_REQUEST_INVALID', 'La requête CADAM est invalide.', {
      issues: zodIssues(parsed.error),
    });
  }
  return parsed.data;
}

function providerConfigured(provider: CadamServerProvider, env: NodeJS.ProcessEnv): boolean {
  switch (provider) {
    case 'gemini':
      return Boolean((env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim()) && env.GEMINI_MODEL?.trim());
    case 'arena':
      return Boolean(env.ARENA_API_KEY?.trim() || env.Arena_API?.trim());
    case 'openrouter':
      return Boolean(env.OPENROUTER_API_KEY?.trim() && env.OPENROUTER_MODEL?.trim());
    case 'anthropic':
      return Boolean(env.ANTHROPIC_API_KEY?.trim() && env.ANTHROPIC_MODEL?.trim());
  }
}

function providerOrder(requested: MechProvider | undefined, env: NodeJS.ProcessEnv): CadamServerProvider[] {
  if (requested === 'arena-auto') {
    return providerConfigured('arena', env) ? ['arena'] : [];
  }
  if (requested && requested !== 'auto') {
    return providerConfigured(requested, env) ? [requested] : [];
  }
  // Auto is a fallback chain, not a request to spend several provider quotas.
  // A provider is tried only after the preceding one failed.
  const order: CadamServerProvider[] = ['openrouter', 'gemini', 'arena', 'anthropic'];
  return order.filter((provider) => providerConfigured(provider, env));
}

function geminiConfig(env: NodeJS.ProcessEnv) {
  return getGeminiConfig({
    ...env,
    GEMINI_API_KEY: env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim() || '',
  });
}

function messageText(content: ChatMessage['content']): string {
  if (typeof content === 'string') return content;
  return content.filter((part) => part.type === 'text').map((part) => part.text).join('\n');
}

function buildMessages(request: MechRequest, repair?: { previous: string; error: string }): ChatMessage[] {
  const context: string[] = [];
  if (request.history?.length) {
    context.push(`Historique de la conversation (contexte uniquement) :\n${request.history
      .map((message) => `${message.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${message.content}`)
      .join('\n')}`);
  }
  context.push(`Demande de l’utilisateur :\n${request.prompt}`);
  if (request.currentScadCode) {
    context.push(`Code OpenSCAD actuel à modifier :\n${request.currentScadCode}`);
  }
  if (request.parameterValues && Object.keys(request.parameterValues).length > 0) {
    context.push(`Valeurs des paramètres actuelles :\n${JSON.stringify(request.parameterValues)}`);
  }
  if (request.repairPreviousCode) {
    context.push(`Code OpenSCAD à corriger :\n${request.repairPreviousCode}`);
  }
  if (request.repairError) {
    context.push(`Erreur OpenSCAD exacte à corriger :\n${request.repairError}`);
  }
  if (repair) {
    context.push(`Réponse JSON précédente à corriger :\n${repair.previous.slice(0, 20_000)}`);
    context.push(`Erreur de validation :\n${repair.error}`);
  }
  const text = context.join('\n\n');
  const system = `${CADAM_PARAMETRIC_AGENT_PROMPT}${CADAM_ARTIFACT_INSTRUCTION}`;
  if (request.imageBase64 && request.imageMimeType) {
    return [
      { role: 'system', content: system },
      {
        role: 'user',
        content: [
          { type: 'text', text },
          {
            type: 'image_url',
            image_url: { url: `data:${request.imageMimeType};base64,${request.imageBase64}` },
          },
        ],
      },
    ];
  }
  return [
    { role: 'system', content: system },
    { role: 'user', content: text },
  ];
}

function anthropicBlocks(content: ChatMessage['content']): Array<Record<string, unknown>> {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  return content.map((part) => {
    if (part.type === 'text') return { type: 'text', text: part.text };
    const match = /^data:([^;]+);base64,(.+)$/.exec(part.image_url.url);
    if (!match) throw new AiHttpError(422, 'CADAM_IMAGE_INVALID', 'Une image Anthropic doit être une data-URL base64.');
    const mediaType = match[1] as 'image/png' | 'image/jpeg' | 'image/webp';
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mediaType)) {
      throw new AiHttpError(422, 'CADAM_IMAGE_INVALID', 'Format d’image Anthropic non pris en charge.');
    }
    return {
      type: 'image',
      source: { type: 'base64', media_type: mediaType, data: match[2] },
    };
  });
}

async function requestAnthropic(
  messages: ChatMessage[],
  options: CadamRuntimeOptions & { timeoutMs: number },
): Promise<ProviderChat> {
  const env = options.env ?? process.env;
  const apiKey = env.ANTHROPIC_API_KEY?.trim() ?? '';
  const model = env.ANTHROPIC_MODEL?.trim() ?? '';
  if (!apiKey || !model) {
    throw new AiHttpError(503, 'ANTHROPIC_CONFIG_MISSING', 'ANTHROPIC_API_KEY et ANTHROPIC_MODEL doivent être configurées côté serveur.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, options.timeoutMs));
  try {
    const response = await (options.fetchImpl ?? fetch)('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 16_000,
        system: messages.filter((message) => message.role === 'system').map((message) => messageText(message.content)).join('\n'),
        messages: messages.filter((message) => message.role === 'user').map((message) => ({
          role: 'user',
          content: anthropicBlocks(message.content),
        })),
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new AiHttpError(401, 'ANTHROPIC_UNAUTHORIZED', 'La clé Anthropic est invalide ou non autorisée.');
      }
      if (response.status === 429) throw new AiHttpError(429, 'ANTHROPIC_RATE_LIMIT', 'Le quota Anthropic est atteint.');
      if (response.status === 408 || response.status === 504) throw new AiHttpError(504, 'ANTHROPIC_TIMEOUT', 'Anthropic a expiré.');
      throw new AiHttpError(response.status === 400 || response.status === 422 ? 422 : 502, 'ANTHROPIC_UPSTREAM_ERROR', `Anthropic a répondu avec le statut HTTP ${response.status}.`);
    }
    const payload: unknown = await response.json();
    if (typeof payload !== 'object' || payload === null || !('content' in payload) || !Array.isArray(payload.content)) {
      throw new AiHttpError(502, 'ANTHROPIC_INVALID_RESPONSE', 'La réponse Anthropic ne contient pas de contenu.');
    }
    const content = payload.content.flatMap((block: unknown) => {
      if (typeof block !== 'object' || block === null || !('type' in block) || block.type !== 'text' || !('text' in block) || typeof block.text !== 'string') return [];
      return [block.text];
    }).join('');
    if (!content) throw new AiHttpError(502, 'ANTHROPIC_INVALID_RESPONSE', 'La réponse Anthropic ne contient pas de texte.');
    return { content, model };
  } catch (error) {
    if (error instanceof AiHttpError) throw error;
    if (controller.signal.aborted) throw new AiHttpError(504, 'ANTHROPIC_TIMEOUT', 'Anthropic a dépassé le timeout.');
    throw new AiHttpError(502, 'ANTHROPIC_NETWORK_ERROR', `Impossible de joindre Anthropic : ${error instanceof Error ? error.message : 'erreur réseau'}`);
  } finally {
    clearTimeout(timer);
  }
}

async function callProvider(
  provider: CadamServerProvider,
  request: MechRequest,
  repair: { previous: string; error: string } | undefined,
  options: CadamRuntimeOptions,
  timeoutMs: number,
): Promise<ProviderChat> {
  const env = options.env ?? process.env;
  const messages = buildMessages(request, repair);
  const common = {
    ...options,
    env,
    fetchImpl: options.fetchImpl ?? fetch,
    timeoutMs,
  };
  switch (provider) {
    case 'openrouter': {
      const config = getOpenRouterConfig(env);
      const chat = await requestOpenRouterChat(config, messages, {
        ...common,
        responseFormat: 'json',
        maxOutputTokens: 16_000,
      });
      return { content: chat.content, model: chat.model || config.model };
    }
    case 'gemini': {
      const config = geminiConfig(env);
      const chat = await requestGeminiChat(config, messages, {
        ...common,
        responseFormat: 'json',
        maxOutputTokens: 16_000,
      });
      return { content: chat.content, model: chat.model || config.model };
    }
    case 'arena': {
      const config = getArenaConfig(env);
      const model = await resolveArenaModel(config, common);
      const chat = await requestArenaChat(config, messages, model, {
        ...common,
        responseFormat: 'json',
        maxOutputTokens: 16_000,
      });
      return { content: chat.content, model: chat.model || model };
    }
    case 'anthropic':
      return requestAnthropic(messages, { ...common, timeoutMs });
  }
}

function jsonCandidate(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('La réponse IA ne contient pas d’objet JSON.');
  return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
}

function unwrapArtifact(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  for (const key of ['artifact', 'result', 'input', 'build_parametric_model']) {
    if (key in record) return unwrapArtifact(record[key]);
  }
  return value;
}

function normalizeCode(code: string): string {
  return code.trim().replace(/^```(?:scad|openscad)?\s*/i, '').replace(/\s*```$/, '');
}

/** Parse the exact CADAM build_parametric_model input contract. */
export function parseCadamArtifactContent(content: string): { artifact: { title: string; version: string; code: string }; raw: unknown } {
  let candidate: unknown;
  try {
    candidate = unwrapArtifact(jsonCandidate(content));
  } catch (error) {
    throw new AiHttpError(502, 'CADAM_RESPONSE_INVALID', 'La réponse IA CADAM n’est pas un objet JSON valide.', {
      issues: [{ path: 'root', message: error instanceof Error ? error.message : 'JSON invalide' }],
    });
  }
  if (typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate) && 'code' in candidate) {
    const code = (candidate as { code: unknown }).code;
    // Do not stringify arbitrary objects: that could accidentally turn a
    // malformed provider response into an apparently valid SCAD string.
    candidate = typeof code === 'string' ? { ...candidate, code: normalizeCode(code) } : candidate;
  }
  const parsed = CadamArtifactSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new AiHttpError(502, 'CADAM_RESPONSE_INVALID', 'La réponse IA CADAM ne respecte pas le contrat build_parametric_model.', {
      issues: zodIssues(parsed.error),
    });
  }
  return { artifact: parsed.data, raw: candidate };
}

async function withinDeadline<T>(operation: Promise<T>, deadline: number, now: () => number, timeoutMs: number): Promise<T> {
  const remaining = deadline - now();
  if (remaining <= 0) throw new AiHttpError(504, 'CADAM_TIMEOUT', 'Le délai global CADAM est dépassé.');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new AiHttpError(504, 'CADAM_TIMEOUT', `Le délai global CADAM de ${Math.round(timeoutMs / 1000)} secondes est dépassé.`)), remaining);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function canFallback(error: AiHttpError): boolean {
  return error.status === 429 || error.status >= 500;
}

export async function generateCadamAgent(
  input: unknown,
  options: CadamRuntimeOptions = {},
): Promise<CadamGenerationResponse> {
  const request = parseRequest(input);
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now;
  const started = now();
  const timeoutMs = Math.max(1, options.timeoutMs ?? CADAM_GENERATION_TIMEOUT_MS);
  const deadline = started + timeoutMs;
  const providers = providerOrder(request.provider, env);
  if (providers.length === 0) {
    throw new AiHttpError(503, 'CADAM_PROVIDERS_NOT_CONFIGURED', 'Aucun fournisseur CADAM configuré. Renseignez côté serveur GEMINI_API_KEY + GEMINI_MODEL, OPENROUTER_API_KEY + OPENROUTER_MODEL, ANTHROPIC_API_KEY + ANTHROPIC_MODEL, ou Arena_API.');
  }

  const failures: string[] = [];
  let lastError: AiHttpError | undefined;
  for (const provider of providers) {
    let repair: { previous: string; error: string } | undefined;
    let previousContent = '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const remaining = deadline - now();
        if (remaining <= 0) throw new AiHttpError(504, 'CADAM_TIMEOUT', 'Le délai global CADAM est dépassé.');
        const chat = await withinDeadline(
          callProvider(provider, request, repair, options, Math.min(remaining, CADAM_PROVIDER_TIMEOUT_MS)),
          deadline,
          now,
          timeoutMs,
        );
        previousContent = chat.content;
        const { artifact } = parseCadamArtifactContent(chat.content);
        return CadamGenerationResponseSchema.parse({
          artifact,
          message: `Proposition OpenSCAD « ${artifact.title} » générée. Le viewport la compilera localement avec OpenSCAD WASM.`,
          providerUsed: provider,
          modelUsed: chat.model || provider,
        });
      } catch (error) {
        const aiError = error instanceof AiHttpError
          ? error
          : new AiHttpError(502, 'CADAM_PROVIDER_ERROR', 'Le fournisseur CADAM a renvoyé une erreur inattendue.');
        lastError = aiError;
        failures.push(`${provider}: ${aiError.code}`);
        if (aiError.code === 'CADAM_RESPONSE_INVALID' && attempt === 0 && previousContent) {
          repair = {
            previous: previousContent,
            error: typeof aiError.details === 'object' && aiError.details !== null && 'issues' in aiError.details
              ? JSON.stringify(aiError.details.issues)
              : aiError.message,
          };
          continue;
        }
        if (canFallback(aiError) && provider !== providers.at(-1)) break;
        throw aiError;
      }
    }
  }
  throw lastError ?? new AiHttpError(503, 'CADAM_PROVIDER_ERROR', 'Aucun fournisseur CADAM n’a pu générer une proposition.');
}
