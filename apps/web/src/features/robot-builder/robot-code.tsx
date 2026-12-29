import { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, Check, ChevronRight, Code2, Download, FileCode2, Plus, Terminal, Trash2 } from 'lucide-react';
import { monaco } from './monaco-setup';
import { parseArduinoBlocks } from './arduino-blocks';
import { downloadText, useRobotStore } from './robot-store';
import {
  createBlock,
  generateArduinoCode,
  uid,
  type BlockType,
  type PhysicsSnapshot,
  type RobotBlock,
  type RobotProject,
} from './robot-types';
import { validateArduinoCode } from './arduino-runtime';

const PIN_OPTIONS = [...Array.from({ length: 14 }, (_, index) => `D${index}`), ...Array.from({ length: 6 }, (_, index) => `A${index}`)];
const BLOCK_LABELS: Record<BlockType, string> = {
  setup: 'setup', loop: 'loop', 'read-ultrasonic': 'Lire HC-SR04', if: 'Si distance', motor: 'Moteur PWM', servo: 'Servo', wait: 'Attendre', serial: 'Serial println',
};

interface BlockActions {
  update: (id: string, patch: Partial<RobotBlock>) => void;
  remove: (id: string) => void;
  add: (type: BlockType, parentId?: string, branch?: 'then' | 'else') => void;
}

function updateRecursive(blocks: RobotBlock[], id: string, patch: Partial<RobotBlock>): RobotBlock[] {
  return blocks.map((block) => block.id === id ? { ...block, ...patch } : {
    ...block,
    children: updateRecursive(block.children, id, patch),
    elseChildren: updateRecursive(block.elseChildren, id, patch),
  });
}
function removeRecursive(blocks: RobotBlock[], id: string): RobotBlock[] {
  return blocks.filter((block) => block.id !== id).map((block) => ({ ...block, children: removeRecursive(block.children, id), elseChildren: removeRecursive(block.elseChildren, id) }));
}
function addRecursive(blocks: RobotBlock[], parentId: string | undefined, block: RobotBlock, branch: 'then' | 'else'): RobotBlock[] {
  if (!parentId) return [...blocks, block];
  return blocks.map((item) => {
    if (item.id === parentId) return { ...item, ...(branch === 'else' ? { elseChildren: [...item.elseChildren, block] } : { children: [...item.children, block] }) };
    return { ...item, children: addRecursive(item.children, parentId, block, branch), elseChildren: addRecursive(item.elseChildren, parentId, block, branch) };
  });
}

function PinSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <select value={value} onChange={(event) => onChange(event.target.value)}>{PIN_OPTIONS.map((pin) => <option key={pin} value={pin}>{pin}</option>)}</select>;
}

