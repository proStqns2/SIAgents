import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { CommandResult } from '@nexus-cad/unified-kernel';
import { useUiStore } from '../store/ui-store';
import { commandSuggestions } from '../lib/command-registry';
import { executeCommand } from '../lib/command-handler';

type TabName = 'draw' | 'annotate' | 'modify' | 'simulate' | 'ai';
interface Entry {
  id: number;
  kind: 'command' | 'result' | 'system';
  text: string;
  status?: CommandResult['status'];
}

const TABS: Array<{ id: TabName; label: string }> = [
  { id: 'draw', label: 'Dessin' },
  { id: 'annotate', label: 'Annotation' },
  { id: 'modify', label: 'Modification' },
  { id: 'simulate', label: 'Simulation' },
  { id: 'ai', label: 'Assistant IA' },
];

export function CommandConsole() {
  const navigate = useNavigate();
  const setDrawerMode = useUiStore((state) => state.setDrawerMode);
  const [input, setInput] = useState('');
  const [tab, setTab] = useState<TabName>('draw');
  const [entries, setEntries] = useState<Entry[]>([
    { id: 1, kind: 'system', text: 'CLI SI Agents prêt. Tapez ? ou HELP pour afficher toutes les commandes.' },
  ]);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [showHistory, setShowHistory] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const nextId = useRef(2);
  const inputRef = useRef<HTMLInputElement>(null);

  const suggestions = useMemo(() => {
    const all = commandSuggestions(input);
    if (tab === 'draw') return all.filter((command) => command.category === 'draw' || command.category === 'view');
    if (tab === 'annotate') return all.filter((command) => command.category === 'annotate');
    if (tab === 'modify') return all.filter((command) => command.category === 'modify');
    return all;
  }, [input, tab]);

  const append = (entry: Omit<Entry, 'id'>) => {
    setEntries((current) => [...current.slice(-40), { ...entry, id: nextId.current++ }]);
  };

  const submit = () => {
    const value = input.trim();
    if (!value) return;
    append({ kind: 'command', text: value });
    const outcome = executeCommand(value);
    append({ kind: 'result', text: outcome.message, status: outcome.status });
    setHistory((current) => [...current, value]);
    setHistoryIndex(-1);
    setInput('');
    setActiveSuggestion(0);
    inputRef.current?.focus();
  };

  const complete = (value: string) => {
    setInput(value);
    setActiveSuggestion(0);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault();
      setActiveSuggestion((current) => (current + 1) % suggestions.length);
      return;
    }
    if (event.key === 'ArrowUp' && suggestions.length > 0 && input) {
      event.preventDefault();
      setActiveSuggestion((current) => (current - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (event.key === 'Tab' && suggestions.length > 0) {
      event.preventDefault();
      complete(`${suggestions[activeSuggestion]?.name ?? suggestions[0]?.name} `);
      return;
    }
    if (event.key === 'Escape') {
      setInput('');
      setShowHistory(false);
      return;
    }
    if (event.key === 'ArrowUp' && !input && history.length > 0) {
      event.preventDefault();
      const index = historyIndex < 0 ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(index);
      setInput(history[index] ?? '');
      return;
    }
    if (event.key === 'ArrowDown' && historyIndex >= 0) {
      event.preventDefault();
      const index = historyIndex + 1;
      if (index >= history.length) {
        setHistoryIndex(-1);
        setInput('');
      } else {
        setHistoryIndex(index);
        setInput(history[index] ?? '');
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (suggestions.length > 0 && input && activeSuggestion >= 0 && !input.includes(' ')) {
        complete(`${suggestions[activeSuggestion]?.name ?? suggestions[0]?.name} `);
      } else submit();
    }
  };

  return (
    <section className="command-console" aria-label="Console de commandes">
      <div className="console-tabs">
        <div className="workspace-tabs">
          {TABS.map((item) => (
            <button key={item.id} type="button" className={tab === item.id ? 'active' : ''} onClick={() => {
              if (item.id === 'simulate' || item.id === 'ai') {
                void navigate({ to: '/studio/engineering', search: { domain: item.id === 'ai' ? 'cad3d' : 'multi' } });
              } else setTab(item.id);
            }}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="model-tabs">
          <button type="button" onClick={() => setDrawerMode('agents')}>Modèle</button>
          <button type="button" onClick={() => setDrawerMode('layers')}>Disposition</button>
        </div>
      </div>
      <div className="console-body">
        <div className="console-history" aria-live="polite">
          {entries.map((entry) => (
            <div key={entry.id} className={`console-entry ${entry.kind} ${entry.status ?? ''}`}>
              {entry.kind === 'command' && <span className="prompt">›</span>}
              <span className="console-entry-text">{entry.text}</span>
              {entry.status && <span className={`result-status ${entry.status}`}>{entry.status}</span>}
            </div>
          ))}
        </div>
        <div className="console-input-row">
          <span className="console-prompt">›</span>
          <input
            ref={inputRef}
            value={input}
            onChange={(event) => { setInput(event.target.value); setActiveSuggestion(0); }}
            onKeyDown={onKeyDown}
            placeholder="Saisir une commande — ? pour afficher l’aide"
            aria-label="Saisir une commande CAO"
            autoComplete="off"
          />
          <button type="button" className="small-button" onClick={() => setShowHistory((value) => !value)}>Historique</button>
          <button type="button" className="small-button primary-action" onClick={submit}>Exécuter</button>
        </div>
        {input && suggestions.length > 0 && (
          <div className="autocomplete-menu">
            {suggestions.map((command, index) => (
              <button
                key={command.name}
                type="button"
                className={index === activeSuggestion ? 'active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => complete(`${command.name} `)}
              >
                <strong>{command.name}</strong><span>{command.summary}</span>
              </button>
            ))}
          </div>
        )}
        {showHistory && (
          <div className="history-menu">
            {history.length === 0 ? <span>Aucune commande dans l’historique.</span> : [...history].reverse().map((command, index) => (
              <button key={`${command}-${index}`} type="button" onClick={() => complete(command)}>{command}</button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
