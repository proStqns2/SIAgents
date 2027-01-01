import {
  MakeGenerationResultSchema,
  MakeHealthSchema,
  MakeResultObjectSchema,
  MakeResultSchema,
  MakeRequestSchema,
  MakeWebhookPayloadSchema,
  type MakeDomain,
  type MakeGenerationResult,
  type MakeHealth,
  type MakeRequest,
} from '@nexus-cad/unified-kernel';
import { AiHttpError, zodIssues, type AiIssue } from './errors.js';

export const MAKE_TIMEOUT_MS = 35_000;

export interface MakeRuntimeOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Surcharge réservée aux tests ; la valeur livrée reste 35 000 ms. */
  timeoutMs?: number;
}

export interface MakeErrorBody {
  ok: false;
  error: string;
  code?: string;
  details?: unknown;
}

const DEFAULT_ENGINE: Record<MakeDomain, string> = {
  cad3d: 'openjscad',
  mechanical: 'openflowkit',
  electronics: 'openflowkit',
  sysml: 'mermaid',
  workflow: 'react-flow',
  multi: 'make',
};

function joinIssuePath(parts: unknown[]): string {
  return parts.map(String).join('.') || 'root';
}

/** Conserve les chemins précis, y compris les clés refusées par un objet strict. */
function detailedIssues(
  error: Parameters<typeof zodIssues>[0],
  prefix: unknown[] = [],
): AiIssue[] {
  return error.issues.flatMap((issue) => {
    const pathParts = [...prefix, ...issue.path];
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        path: joinIssuePath([...pathParts, key]),
        message: issue.message,
      }));
    }
    return [{ path: joinIssuePath(pathParts), message: issue.message }];
  });
}

function validationError(
  status: number,
  code: string,
  message: string,
  error: Parameters<typeof zodIssues>[0],
  prefix: unknown[] = [],
): AiHttpError {
  const issues = detailedIssues(error, prefix);
  const fields = issues.map((issue) => `${issue.path}: ${issue.message}`).join(' · ');
  return new AiHttpError(
    status,
    code,
    fields ? `${message} Champs fautifs : ${fields}` : message,
    { issues },
  );
}

function missingConfiguration(): AiHttpError {
  return new AiHttpError(503, 'MAKE_NOT_CONFIGURED', 'MAKE_WEBHOOK_URL non configurée côté serveur.');
}

function webhookUrl(env: NodeJS.ProcessEnv): string {
  const value = env.MAKE_WEBHOOK_URL?.trim() ?? '';
  if (!value) throw missingConfiguration();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AiHttpError(500, 'MAKE_CONFIG_INVALID', 'L’URL du webhook Make est invalide côté serveur.');
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) {
    throw new AiHttpError(500, 'MAKE_CONFIG_INVALID', 'L’URL du webhook Make doit être HTTP(S) et sans identifiants.');
  }
  return value;
}

/** Santé de configuration uniquement : aucun appel Gemini ou webhook lourd. */
export function getMakeHealth(env: NodeJS.ProcessEnv = process.env): MakeHealth {
  return MakeHealthSchema.parse({
    configured: Boolean(env.MAKE_WEBHOOK_URL),
    provider: 'make',
  });
}

function parseRequest(input: unknown): MakeRequest {
  const parsed = MakeRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AiHttpError(422, 'MAKE_REQUEST_INVALID', 'La requête Make est invalide.', {
      issues: zodIssues(parsed.error),
    });
  }
  return parsed.data;
}

function logText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value !== 'object' || value === null) return '';
  const entry = value as { step?: unknown; stage?: unknown; message?: unknown; log?: unknown; text?: unknown; level?: unknown };
  const message = typeof entry.message === 'string'
    ? entry.message
    : typeof entry.log === 'string' ? entry.log : typeof entry.text === 'string' ? entry.text : '';
  const stage = typeof entry.step === 'string'
    ? entry.step
    : typeof entry.stage === 'string' ? entry.stage : '';
  const level = typeof entry.level === 'string' ? entry.level : '';
  return [stage, level, message].filter(Boolean).join(' · ');
}

function warningText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value !== 'object' || value === null) return '';
  const warning = value as { message?: unknown; text?: unknown; code?: unknown };
  const message = typeof warning.message === 'string'
    ? warning.message
    : typeof warning.text === 'string' ? warning.text : '';
  return [warning.code, message].filter((part): part is string => typeof part === 'string' && part.length > 0).join(' · ');
}

function normalizeResult(value: unknown): unknown {
  // Certains scénarios renvoient le JSON métier sérialisé dans `result`.
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === 'object' && parsed !== null) return parsed;
    } catch {
      // Une chaîne de code ou de diagramme est un résultat valide.
    }
  }
  return value;
}

