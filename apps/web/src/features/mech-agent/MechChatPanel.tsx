import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import type { MechProvider } from '@nexus-cad/unified-kernel';
import type { MechReferenceImage } from './image';
import type { MechPreset } from './presets';

export interface MechChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface MechChatPanelProps {
  cadam?: boolean;
  messages: MechChatMessage[];
  prompt: string;
  onPromptChange: (value: string) => void;
  onSend: () => void;
  generating: boolean;
  provider: MechProvider;
  onProviderChange: (provider: MechProvider) => void;
  image: MechReferenceImage | null;
  imageName: string;
  onImageChange: (image: MechReferenceImage | null, name: string) => void;
  presets: MechPreset[];
  onPreset: (preset: MechPreset) => void;
}

export function MechChatPanel({
  cadam = false,
  messages,
  prompt,
  onPromptChange,
  onSend,
  generating,
  provider,
  onProviderChange,
  image,
  imageName,
  onImageChange,
  presets,
  onPreset,
}: MechChatPanelProps) {
  function submit(event: FormEvent): void {
    event.preventDefault();
    onSend();
  }
  function upload(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    if (!file) return;
    void file.arrayBuffer().then(() => import('./image').then(({ readMechReferenceImage }) => readMechReferenceImage(file))).then((value) => {
      onImageChange(value, file.name);
    }).catch((error: unknown) => {
      onImageChange(null, '');
      onPromptChange(error instanceof Error ? error.message : 'Image illisible.');
    });
    event.target.value = '';
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      onSend();
    }
  }
  return (
    <aside className="mech-column mech-left" aria-label="Conversation et presets">
      <div className="mech-panel-heading"><div><span className="mech-eyebrow">{cadam ? 'ADAM / PARAMETRIC AGENT' : 'MECHAGENT / IA + CAO'}</span><h2>Concevoir</h2></div><span className="mech-local-badge">LOCAL</span></div>
      <div className="mech-chat-log" aria-live="polite">
        {messages.length === 0 ? <div className="mech-chat-welcome"><strong>{cadam ? 'Qu’allons-nous dessiner ?' : 'Décrivez une pièce.'}</strong><p>{cadam ? 'Décrivez un objet, ses dimensions et ses détails. Adam.new produira un script OpenSCAD modifiable.' : 'Le code OpenSCAD sera proposé pour inspection, jamais remplacé silencieusement.'}</p></div> : messages.map((message, index) => <div className={`mech-message mech-message-${message.role}`} key={`${message.role}-${index}`}><span>{message.role === 'user' ? 'Vous' : cadam ? 'Adam / CADAM' : 'MechAgent'}</span><p>{message.content}</p></div>)}
      </div>
      <form className="mech-chat-form" onSubmit={submit}>
        <label className="mech-field"><span>Demande</span><textarea value={prompt} onChange={(event) => onPromptChange(event.target.value)} onKeyDown={keyDown} placeholder="Ex. une équerre M5 avec quatre fixations…" rows={4} disabled={generating} /></label>
        <div className="mech-upload-row"><label className="mech-button mech-button-quiet mech-upload-label">Image de référence<input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} /></label>{image ? <span title={imageName}>✓ {imageName}</span> : <span>PNG, JPEG, WebP</span>}</div>
        <label className="mech-field"><span>Fournisseur IA</span><select value={provider} onChange={(event) => onProviderChange(event.target.value as MechProvider)}>
          <option value="auto">{cadam ? 'Auto · OpenRouter, Gemini, Arena, Anthropic' : 'Auto · Gemini puis Arena'}</option>
          <option value="gemini">Google · Gemini</option>
          <option value="arena">Arena AI</option>
          {cadam ? <><option value="openrouter">OpenRouter</option><option value="anthropic">Anthropic</option></> : <option value="arena-auto">Arena AI · arena-auto</option>}
        </select></label>
        <button type="submit" className="mech-button mech-button-primary" disabled={generating || !prompt.trim()}>{generating ? 'Génération…' : cadam ? 'Générer avec Adam.new' : 'Proposer le modèle'}</button>
      </form>
      <div className="mech-presets"><span className="mech-eyebrow">PRESETS RÉELS</span>{presets.map((preset) => <button type="button" key={preset.id} onClick={() => onPreset(preset)}><strong>{preset.title}</strong><small>{preset.description}</small></button>)}</div>
    </aside>
  );
}
