import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  Bot,
  CircleAlert,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  DoomChatMessage,
  DoomDomain,
  DoomHealth,
  DoomProvider,
} from '@nexus-cad/unified-kernel';
import { requestDoomAsk, requestDoomHealth } from './doom-api';
import { DoomDomainMark } from './DoomDomainMark';
import './doom-agent.css';

interface DomainDefinition {
  id: DoomDomain;
  label: string;
  eyebrow: string;
  description: string;
  capabilities: string[];
  toolHref?: string;
  toolLabel?: string;
}

const DOMAINS: readonly DomainDefinition[] = [
  {
    id: 'mechanical',
    label: 'Mécanique',
    eyebrow: 'AGENT MÉCANIQUE',
    description: 'Cinématique, statique, dynamique et dimensionnement avec hypothèses explicites.',
    capabilities: ['Bilan des forces', 'Équations du mouvement', 'Vérification des unités'],
    toolHref: '/studio/mechanics-lab',
    toolLabel: 'Ouvrir Mécanique Lab',
  },
  {
    id: 'electronics',
    label: 'Électronique',
    eyebrow: 'AGENT ÉLECTRONIQUE',
    description: 'Analyse de circuits, netlists, capteurs et instrumentation sans solver fictif.',
    capabilities: ['Analyse DC / AC', 'Conditions initiales', 'Diagnostic de netlist'],
    toolHref: '/studio/engineering?domain=electronics',
    toolLabel: 'Ouvrir l’atelier électronique',
  },
  {
    id: 'civil',
    label: 'Génie civil',
    eyebrow: 'AGENT STRUCTURES',
    description: 'Structures, béton, acier et géotechnique avec réserves de validation humaine.',
    capabilities: ['Hypothèses de calcul', 'Normes à vérifier', 'Checklist de dimensionnement'],
  },
  {
    id: 'computing',
    label: 'Informatique',
    eyebrow: 'AGENT LOGICIEL',
    description: 'Algorithmique, architectures, code et traitement de données exploitables.',
    capabilities: ['Conception d’algorithme', 'Code et dépendances', 'Revue de code'],
  },
  {
    id: 'multi',
    label: 'Multi-domaines',
    eyebrow: 'COORDINATEUR IA',
    description: 'Coordination des dépendances entre mécanique, électronique, structures et logiciel.',
    capabilities: ['Plan multi-agents', 'Interfaces et données', 'Validation croisée'],
    toolHref: '/studio/engineering?domain=multi',
    toolLabel: 'Ouvrir l’atelier multi-domaines',
  },
];

const EMPTY_HISTORIES: Record<DoomDomain, DoomChatMessage[]> = {
  mechanical: [],
  electronics: [],
  civil: [],
  computing: [],
  multi: [],
};

const PROVIDER_LABELS: Record<DoomProvider, string> = {
  arena: 'Arena AI',
  huggingface: 'Hugging Face',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
};

function providerLabel(provider: DoomProvider): string {
  return PROVIDER_LABELS[provider];
}

function healthLabel(configured: boolean, reachable: boolean | null): string {
  if (!configured) return 'Non configuré';
  if (reachable === null) return 'Configuration détectée · test requis';
  return reachable ? 'Connecté' : 'Injoignable';
}

