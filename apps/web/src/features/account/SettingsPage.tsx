import { useCallback, useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { AiProviderSchema, ArenaHealthSchema, HuggingFaceHealthSchema, MakeHealthSchema, type MakeHealth } from '@nexus-cad/unified-kernel';
import { ArrowRight, CheckCircle2, Cloud, LogOut, Moon, Settings2, Sun, UserRound } from 'lucide-react';
import { PlatformShell } from '../../components/PlatformShell';
import { SyncStatusBadge, useSyncStatus } from '../../components/SyncStatus';
import { getSupabaseWorkspaceId, useAuth } from '../../lib/auth';
import { isLightTheme, themeToggleLabel, toggleTheme } from '../../lib/theme';
import { usePreferredAiProvider } from '../../lib/ai-provider';
import { useUiStore } from '../../store/ui-store';
import './account.css';

export function SettingsPage() {
  const { user, configured, signOut } = useAuth();
  const theme = useUiStore((state) => state.theme);
  const { provider, setProvider } = usePreferredAiProvider();
  const sync = useSyncStatus();
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiPending, setAiPending] = useState(false);
  const [hfStatus, setHfStatus] = useState<string | null>(null);
  const [hfPending, setHfPending] = useState(false);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [workspacePending, setWorkspacePending] = useState(false);
  const [makeHealth, setMakeHealth] = useState<MakeHealth | null>(null);
  const [makeStatus, setMakeStatus] = useState<string | null>(null);
  const [makePending, setMakePending] = useState(false);

  const checkMake = useCallback(async () => {
    setMakePending(true);
    setMakeStatus(null);
    try {
      const response = await fetch('/api/ai/make/health', { headers: { Accept: 'application/json' } });
      const payload: unknown = await response.json().catch(() => null);
      const parsed = MakeHealthSchema.safeParse(payload);
      if (!response.ok || !parsed.success) throw new Error(`État Make indisponible (HTTP ${response.status}).`);
      setMakeHealth(parsed.data);
      setMakeStatus(parsed.data.configured ? 'Configuration serveur détectée.' : 'Configuration serveur absente.');
    } catch (error) {
      setMakeHealth(null);
      setMakeStatus(error instanceof Error ? error.message : 'État Make indisponible.');
    } finally {
      setMakePending(false);
    }
  }, []);

  useEffect(() => { void checkMake(); }, [checkMake]);

  useEffect(() => {
    let active = true;
    if (!user) {
      setWorkspaceId(null);
      setWorkspacePending(false);
      return () => { active = false; };
    }
    setWorkspacePending(true);
    void getSupabaseWorkspaceId(user.id)
      .then((id) => { if (active) setWorkspaceId(id); })
      .catch(() => { if (active) setWorkspaceId(null); })
      .finally(() => { if (active) setWorkspacePending(false); });
    return () => { active = false; };
  }, [user]);

  const checkAi = async () => {
    setAiPending(true);
    setAiStatus(null);
    try {
      const response = await fetch('/api/ai/health', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload: unknown = await response.json();
      const parsed = ArenaHealthSchema.safeParse(payload);
      if (!parsed.success) throw new Error('Réponse Arena Health invalide.');
      setAiStatus(parsed.data.reachable
        ? `Arena AI accessible${parsed.data.model ? ` · ${parsed.data.model}` : ''}.`
        : `Arena AI non configuré ou inaccessible : ${parsed.data.error ?? 'état inconnu'}.`);
    } catch (error) {
      setAiStatus(error instanceof Error ? error.message : 'Test Arena AI impossible.');
    } finally {
      setAiPending(false);
    }
  };

  const checkHuggingFace = async () => {
    setHfPending(true);
    setHfStatus(null);
    try {
      const response = await fetch('/api/ai/huggingface/health', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload: unknown = await response.json();
      const parsed = HuggingFaceHealthSchema.safeParse(payload);
      if (!parsed.success) throw new Error('Réponse Hugging Face Health invalide.');
      const health = parsed.data;
      setHfStatus(health.reachable
        ? `Hugging Face accessible${health.model ? ` · ${health.model}` : ''}${health.latencyMs !== null ? ` · ${health.latencyMs} ms` : ''}.`
        : `Hugging Face non configuré ou inaccessible : ${health.error ?? 'état inconnu'}.`);
    } catch (error) {
      setHfStatus(error instanceof Error ? error.message : 'Test Hugging Face impossible.');
    } finally {
      setHfPending(false);
    }
  };

  return <PlatformShell active="settings" className="account-shell"><main className="account-page settings-page">
    <section className="settings-heading"><div><p className="eyebrow"><Settings2 size={13} /> WORKSPACE / PARAMÈTRES</p><h1>Paramètres</h1><p>Compte, synchronisation et connexion aux services de l’atelier.</p></div><Link to="/" className="account-secondary">Retour au Hub <ArrowRight size={14} /></Link></section>
    <div className="settings-grid">
      <section className="settings-card" aria-labelledby="account-settings-title"><div className="settings-card-heading"><span><UserRound size={18} /></span><div><p className="eyebrow">COMPTE SUPABASE</p><h2 id="account-settings-title">Votre identité</h2></div></div>
        {user ? <><div className="settings-account-row"><span className="account-avatar" aria-hidden="true">{user.email?.slice(0, 1).toUpperCase() ?? 'U'}</span><div><strong>{user.email}</strong><span>Session Supabase active</span></div><CheckCircle2 size={17} /></div><Link to="/auth" className="account-secondary">Gérer la session</Link><button type="button" className="account-danger" onClick={() => void signOut()}><LogOut size={14} /> Se déconnecter</button></> : <><p className="settings-muted">{configured ? 'Connectez-vous pour activer votre espace Supabase personnel.' : 'La configuration Supabase est à renseigner dans Vercel.'}</p><Link to="/auth" className="account-primary">Sign in / Sign up <ArrowRight size={14} /></Link></>}
      </section>
      <section className="settings-card" aria-labelledby="sync-settings-title"><div className="settings-card-heading"><span><Cloud size={18} /></span><div><p className="eyebrow">PERSISTANCE</p><h2 id="sync-settings-title">Synchronisation</h2></div></div><SyncStatusBadge /><p className="settings-muted">Les modifications sont conservées localement dans IndexedDB. La synchronisation Supabase distante est désactivée dans cette version ; une migration compatible du schéma sera nécessaire pour l’activer.</p><div className="settings-detail"><span>File locale</span><strong>{sync.pendingCount}</strong><span>Stockage</span><strong>{sync.storage === 'indexeddb' ? 'IndexedDB' : 'Mémoire'}</strong></div><p className="settings-muted">Workspace : <code>{workspaceId || (user ? (workspacePending ? 'recherche du workspace Supabase…' : 'espace personnel non trouvé') : 'connexion requise')}</code></p></section>
      <section className="settings-card" aria-labelledby="appearance-settings-title"><div className="settings-card-heading"><span>{isLightTheme(theme) ? <Sun size={18} /> : <Moon size={18} />}</span><div><p className="eyebrow">APPARENCE</p><h2 id="appearance-settings-title">Thème de l’atelier</h2></div></div><p className="settings-muted">Obsidian, Blueprint, Studio sombre ou Cathédrale claire : le même workspace, quatre ambiances.</p><button type="button" className="account-secondary" onClick={toggleTheme}>{isLightTheme(theme) ? <Moon size={14} /> : <Sun size={14} />}{themeToggleLabel(theme)}</button></section>
      <section className="settings-card" aria-labelledby="ai-settings-title">
        <div className="settings-card-heading"><span><CheckCircle2 size={18} /></span><div><p className="eyebrow">GÉNÉRATION IA / SERVEUR</p><h2 id="ai-settings-title">Providers IA serveur</h2></div></div>
        <p className="settings-muted">Arena AI est proposé par défaut pour le chat Texte → 3D ; Hugging Face reste disponible. Le modèle génère un blueprint géométrique JSCAD à valider, pas un maillage direct. Les clés ARENA_API_KEY (ou Arena_API), HF_TOKEN et HF_MODEL restent côté serveur et ne sont jamais exposées au navigateur.</p>
        <label className="settings-provider-label" htmlFor="default-ai-provider">Fournisseur du chat 3D</label>
        <select id="default-ai-provider" className="settings-provider-select" value={provider} onChange={(event) => {
          const parsed = AiProviderSchema.safeParse(event.target.value);
          if (parsed.success) setProvider(parsed.data);
        }}>
          <option value="huggingface">Hugging Face · Texte → 3D</option>
          <option value="arena">Arena AI</option>
        </select>
        <div className="settings-ai-actions">
          <button type="button" className="account-secondary" onClick={() => void checkAi()} disabled={aiPending}>{aiPending ? 'Test Arena en cours…' : 'Tester Arena'}</button>
          <button type="button" className="account-secondary" onClick={() => void checkHuggingFace()} disabled={hfPending}>{hfPending ? 'Test Hugging Face en cours…' : 'Tester Hugging Face'}</button>
        </div>
        {aiStatus && <p className="settings-ai-status" role="status">{aiStatus}</p>}
        {hfStatus && <p className="settings-ai-status" role="status">{hfStatus}</p>}
      </section>
      <section className="settings-card make-settings-card" aria-labelledby="make-settings-title">
        <div className="settings-card-heading"><span><Cloud size={18} /></span><div><p className="eyebrow">ORCHESTRATION / MAKE.COM</p><h2 id="make-settings-title">Make.com — Multi-Agents Gemini</h2></div></div>
        <p className="settings-muted">Le scénario SI Agents Engineering Orchestrator est appelé par le serveur. L’état ci-dessous reflète la configuration réelle du service, sans exposer son adresse.</p>
        <div className="settings-detail"><span>État serveur</span><strong className={makeHealth?.configured ? 'settings-make-configured' : undefined}>{makePending ? 'Vérification…' : makeHealth ? makeHealth.configured ? 'Configuré' : 'Non configuré' : 'Indisponible'}</strong><span>Provider</span><strong>make</strong></div>
        {makeStatus && <p className="settings-ai-status" role="status">{makeStatus}</p>}
        <button type="button" className="account-secondary" onClick={() => void checkMake()} disabled={makePending}>{makePending ? 'Vérification en cours…' : 'Actualiser l’état'}</button>
        <p className="settings-muted">Aucune adresse de webhook ni clé n’est affichée dans cette page.</p>
      </section>
    </div>
  </main></PlatformShell>;
}