function BlockCard({ block, actions, root = false, depth = 0 }: { block: RobotBlock; actions: BlockActions; root?: boolean; depth?: number }) {
  const isContainer = block.type === 'setup' || block.type === 'loop' || block.type === 'if';
  return <div className={`visual-block block-${block.type} ${root ? 'visual-block-root' : ''}`} style={{ marginLeft: depth ? 12 : 0 }}>
    <div className="visual-block-header"><span className="block-type-icon">{block.type === 'if' ? <ChevronRight size={13} /> : <Braces size={13} />}</span><strong>{BLOCK_LABELS[block.type]}</strong>{!root && <button className="icon-button" title="Supprimer le bloc" onClick={() => actions.remove(block.id)}><Trash2 size={12} /></button>}</div>
    <div className="visual-block-body">
      {block.type === 'motor' && <div className="block-fields"><PinSelect value={block.pin} onChange={(pin) => actions.update(block.id, { pin, directionPins: pin === 'D6' ? ['D4', 'D7'] : ['D2', 'D3'] })} /><label>PWM<input type="number" min={0} max={255} value={Number(block.value)} onChange={(event) => actions.update(block.id, { value: Number(event.target.value) })} /></label></div>}
      {block.type === 'servo' && <div className="block-fields"><PinSelect value={block.pin} onChange={(pin) => actions.update(block.id, { pin })} /><label>Angle<input type="number" min={0} max={180} value={Number(block.value)} onChange={(event) => actions.update(block.id, { value: Number(event.target.value) })} /></label></div>}
      {block.type === 'wait' && <label>ms<input type="number" min={0} value={Number(block.value)} onChange={(event) => actions.update(block.id, { value: Number(event.target.value) })} /></label>}
      {block.type === 'serial' && <input value={String(block.value)} onChange={(event) => actions.update(block.id, { value: event.target.value })} />}
      {block.type === 'read-ultrasonic' && <div className="block-fields"><label>TRIG<PinSelect value={block.pin} onChange={(pin) => actions.update(block.id, { pin })} /></label><label>ECHO<PinSelect value={block.echoPin ?? 'D9'} onChange={(echoPin) => actions.update(block.id, { echoPin })} /></label></div>}
      {block.type === 'if' && <div className="block-fields"><select value={block.operator ?? '<'} onChange={(event) => actions.update(block.id, { operator: event.target.value as '<' | '>' })}><option value="<">distance &lt;</option><option value=">">distance &gt;</option></select><input type="number" min={0} value={Number(block.value)} onChange={(event) => actions.update(block.id, { value: Number(event.target.value) })} /><span>cm</span></div>}
      {isContainer && <div className="block-children">
        {block.children.map((child) => <BlockCard key={child.id} block={child} actions={actions} depth={depth + 1} />)}
        {block.type === 'if' && <>
          <button className="block-add-inline" onClick={() => actions.add('motor', block.id, 'then')}><Plus size={11} /> ajout then</button>
          <div className="block-branch-label">ELSE</div>
          {block.elseChildren.map((child) => <BlockCard key={child.id} block={child} actions={actions} depth={depth + 1} />)}
          <button className="block-add-inline" onClick={() => actions.add('motor', block.id, 'else')}><Plus size={11} /> ajout else</button>
        </>}
      </div>}
    </div>
  </div>;
}