export function DoomAgentWorkspace() {
  const [activeDomain, setActiveDomain] = useState<DoomDomain>('mechanical');
  const [provider, setProvider] = useState<DoomProvider>('arena');
  const [histories, setHistories] = useState<Record<DoomDomain, DoomChatMessage[]>>(() => ({
    ...EMPTY_HISTORIES,
    mechanical: [],
    electronics: [],
    civil: [],
    computing: [],
    multi: [],
  }));
  const [question, setQuestion] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<DoomHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [lastResponse, setLastResponse] = useState<{ modelUsed: string; latencyMs: number } | null>(null);

  const domain = DOMAINS.find((item) => item.id === activeDomain) ?? DOMAINS[0]!;
  const messages = histories[activeDomain];
  const selectedHealth = health?.providers.find((item) => item.provider === provider);

  const loadHealth = useCallback(async (probe: boolean) => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      setHealth(await requestDoomHealth(probe));
    } catch (caught) {
      setHealthError(caught instanceof Error ? caught.message : 'Contrôle des fournisseurs impossible.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => { void loadHealth(false); }, [loadHealth]);

  const selectDomain = (next: DoomDomain) => {
    if (isSending) return;
    setActiveDomain(next);
    setError(null);
    setLastResponse(null);
  };

  const send = async () => {
    const trimmed = question.trim();
    if (!trimmed || isSending) return;
    const userMessage: DoomChatMessage = { role: 'user', content: trimmed };
    const nextHistory = [...messages, userMessage];
    setHistories((current) => ({ ...current, [activeDomain]: nextHistory }));
    setQuestion('');
    setError(null);
    setLastResponse(null);
    setIsSending(true);
    try {
      const response = await requestDoomAsk({
        domain: activeDomain,
        question: trimmed,
        history: messages,
        provider,
      });
      const assistantMessage: DoomChatMessage = { role: 'assistant', content: response.answer };
      setHistories((current) => ({ ...current, [activeDomain]: [...nextHistory, assistantMessage] }));
      setLastResponse({ modelUsed: response.modelUsed, latencyMs: response.latencyMs });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'La génération IA a échoué.');
    } finally {
      setIsSending(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };

  const onQuestionKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void send();
    }
  };

  return <section className="doom-agent-workspace" id="doom-agents" aria-labelledby="doom-agents-title">
    <div className="doom-section-heading"><div><p className="doom-eyebrow">DOOM AGENTS / WORKSPACE UNIQUE</p><h2 id="doom-agents-title">Des agents d’ingénierie. Des outils réels.</h2></div><span><Sparkles size={14} /> CHAT SERVEUR · AUCUNE DÉMO</span></div>
    <div className="doom-agent-layout">
      <div className="doom-domain-column">
        <div className="doom-domain-tabs" role="tablist" aria-label="Domaines d’ingénierie">
          {DOMAINS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={item.id === activeDomain} aria-controls="doom-agent-panel" data-domain={item.id} disabled={isSending} onClick={() => selectDomain(item.id)}>
            <DoomDomainMark domain={item.id} size={18} /><span><strong>{item.label}</strong><small>{item.eyebrow}</small></span>
          </button>)}
        </div>
        <div className="doom-agent-provider-card">
          <div className="doom-agent-provider-heading"><ShieldCheck size={16} aria-hidden="true" /><strong>Fournisseur serveur</strong></div>
          <label htmlFor="doom-ai-provider">Modèle / routeur</label>
          <select id="doom-ai-provider" value={provider} disabled={isSending} onChange={(event) => { setProvider(event.target.value as DoomProvider); setError(null); setLastResponse(null); }}>
            <option value="arena">Arena AI</option>
            <option value="huggingface">Hugging Face</option>
            <option value="gemini">Gemini</option>
            <option value="openrouter">OpenRouter</option>
          </select>
          <div className={`doom-provider-status ${selectedHealth?.configured ? 'is-configured' : 'is-missing'}`} data-testid="doom-provider-status">
            <span className="doom-status-dot" />{selectedHealth ? healthLabel(selectedHealth.configured, selectedHealth.reachable) : 'Vérification…'}
          </div>
          {selectedHealth?.model && <small>Modèle configuré : {selectedHealth.model}</small>}
          {selectedHealth?.error && <small className="doom-provider-error">{selectedHealth.error}</small>}
          <button type="button" className="doom-health-button" disabled={healthLoading} onClick={() => void loadHealth(true)}><RefreshCw size={13} className={healthLoading ? 'is-spinning' : undefined} aria-hidden="true" />{healthLoading ? 'Test en cours…' : 'Tester la connexion'}</button>
          {healthError && <p className="doom-provider-error" role="alert">{healthError}</p>}
        </div>
      </div>

      <div className="doom-agent-chat" id="doom-agent-panel" role="tabpanel" aria-label={`Agent ${domain.label}`}>
        <div className="doom-agent-chat-header"><div className="doom-agent-identity"><span><DoomDomainMark domain={domain.id} size={22} /></span><div><p>{domain.eyebrow}</p><h3>{domain.label}</h3></div></div><span className="doom-agent-mode"><Bot size={14} /> Agent serveur</span></div>
        <p className="doom-agent-description">{domain.description}</p>
        <ul className="doom-agent-capabilities">{domain.capabilities.map((capability) => <li key={capability}>{capability}</li>)}</ul>
        {domain.toolHref ? <a href={domain.toolHref} className="doom-agent-tool-link">{domain.toolLabel}<ExternalLink size={13} aria-hidden="true" /></a> : <span className="doom-agent-tool-note">Réponse d’ingénierie et plan d’exécution</span>}

        <div className="doom-chat-messages" aria-live="polite" data-testid="doom-agent-messages">
          {messages.length === 0 ? <div className="doom-chat-empty"><Bot size={22} aria-hidden="true" /><strong>Commencez une conversation réelle.</strong><p>Posez une question au domaine {domain.label}. La réponse proviendra du fournisseur configuré sur le serveur.</p></div> : messages.map((message, index) => <div key={`${message.role}-${index}`} className={`doom-chat-message is-${message.role}`}><span>{message.role === 'user' ? 'Vous' : `Agent ${domain.label}`}</span><p>{message.content}</p></div>)}
          {isSending && <div className="doom-chat-thinking" role="status"><RefreshCw size={14} className="is-spinning" aria-hidden="true" /> Contact du fournisseur {providerLabel(provider)}…</div>}
        </div>
        {lastResponse && <p className="doom-response-meta" data-testid="doom-response-meta">Réponse reçue de {lastResponse.modelUsed} · {lastResponse.latencyMs} ms</p>}
        {error && <div className="doom-chat-error" role="alert"><CircleAlert size={16} aria-hidden="true" /><span>{error}</span></div>}
        <form className="doom-chat-form" onSubmit={submit}>
          <label htmlFor="doom-agent-question">Question pour {domain.label}</label>
          <textarea id="doom-agent-question" value={question} disabled={isSending} onChange={(event) => setQuestion(event.target.value)} onKeyDown={onQuestionKeyDown} placeholder="Décrivez le problème, les données disponibles et le livrable attendu…" rows={4} />
          <div className="doom-chat-form-footer"><span>Ctrl / Cmd + Entrée pour envoyer</span><button type="submit" disabled={!question.trim() || isSending}><Send size={14} aria-hidden="true" />{isSending ? 'Envoi…' : 'Envoyer à l’agent'}</button></div>
        </form>
      </div>
    </div>
  </section>;
}
