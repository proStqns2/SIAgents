import { useCallback, useEffect, useState } from 'react';
import { AiProviderSchema, type AiProvider } from '@nexus-cad/unified-kernel';

const STORAGE_KEY = 'nexus.ai-provider';
const CHANGE_EVENT = 'nexus:ai-provider-change';

export function getPreferredAiProvider(): AiProvider {
  if (typeof window === 'undefined') return 'arena';
  try {
    const parsed = AiProviderSchema.safeParse(window.localStorage.getItem(STORAGE_KEY));
    // Arena est le routeur configuré par défaut sur le projet Vercel. La clé
    // historique Arena_API reste lue uniquement par l’adaptateur serveur.
    return parsed.success ? parsed.data : 'arena';
  } catch {
    return 'arena';
  }
}

export function usePreferredAiProvider() {
  const [provider, setProviderState] = useState<AiProvider>(getPreferredAiProvider);

  useEffect(() => {
    const synchronize = (): void => setProviderState(getPreferredAiProvider());
    window.addEventListener(CHANGE_EVENT, synchronize);
    window.addEventListener('storage', synchronize);
    return () => {
      window.removeEventListener(CHANGE_EVENT, synchronize);
      window.removeEventListener('storage', synchronize);
    };
  }, []);

  const setProvider = useCallback((next: AiProvider) => {
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* La préférence reste en mémoire. */ }
    setProviderState(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return { provider, setProvider };
}
