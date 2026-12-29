import { z } from 'zod';

/** Valeur JSON récursive : les payloads ne peuvent pas contenir de fonction, de Date ou de undefined. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).every(isJsonValue);
  }
  return false;
}

export const JsonValueSchema = z.custom<JsonValue>(isJsonValue, {
  message: 'La valeur doit être du JSON fini et sérialisable',
});
export const JsonObjectSchema = z.record(z.string(), JsonValueSchema);
export type JsonObject = z.infer<typeof JsonObjectSchema>;
