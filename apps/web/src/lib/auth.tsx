import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const SUPABASE_CONFIGURED = Boolean(supabaseUrl && supabaseAnonKey);

let clientPromise: Promise<SupabaseClient | null> | null = null;

/** Load the SDK only when authentication or a Supabase read is actually needed. */
function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!SUPABASE_CONFIGURED) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })).catch((error: unknown) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

export interface AuthResult {
  error: string | null;
  message: string | null;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (email: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<AuthResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: { message?: string } | null): string {
  return error?.message ?? 'Une erreur Supabase inattendue est survenue.';
}

function notConfiguredResult(): AuthResult {
  return { error: 'Supabase n’est pas configuré. Renseignez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.', message: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(SUPABASE_CONFIGURED);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    if (!SUPABASE_CONFIGURED) {
      setLoading(false);
      return () => { active = false; };
    }
    void getSupabaseClient().then(async (client) => {
      if (!client) {
        if (active) setLoading(false);
        return;
      }
      const { data, error } = await client.auth.getSession();
      if (!active) return;
      if (!error) setSession(data.session);
      setLoading(false);
      const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
        if (!active) return;
        setSession(nextSession);
        setLoading(false);
      });
      if (active) unsubscribe = () => listener.subscription.unsubscribe();
      else listener.subscription.unsubscribe();
    }).catch(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user: session?.user ?? null,
    session,
    loading,
    configured: SUPABASE_CONFIGURED,
    signIn: async (email, password) => {
      const client = await getSupabaseClient();
      if (!client) return notConfiguredResult();
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      return { error: error ? errorMessage(error) : null, message: error ? null : 'Connexion réussie.' };
    },
    signUp: async (email, password) => {
      const client = await getSupabaseClient();
      if (!client) return notConfiguredResult();
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth` },
      });
      if (error) return { error: errorMessage(error), message: null };
      return {
        error: null,
        message: data.session ? 'Compte créé et session ouverte.' : 'Compte créé. Vérifiez votre e-mail pour confirmer votre inscription.',
      };
    },
    signOut: async () => {
      const client = await getSupabaseClient();
      if (!client) return { error: 'Supabase n’est pas configuré.', message: null };
      const { error } = await client.auth.signOut();
      return { error: error ? errorMessage(error) : null, message: error ? null : 'Vous êtes déconnecté.' };
    },
  }), [loading, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth doit être utilisé dans AuthProvider.');
  return value;
}

/** Returns the personal workspace created by the existing Supabase auth trigger. */
export async function getSupabaseWorkspaceId(userId: string): Promise<string | null> {
  const client = await getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return typeof data?.id === 'string' ? data.id : null;
}

