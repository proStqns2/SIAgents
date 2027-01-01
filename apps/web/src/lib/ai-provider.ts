import { useCallback, useEffect, useState } from 'react';
import type { ZodType } from 'zod';
import { AiProviderSchema, AtelierProviderSchema, type AiProvider, type AtelierProvider } from '@nexus-cad/unified-kernel';

const STORAGE_KEY = 'nexus.ai-provider';
const CHANGE_EVENT = 'nexus:ai-provider-change';

function readProvider<T>(schema: ZodType<T>, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const parsed = schema.safeParse(window.localStorage.getItem(STORAGE_KEY));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

function useProvider<T extends string>(schema: ZodType<T>, fallback: T) {
  const [provider, setProviderState] = useState<T>(() => readProvider(schema, fallback));

  useEffect(() => {
    const synchronize = (): void => setProviderState(readProvider(schema, fallback));
    window.addEventListener(CHANGE_EVENT, synchronize);
    window.addEventListener('storage', synchronize);
    return () => {
      window.removeEventListener(CHANGE_EVENT, synchronize);
      window.removeEventListener('storage', synchronize);
    };
  }, [schema, fallback]);

  const setProvider = useCallback((next: T) => {
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* La préférence reste en mémoire. */ }
    setProviderState(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return { provider, setProvider };
}

export function getPreferredAiProvider(): AiProvider {
  // Arena est le routeur configuré par défaut sur le projet Vercel. La clé
  // historique Arena_API reste lue uniquement par l’adaptateur serveur.
  return readProvider(AiProviderSchema, 'arena');
}

export function usePreferredAiProvider() {
  return useProvider<AiProvider>(AiProviderSchema, 'arena');
}

/** Préférence de l’Atelier seulement ; les autres ateliers conservent AiProvider. */
export function getPreferredAtelierProvider(): AtelierProvider {
  return readProvider(AtelierProviderSchema, 'arena');
}

export function usePreferredAtelierProvider() {
  return useProvider<AtelierProvider>(AtelierProviderSchema, 'arena');
}