export function RobotCode({ project, snapshot }: { project: RobotProject; snapshot: PhysicsSnapshot | null }) {
  const container = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const projectRef = useRef(project);
  const suppress = useRef(false);
  const [syncState, setSyncState] = useState<'synchronized' | 'manual'>('synchronized');
  projectRef.current = project;
  const commit = useRobotStore((state) => state.commit);
  const validation = useMemo(() => validateArduinoCode(project.code), [project.code]);

  useEffect(() => {
    if (!container.current) return;
    const editor = monaco.editor.create(container.current, {
      value: projectRef.current.code,
      language: 'cpp',
      theme: 'vs-dark',
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: 'JetBrains Mono, monospace',
      fontSize: 13,
      lineNumbersMinChars: 3,
      scrollBeyondLastLine: false,
      tabSize: 2,
      padding: { top: 16, bottom: 16 },
    });
    editorRef.current = editor;
    const subscription = editor.onDidChangeModelContent(() => {
      if (suppress.current) return;
      const value = editor.getValue();
      if (value === projectRef.current.code) return;
      const parsed = parseArduinoBlocks(value);
      setSyncState(parsed ? 'synchronized' : 'manual');
      commit((draft) => {
        draft.code = value;
        if (parsed) draft.blocks = parsed;
      });
    });
    return () => { subscription.dispose(); editor.dispose(); editorRef.current = null; };
  }, [commit]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || editor.getValue() === project.code) return;
    suppress.current = true;
    editor.setValue(project.code);
    suppress.current = false;
  }, [project.code]);

  const applyBlocks = (blocks: RobotBlock[]): void => {
    commit((draft) => { draft.blocks = blocks; draft.code = generateArduinoCode(blocks); });
    setSyncState('synchronized');
  };
  const actions: BlockActions = {
    update: (id, patch) => applyBlocks(updateRecursive(project.blocks, id, patch)),
    remove: (id) => applyBlocks(removeRecursive(project.blocks, id)),
    add: (type, parentId, branch = 'then') => {
      const parent = parentId ?? project.blocks.find((block) => block.type === 'loop')?.id;
      applyBlocks(addRecursive(project.blocks, parent, { ...createBlock(type), id: uid('block') }, branch));
    },
  };

  const importSketch = (): void => {
    const item = { id: uid('sketch'), name: `${project.name} · sketch`, format: 'sketch' as const, dataUrl: '', code: project.code, kind: 'sketch' as const };
    commit((draft) => { draft.library.push(item); });
  };
  const loadSketch = (code: string): void => {
    const parsed = parseArduinoBlocks(code);
    commit((draft) => { draft.code = code; if (parsed) draft.blocks = parsed; });
    setSyncState(parsed ? 'synchronized' : 'manual');
  };

  return <div className="robot-code-layout">
    <aside className="robot-subpanel robot-block-palette">
      <div className="panel-heading"><div><p className="eyebrow">CODE / BLOCKS</p><h2>Blocs visuels</h2></div><Code2 size={17} /></div>
      <p className="panel-description">Chaque modification régénère le sketch Arduino dans Monaco.</p>
      <div className="block-palette-grid">
        {(['read-ultrasonic', 'if', 'motor', 'servo', 'wait', 'serial'] as BlockType[]).map((type) => <button key={type} onClick={() => actions.add(type)}><Plus size={12} />{BLOCK_LABELS[type]}</button>)}
      </div>
      <div className="block-tree">
        {project.blocks.map((block) => <BlockCard key={block.id} block={block} actions={actions} root />)}
      </div>
      <div className="sketch-library"><div className="panel-heading panel-heading-spaced"><div><p className="eyebrow">LIBRARY / SKETCHES</p><h3>Bibliothèque</h3></div><button className="icon-button" onClick={importSketch} title="Importer le sketch"><Plus size={14} /></button></div>
        {project.library.filter((item) => item.format === 'sketch').map((item) => <button key={item.id} className="sketch-library-item" onClick={() => item.code && loadSketch(item.code)}><FileCode2 size={13} /><span>{item.name}</span><ChevronRight size={12} /></button>)}
        {!project.library.some((item) => item.format === 'sketch') && <p className="empty-note">Importez le sketch courant pour le retrouver ici.</p>}
      </div>
    </aside>

    <section className="robot-editor-panel">
      <div className="editor-toolbar"><div><FileCode2 size={15} /><strong>robot.ino</strong><span className={`sync-badge ${syncState}`}>{syncState === 'synchronized' ? <Check size={11} /> : <Code2 size={11} />}{syncState === 'synchronized' ? 'blocs synchronisés' : 'edition manuelle'}</span></div><div><button onClick={() => downloadText(project.code, 'robot.ino', 'text/plain')}><Download size={13} /> .ino</button></div></div>
      <div className={`monaco-host ${validation ? 'has-error' : ''}`} ref={container} aria-label="Éditeur Arduino C++ Monaco" />
      {validation && <div className="code-error"><Terminal size={14} /><span>{validation}</span></div>}
      <div className="serial-console"><div className="serial-console-header"><span><Terminal size={13} /> CONSOLE SÉRIE VIRTUELLE</span><span>9600 baud · {snapshot?.serial.length ?? 0} messages</span></div><div className="serial-lines">{snapshot?.serial.length ? snapshot.serial.map((line, index) => <div key={index}><span>&gt;</span>{line}</div>) : <p>En attente d’une simulation… les messages Serial apparaîtront ici.</p>}</div></div>
    </section>

    <aside className="robot-subpanel robot-code-info">
      <div className="panel-heading"><div><p className="eyebrow">SANDBOX / ARDUINO</p><h2>Exécution</h2></div><Terminal size={17} /></div>
      <div className="code-info-card"><span className="status-dot" /><div><strong>Interpréteur limité</strong><p>Aucun eval, aucune exécution native. Le worker accepte uniquement le sous-ensemble Arduino affichable par les blocs.</p></div></div>
      <div className="code-info-card"><Braces size={16} /><div><strong>{validation ? 'Sketch à corriger' : 'Sketch valide'}</strong><p>{validation ?? 'La compilation est vérifiée avant le lancement de la physique.'}</p></div></div>
      <button className="secondary-button full-width" onClick={importSketch}><Plus size={14} /> Importer dans la bibliothèque</button>
      <div className="code-shortcuts"><p className="eyebrow">RACCOURCIS</p><div><kbd>Ctrl</kbd><kbd>S</kbd><span>Sauvegarder le projet</span></div><div><kbd>Ctrl</kbd><kbd>Z</kbd><span>Annuler</span></div></div>
    </aside>
  </div>;
}
