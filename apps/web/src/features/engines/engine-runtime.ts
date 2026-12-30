import {
  BLENDER_STREAM_URL,
  GODOT_WEB_URL,
  UNREAL_SIGNALING_URL,
  browserSignalingUrl,
  browserWebUrl,
  type EngineId,
} from './catalog';

export const ENGINE_RUNTIME_CHANGE_EVENT = 'nexus:engine-runtime-change';
const STORAGE_PREFIX = 'nexus.engine-runtime.';

export type RuntimeSaveResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

export function runtimeStorageKey(engine: EngineId): string {
  return `${STORAGE_PREFIX}${engine}.v1`;
}

/** Validate before persisting: a configured URL is not a connected runtime. */
export function normalizeEngineRuntimeUrl(engine: EngineId, value: string): string | null {
  const candidate = value.trim();
  if (!candidate) return null;
  return engine === 'unreal' ? browserSignalingUrl(candidate) : browserWebUrl(candidate);
}

export function configuredEngineRuntimeUrl(engine: EngineId): string | null {
  const value = engine === 'blender'
    ? BLENDER_STREAM_URL
    : engine === 'godot'
      ? GODOT_WEB_URL
      : UNREAL_SIGNALING_URL;
  return normalizeEngineRuntimeUrl(engine, value);
}

export function storedEngineRuntimeUrl(engine: EngineId): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(runtimeStorageKey(engine)) ?? '';
  } catch {
    return '';
  }
}

export function effectiveEngineRuntimeUrl(engine: EngineId): string | null {
  // A saved browser choice must be able to override the build-time default.
  return normalizeEngineRuntimeUrl(engine, storedEngineRuntimeUrl(engine))
    ?? configuredEngineRuntimeUrl(engine);
}

export function saveEngineRuntime(engine: EngineId, value: string): RuntimeSaveResult {
  const url = normalizeEngineRuntimeUrl(engine, value);
  if (!url) {
    return {
      ok: false,
      error: engine === 'unreal'
        ? 'URL de signalisation invalide. Utilisez une URL wss:// publique.'
        : 'URL invalide. Utilisez une URL HTTP(S) publique ou un chemin relatif servi par le site.',
    };
  }
  if (typeof window === 'undefined') return { ok: false, error: 'Stockage local indisponible.' };
  try {
    window.localStorage.setItem(runtimeStorageKey(engine), url);
  } catch {
    return { ok: false, error: 'Le stockage local a refusé la configuration.' };
  }
  window.dispatchEvent(new CustomEvent(ENGINE_RUNTIME_CHANGE_EVENT, {
    detail: { engine, url },
  }));
  return { ok: true, url };
}
