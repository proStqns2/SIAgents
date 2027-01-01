import { z } from 'zod';
import {
  applyMechanicsPatch,
  MechanicsAskRequestSchema,
  MechanicsAskResponseSchema,
  MechanicsPatchSchema,
  type MechanicsAskRequest,
  type MechanicsAskResponse,
  type MechanicsPatch,
} from '@nexus-cad/unified-kernel';
import { getArenaConfig, type ArenaRuntimeOptions } from '../ai/config.js';
import { requestArenaChat, resolveArenaModel } from '../ai/arena-client.js';
import { AiHttpError, zodIssues } from '../ai/errors.js';
import { buildMechanicsMessages } from './prompt.js';

const AI_RESPONSE_SCHEMA = z.object({
  answer: z.string().trim().min(1).max(50_000),
  suggestedPatch: MechanicsPatchSchema.optional(),
}).strict();

export type MechanicsAskOptions = ArenaRuntimeOptions;

function parseRequest(input: unknown): MechanicsAskRequest {
  const parsed = MechanicsAskRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(422, 'MECHANICS_REQUEST_INVALID', 'La requête mécanique est invalide.', {
      issues: zodIssues(parsed.error),
    });
  }
  return parsed.data;
}

function parsePatch(request: MechanicsAskRequest, value: unknown): MechanicsPatch | undefined {
  if (value === undefined) return undefined;
  const parsed = MechanicsPatchSchema.safeParse(value);
  if (!parsed.success) {
    throw new AiHttpError(422, 'MECHANICS_PATCH_INVALID', 'Le patch proposé par l’IA est invalide.', {
      issues: zodIssues(parsed.error),
    });
  }
  try {
    // La validation complète de la scène est effectuée ici, avant toute réponse.
    applyMechanicsPatch(request.sceneIR, parsed.data);
  } catch (error) {
    throw new AiHttpError(422, 'MECHANICS_PATCH_INVALID', 'Le patch proposé ne peut pas être appliqué à cette scène.', {
      issues: [{ path: 'suggestedPatch', message: error instanceof Error ? error.message : 'patch invalide' }],
    });
  }
  return parsed.data;
}

/** Parse et valide la sortie du fournisseur sans jamais faire confiance au LLM. */
export function parseMechanicsAiContent(request: MechanicsAskRequest, content: string): {
  answer: string;
  suggestedPatch?: MechanicsPatch;
} {
  const withoutFence = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let value: unknown;
  try {
    value = JSON.parse(withoutFence) as unknown;
  } catch {
    throw new AiHttpError(422, 'MECHANICS_AI_RESPONSE_INVALID', 'La réponse IA n’est pas un objet JSON valide.');
  }
  const parsed = AI_RESPONSE_SCHEMA.safeParse(value);
  if (!parsed.success) {
    throw new AiHttpError(422, 'MECHANICS_AI_RESPONSE_INVALID', 'La réponse IA ne respecte pas le contrat answer/suggestedPatch.', {
      issues: zodIssues(parsed.error),
    });
  }
  return {
    answer: parsed.data.answer,
    ...(parsed.data.suggestedPatch !== undefined ? { suggestedPatch: parsePatch(request, parsed.data.suggestedPatch) } : {}),
  };
}

export async function askMechanics(
  input: unknown,
  options: MechanicsAskOptions = {},
): Promise<MechanicsAskResponse> {
  const request = parseRequest(input);
  const env = options.env ?? process.env;
  const config = getArenaConfig(env);
  const started = (options.now ?? Date.now)();
  const model = await resolveArenaModel(config, { ...options, env });
  const chat = await requestArenaChat(config, buildMechanicsMessages(request), model, {
    ...options,
    env,
    timeoutMs: 25_000,
  });
  const parsed = parseMechanicsAiContent(request, chat.content);
  const response = MechanicsAskResponseSchema.safeParse({
    ...parsed,
    modelUsed: chat.model || model,
    latencyMs: Math.max(0, (options.now ?? Date.now)() - started),
    summaryMetrics: request.summaryMetrics,
  });
  if (!response.success) {
    throw new AiHttpError(422, 'MECHANICS_RESPONSE_INVALID', 'La réponse mécanique validée est invalide.', {
      issues: zodIssues(response.error),
    });
  }
  return response.data;
}
