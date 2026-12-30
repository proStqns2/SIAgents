import {
  EngineeringGenerationResultSchema,
  EngineeringRequestSchema,
  type EngineeringGenerationResult,
  type EngineeringRequest,
} from '@nexus-cad/unified-kernel';
import { getArenaConfig, type ArenaRuntimeOptions } from './config.js';
import { requestArenaChat, resolveArenaModel } from './arena-client.js';
import { getHuggingFaceConfig, requestHuggingFaceChat } from './huggingface.js';
import { formatBlueprintError, parseEngineeringBlueprintContent } from './blueprint-parser.js';
import { AiHttpError, zodIssues } from './errors.js';
import { buildEngineeringMessages } from './prompt.js';

const TOTAL_TIMEOUT_MS = 25_000;
const MAX_REPAIR_ATTEMPTS = 3;
const MAX_ATTEMPTS = MAX_REPAIR_ATTEMPTS + 1;

export type GenerateEngineeringOptions = ArenaRuntimeOptions;

type EngineeringProvider = 'arena' | 'huggingface';

function getProvider(env: NodeJS.ProcessEnv, requested?: EngineeringRequest['provider']): EngineeringProvider {
  const value = requested ?? (env.NEXUS_AI_DEFAULT_PROVIDER?.trim().toLowerCase() || 'arena');
  if (value === 'arena' || value === 'huggingface') return value;
  throw new AiHttpError(500, 'AI_PROVIDER_INVALID', 'NEXUS_AI_DEFAULT_PROVIDER doit valoir arena ou huggingface.');
}

function timeoutError(provider: EngineeringProvider): AiHttpError {
  return provider === 'huggingface'
    ? new AiHttpError(504, 'HF_TIMEOUT', 'Le délai global de génération Hugging Face de 25 secondes est dépassé.')
    : new AiHttpError(504, 'ARENA_TIMEOUT', 'Le délai global de génération de 25 secondes est dépassé.');
}

function parseRequest(input: unknown): EngineeringRequest {
  const parsed = EngineeringRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(422, 'ENGINEERING_REQUEST_INVALID', 'La requête de génération est invalide.', {
      issues: zodIssues(parsed.error),
    });
  }
  return parsed.data;
}

export async function generateEngineering(
  input: unknown,
  options: GenerateEngineeringOptions = {},
): Promise<EngineeringGenerationResult> {
  const request = parseRequest(input);
  const env = options.env ?? process.env;
  const provider = getProvider(env, request.provider);
  const arenaConfig = provider === 'arena' ? getArenaConfig(env) : null;
  const huggingFaceConfig = provider === 'huggingface' ? getHuggingFaceConfig(env) : null;
  const now = options.now ?? Date.now;
  const started = now();
  const deadline = started + TOTAL_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const remainingAtStart = Math.max(1, deadline - now());
  const model = provider === 'huggingface'
    ? huggingFaceConfig!.model
    : await resolveArenaModel(arenaConfig!, {
      ...options,
      env,
      fetchImpl,
      timeoutMs: Math.min(25_000, remainingAtStart),
    });

  let repair: { previousJson: string; error: string } | undefined;
  let lastParseError: AiHttpError | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const remaining = deadline - now();
    if (remaining <= 0) throw timeoutError(provider);
    const messages = buildEngineeringMessages(request, repair);
    const chat = provider === 'huggingface'
      ? await requestHuggingFaceChat(huggingFaceConfig!, messages, {
        ...options,
        env,
        fetchImpl,
        timeoutMs: Math.min(25_000, remaining),
      })
      : await requestArenaChat(arenaConfig!, messages, model, {
        ...options,
        env,
        fetchImpl,
        timeoutMs: Math.min(25_000, remaining),
      });
    const parsedBlueprint = parseEngineeringBlueprintContent(chat.content);
    let parseError: AiHttpError | undefined;
    if (parsedBlueprint.success) {
      if (request.domain !== 'multi' && parsedBlueprint.data.domain !== request.domain) {
        parseError = new AiHttpError(422, 'ENGINEERING_DOMAIN_MISMATCH', 'Le blueprint ne correspond pas au domaine demandé.', {
          issues: [{ path: 'domain', message: `Domaine reçu ${parsedBlueprint.data.domain}, attendu ${request.domain}.` }],
        });
      } else {
        const result = EngineeringGenerationResultSchema.safeParse({
          modelUsed: chat.model || model,
          latencyMs: Math.max(0, now() - started),
          blueprint: parsedBlueprint.data,
          attempts: attempt,
        });
        if (!result.success) {
          throw new AiHttpError(422, 'ENGINEERING_RESULT_INVALID', 'Le résultat de génération est invalide.', {
            issues: zodIssues(result.error),
          });
        }
        return result.data;
      }
    } else {
      parseError = parsedBlueprint.error;
    }
    if (!parseError) throw new AiHttpError(500, 'ENGINEERING_GENERATION_FAILED', 'Erreur interne de validation du blueprint.');
    lastParseError = parseError;
    if (attempt < MAX_ATTEMPTS) {
      repair = {
        previousJson: chat.content,
        error: formatBlueprintError(parseError),
      };
    }
  }

  if (lastParseError) {
    const details = typeof lastParseError.details === 'object' && lastParseError.details !== null
      ? { ...lastParseError.details, attempts: MAX_ATTEMPTS }
      : { attempts: MAX_ATTEMPTS };
    throw new AiHttpError(lastParseError.status, lastParseError.code, lastParseError.message, details);
  }
  throw new AiHttpError(422, 'ENGINEERING_GENERATION_FAILED', 'La génération n’a produit aucun blueprint exploitable.');
}
