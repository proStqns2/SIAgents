import { EngineeringBlueprintSchema, type EngineeringBlueprint } from '@nexus-cad/unified-kernel';
import { AiHttpError, zodIssues, type AiIssue } from './errors.js';

export type BlueprintParseResult =
  | { success: true; data: EngineeringBlueprint }
  | { success: false; error: AiHttpError };

function jsonLocation(content: string, error: unknown): Pick<AiIssue, 'line' | 'column'> {
  if (!(error instanceof Error)) return {};
  const positionMatch = error.message.match(/position\s+(\d+)/i);
  const lineMatch = error.message.match(/line\s+(\d+)/i);
  const columnMatch = error.message.match(/column\s+(\d+)/i);
  if (lineMatch && columnMatch) {
    return { line: Number(lineMatch[1]), column: Number(columnMatch[1]) };
  }
  if (!positionMatch) return {};
  const position = Number(positionMatch[1]);
  const before = content.slice(0, position);
  const lines = before.split('\n');
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 };
}

export function parseEngineeringBlueprintContent(content: string): BlueprintParseResult {
  let value: unknown;
  try {
    value = JSON.parse(content) as unknown;
  } catch (error) {
    const location = jsonLocation(content, error);
    return {
      success: false,
      error: new AiHttpError(422, 'ENGINEERING_JSON_INVALID', 'Le modèle n’a pas produit de JSON valide.', {
        issues: [{ path: 'json', message: 'JSON invalide', ...location }],
      }),
    };
  }
  const parsed = EngineeringBlueprintSchema.safeParse(value);
  if (!parsed.success) {
    return {
      success: false,
      error: new AiHttpError(422, 'ENGINEERING_SCHEMA_INVALID', 'Le blueprint ne respecte pas le schéma Zod v4.', {
        issues: zodIssues(parsed.error),
      }),
    };
  }
  return { success: true, data: parsed.data };
}

export function formatBlueprintError(error: AiHttpError): string {
  const details = typeof error.details === 'object' && error.details !== null && 'issues' in error.details
    ? error.details.issues
    : undefined;
  const suffix = Array.isArray(details) && details.length > 0
    ? ` ${JSON.stringify(details)}`
    : '';
  return `${error.code}: ${error.message}${suffix}`;
}