function assertUpstreamOk(response: Response): void {
  if (response.ok) return;
  if (response.status === 400 || response.status === 422) {
    throw new AiHttpError(response.status, 'MAKE_BAD_REQUEST', `Make a refusé la requête (HTTP ${response.status}). Vérifiez les paramètres envoyés.`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new AiHttpError(response.status, 'MAKE_UNAUTHORIZED', 'La clé Make est invalide ou non autorisée.');
  }
  if (response.status === 429) {
    throw new AiHttpError(429, 'MAKE_RATE_LIMIT', 'Le quota ou le rate limit Make est atteint.');
  }
  if (response.status === 408 || response.status === 504) {
    throw new AiHttpError(504, 'MAKE_TIMEOUT', 'Le service Make a expiré avant la fin du traitement.');
  }
  throw new AiHttpError(502, 'MAKE_UPSTREAM_ERROR', `Make a répondu avec le statut HTTP ${response.status}.`);
}

async function postMake(
  url: string,
  request: MakeRequest,
  env: NodeJS.ProcessEnv,
  options: MakeRuntimeOptions,
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutMs = Math.max(1, options.timeoutMs ?? MAKE_TIMEOUT_MS);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AiHttpError(504, 'MAKE_TIMEOUT', `Le service Make a dépassé le timeout de ${Math.round(timeoutMs / 1000)} secondes.`));
    }, timeoutMs);
  });
  const apiKey = env.MAKE_WEBHOOK_API_KEY?.trim() ?? '';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(apiKey ? { 'x-make-apikey': apiKey } : {}),
  };
  try {
    const response = await Promise.race([
      (options.fetchImpl ?? fetch)(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      }),
      timeout,
    ]);
    assertUpstreamOk(response);
    let payload: unknown;
    try {
      payload = await Promise.race([response.json() as Promise<unknown>, timeout]);
    } catch (error) {
      if (error instanceof AiHttpError) throw error;
      if (controller.signal.aborted) {
        throw new AiHttpError(504, 'MAKE_TIMEOUT', `Le service Make a dépassé le timeout de ${Math.round(timeoutMs / 1000)} secondes.`);
      }
      throw new AiHttpError(502, 'MAKE_INVALID_RESPONSE', 'La réponse Make n’est pas du JSON valide.');
    }
    return payload;
  } catch (error) {
    if (error instanceof AiHttpError) throw error;
    if (controller.signal.aborted) {
      throw new AiHttpError(504, 'MAKE_TIMEOUT', `Le service Make a dépassé le timeout de ${Math.round(timeoutMs / 1000)} secondes.`);
    }
    throw new AiHttpError(502, 'MAKE_NETWORK_ERROR', 'Impossible de joindre Make : erreur réseau.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Appelle le scénario Make sans jamais exposer son URL ou sa clé au client. */
export async function generateMake(
  input: unknown,
  options: MakeRuntimeOptions = {},
): Promise<MakeGenerationResult> {
  const env = options.env ?? process.env;
  const url = webhookUrl(env);
  const request = parseRequest(input);
  const now = options.now ?? Date.now;
  const started = now();
  const payload = await postMake(url, request, env, options);
  const parsed = MakeWebhookPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw validationError(
      502,
      'MAKE_RESPONSE_INVALID',
      'La réponse Make ne respecte pas le contrat JSON attendu.',
      parsed.error,
    );
  }
  const body = parsed.data;
  const rawResult = body.result !== undefined
    ? body.result
    : body.output !== undefined ? body.output : body.data;
  const normalizedResult = normalizeResult(rawResult);
  const parsedResult = MakeResultSchema.safeParse(normalizedResult);
  if (!parsedResult.success) {
    // Une union Zod masque les champs fautifs d’un objet. On revalide alors
    // l’objet directement pour renvoyer des chemins comme result.summaryFr.
    const objectResult = typeof normalizedResult === 'object' && normalizedResult !== null && !Array.isArray(normalizedResult)
      ? MakeResultObjectSchema.safeParse(normalizedResult)
      : null;
    const error = objectResult && !objectResult.success ? objectResult.error : parsedResult.error;
    throw validationError(
      502,
      'MAKE_RESULT_INVALID',
      'Le résultat métier Make ne respecte pas le contrat attendu.',
      error,
      ['result'],
    );
  }
  const result = parsedResult.data;
  const resultEngine = typeof result === 'object' && result !== null && !Array.isArray(result)
    ? result.engine
    : undefined;
  const agentLogs = (body.agentLogs ?? []).map(logText).filter(Boolean);
  const warnings = (body.warnings ?? []).map(warningText).filter(Boolean);
  const generation = MakeGenerationResultSchema.safeParse({
    ok: true,
    jobId: request.jobId,
    provider: 'make',
    domain: request.domain,
    engine: body.engine ?? resultEngine ?? DEFAULT_ENGINE[request.domain],
    result,
    agentLogs,
    warnings,
    durationMs: Math.max(0, now() - started),
    ...(body.status === undefined ? {} : { status: body.status }),
    ...(body.completedAt === undefined ? {} : { completedAt: body.completedAt }),
  });
  if (!generation.success) {
    // Ne jamais laisser une ZodError brute devenir une réponse 500 générique :
    // les erreurs de normalisation doivent elles aussi être diagnosticables.
    throw validationError(
      502,
      'MAKE_RESPONSE_INVALID',
      'La réponse Make normalisée ne respecte pas le contrat JSON attendu.',
      generation.error,
    );
  }
  return generation.data;
}

export function toMakeErrorResponse(error: unknown): { status: number; body: MakeErrorBody } {
  if (error instanceof AiHttpError) {
    if (error.code === 'MAKE_NOT_CONFIGURED') {
      return { status: error.status, body: { ok: false, error: error.message } };
    }
    return {
      status: error.status,
      body: {
        ok: false,
        error: error.message,
        code: error.code,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    };
  }
  return {
    status: 500,
    body: {
      ok: false,
      error: 'Erreur interne du provider Make.',
      code: 'MAKE_INTERNAL_ERROR',
    },
  };
}
