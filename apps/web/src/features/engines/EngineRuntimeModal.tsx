import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Play, Settings2 } from '@nexus-cad/icons';
import type { EngineId } from './catalog';
import {
  effectiveEngineRuntimeUrl,
  saveEngineRuntime,
} from './engine-runtime';
import { EngineModal } from './EngineModal';

const content = {
  blender: {
    title: 'Blender · stream externe',
    label: 'URL HTTP(S) du stream Blender',
    placeholder: 'https://blender.example.com',
    help: 'Facultatif. Le worker JSCAD/Three.js local reste disponible sans cette URL. Le stream Docker n’est pas lancé par cette page.',
  },
  godot: {
    title: 'Godot · export HTML5/WASM',
    label: 'URL de l’export Godot 4',
    placeholder: 'https://exports.example.com/godot/index.html',
    help: 'Un vrai export Godot 4 est requis. Enregistrer une URL ne prouve ni le chargement ni l’exécution du WASM.',
  },
  unreal: {
    title: 'Unreal · Pixel Streaming',
    label: 'URL WebSocket de signalisation',
    placeholder: 'wss://signaling.example.com',
    help: 'Un build Unreal licencié et un serveur Pixel Streaming sont requis. La connexion WebRTC reste manuelle dans l’atelier.',
  },
} as const;

export function EngineRuntimeModal({ engine, onClose, onSaved }: {
  engine: EngineId;
  onClose: () => void;
  onSaved?: (url: string) => void;
}) {
  const [value, setValue] = useState(() => effectiveEngineRuntimeUrl(engine) || '');
  const [error, setError] = useState<string | null>(null);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const copy = content[engine];

  const save = () => {
    const result = saveEngineRuntime(engine, value);
    if (!result.ok) {
      setError(result.error);
      setSavedUrl(null);
      return;
    }
    setError(null);
    setSavedUrl(result.url);
    onSaved?.(result.url);
  };

  return <EngineModal
    title={copy.title}
    eyebrow="RUNTIME / CONFIGURATION EXPLICITE"
    description={copy.help}
    onClose={onClose}
  >
    <label className="engine-field engine-runtime-field"><span>{copy.label}</span><input autoFocus type="text" value={value} onChange={(event) => { setValue(event.target.value); setSavedUrl(null); setError(null); }} placeholder={copy.placeholder} /></label>
    {error && <p className="engine-modal-error" role="alert">{error}</p>}
    {savedUrl && <p className="engine-modal-success" role="status"><Settings2 size={14} /> Configuration enregistrée localement : <code>{savedUrl}</code>. Aucun runtime n’est prétendument connecté.</p>}
    <div className="engine-runtime-explainer"><Play size={15} /><p>Dans l’atelier, utilisez le contrôle de chargement ou de connexion pour demander réellement le runtime.</p></div>
    <div className="engine-modal-actions"><button type="button" className="engine-button engine-button-primary" onClick={save}><Settings2 size={14} />Enregistrer la configuration</button><Link to={`/engines/${engine}`} className="engine-button engine-button-secondary" onClick={onClose}>Ouvrir l’atelier <ArrowRight size={14} /></Link></div>
  </EngineModal>;
}
