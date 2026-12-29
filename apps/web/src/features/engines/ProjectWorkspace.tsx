import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  FileJson,
  FolderOpen,
  Monitor,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from '@nexus-cad/icons';
import {
  downloadProjectFile,
  downloadTextFile,
  formatProjectSize,
  parseEngineProject,
  projectSize,
  readProjectFiles,
  serializeEngineProject,
  validateEngineProject,
  type EngineProject,
  type EngineProjectId,
  type ProjectExecutionResult,
  type ProjectFile,
} from './project-model';

interface ProjectWorkspaceProps {
  engine: EngineProjectId;
  exampleUrl: string;
  repositoryUrl: string;
  runtimeNote: string;
  executeLabel?: string;
  onExecute?: (project: EngineProject) => Promise<ProjectExecutionResult>;
  onOpenAtelier: () => void;
  onOpenGuide: () => void;
}

interface LogEntry { id: number; text: string; kind: 'info' | 'error' | 'success' | 'warning' }
interface TreeFolder { name: string; path: string; folders: TreeFolder[]; files: ProjectFile[] }

const emptyProject = (engine: EngineProjectId, repositoryUrl: string): EngineProject => ({
  schemaVersion: 'nexus.engine-project/v1',
  engine,
  name: `${engine === 'unreal' ? 'Unreal' : `${engine[0]?.toUpperCase()}${engine.slice(1)}`} · projet`,
  source: { repository: repositoryUrl, license: engine === 'blender' ? 'GPLv3' : engine === 'godot' ? 'MIT' : 'EULA Epic Games · Pixel Streaming MIT' },
  files: [],
});

function preferredProjectFile(project: EngineProject): ProjectFile | undefined {
  const preferredPaths = project.engine === 'blender'
    ? ['geometry.js', 'scripts/timer_example.py']
    : project.engine === 'godot'
      ? ['csg.gd', 'project.godot']
      : ['JSStreamer/src/streamer.ts', 'JSStreamer/src/index.ts'];
  return preferredPaths.map((path) => project.files.find((file) => file.path === path)).find(Boolean) ?? project.files[0];
}

function makeTree(files: ProjectFile[]): TreeFolder[] {
  const root: TreeFolder = { name: '', path: '', folders: [], files: [] };
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    const parts = file.path.split('/');
    let folder = root;
    for (const part of parts.slice(0, -1)) {
      let next = folder.folders.find((candidate) => candidate.name === part);
      if (!next) {
        next = { name: part, path: folder.path ? `${folder.path}/${part}` : part, folders: [], files: [] };
        folder.folders.push(next);
      }
      folder = next;
    }
    folder.files.push(file);
  }
  return root.folders;
}

function FileTree({ folders, selectedPath, onSelect }: { folders: TreeFolder[]; selectedPath: string | null; onSelect: (path: string) => void }) {
  return <ul className="project-tree-list">{folders.map((folder) => <li key={folder.path}>
    <details open><summary><FolderOpen size={13} /><span>{folder.name}</span></summary><FileTree folders={folder.folders} selectedPath={selectedPath} onSelect={onSelect} />{folder.files.map((file) => <button type="button" key={file.path} className={selectedPath === file.path ? 'selected' : ''} onClick={() => onSelect(file.path)} title={file.path}><Code2 size={12} /><span>{file.path.split('/').pop()}</span></button>)}</details>
  </li>)}</ul>;
}

function RootFiles({ files, selectedPath, onSelect }: { files: ProjectFile[]; selectedPath: string | null; onSelect: (path: string) => void }) {
  return <ul className="project-tree-list project-root-files">{files.map((file) => <li key={file.path}><button type="button" className={selectedPath === file.path ? 'selected' : ''} onClick={() => onSelect(file.path)} title={file.path}><Code2 size={12} /><span>{file.path}</span></button></li>)}</ul>;
}

function TreeContents({ tree, files, selectedPath, onSelect }: { tree: TreeFolder[]; files: ProjectFile[]; selectedPath: string | null; onSelect: (path: string) => void }) {
  return <><RootFiles files={files} selectedPath={selectedPath} onSelect={onSelect} /><FileTree folders={tree} selectedPath={selectedPath} onSelect={onSelect} /></>;
}

export function ProjectWorkspace({ engine, exampleUrl, repositoryUrl, runtimeNote, executeLabel = 'Exécuter le projet', onExecute, onOpenAtelier, onOpenGuide }: ProjectWorkspaceProps) {
  const storageKey = `nexus.engine-project.${engine}.v1`;
  const [project, setProject] = useState<EngineProject>(() => emptyProject(engine, repositoryUrl));
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [dirty, setDirty] = useState(false);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const logSequence = useRef(0);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const selectedFile = project.files.find((file) => file.path === selectedPath) ?? null;
  const tree = useMemo(() => makeTree(project.files), [project.files]);
  const rootFiles = useMemo(() => project.files.filter((file) => !file.path.includes('/')), [project.files]);
  const validation = useMemo(() => validateEngineProject(project), [project]);
  const codeCount = project.files.filter((file) => file.encoding === 'utf8').length;

  const log = useCallback((text: string, kind: LogEntry['kind'] = 'info') => {
    logSequence.current += 1;
    setLogs((current) => [...current.slice(-59), { id: logSequence.current, text, kind }]);
  }, []);

  const adoptProject = useCallback((next: EngineProject, message: string) => {
    const initialFile = preferredProjectFile(next);
    setProject(next);
    setSelectedPath(initialFile?.path ?? null);
    setDraft(initialFile?.encoding === 'utf8' ? initialFile.content : '');
    setDirty(false);
    setError(null);
    log(message, 'success');
    try { window.localStorage.setItem(storageKey, serializeEngineProject(next)); } catch { /* The editor still works without storage. */ }
  }, [log, storageKey]);

  useEffect(() => {
    let cancelled = false;
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (stored) {
        const restored = parseEngineProject(JSON.parse(stored) as unknown, engine);
        const initialFile = preferredProjectFile(restored);
        setProject(restored);
        setSelectedPath(initialFile?.path ?? null);
        setDraft(initialFile?.encoding === 'utf8' ? initialFile.content : '');
        return () => { cancelled = true; };
      }
    } catch {
      // A bad local draft must not prevent loading the public example.
    }
    void fetch(exampleUrl, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Exemple indisponible (${response.status}).`);
        const next = parseEngineProject(await response.json() as unknown, engine);
        if (!cancelled) adoptProject(next, `Exemple open source chargé : ${next.files.length} fichiers.`);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Impossible de charger l’exemple.');
      });
    return () => { cancelled = true; };
  }, [adoptProject, engine, exampleUrl, storageKey]);

  const selectFile = (path: string) => {
    // Keep an edited draft when navigating the tree instead of silently
    // discarding it. saveCurrent also updates the local persistence copy.
    const next = dirty ? saveCurrent() : project;
    const file = next.files.find((candidate) => candidate.path === path);
    if (!file) return;
    setProject(next);
    setSelectedPath(path);
    setDraft(file.encoding === 'utf8' ? file.content : '');
    setDirty(false);
    setError(null);
  };

  const saveCurrent = useCallback((): EngineProject => {
    const next: EngineProject = {
      ...project,
      files: project.files.map((file) => file.path === selectedPath && file.encoding === 'utf8' ? { ...file, content: draft } : file),
    };
    setProject(next);
    setDirty(false);
    try {
      window.localStorage.setItem(storageKey, serializeEngineProject(next));
    } catch (caught) {
      setError(`Sauvegarde locale refusée : ${caught instanceof Error ? caught.message : 'stockage indisponible'}`);
    }
    return next;
  }, [draft, project, selectedPath, storageKey]);

  const importFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList?.length) return;
    try {
      const next = await readProjectFiles(fileList, engine);
      if (next.engine !== engine) throw new Error(`Ce projet est pour ${next.engine}, pas pour ${engine}. Importez les fichiers du bon moteur.`);
      adoptProject(next, `${next.files.length} fichier(s) importé(s) depuis ${next.name}.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Import impossible.';
      setError(message);
      log(message, 'error');
    } finally {
      if (filesInput.current) filesInput.current.value = '';
      if (folderInput.current) folderInput.current.value = '';
    }
  };

  const loadExample = () => {
    void fetch(exampleUrl, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Exemple indisponible (${response.status}).`);
        adoptProject(parseEngineProject(await response.json() as unknown, engine), 'Exemple open source rechargé.');
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Chargement impossible.'));
  };

  const exportProject = () => {
    const next = saveCurrent();
    const filename = `${next.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || engine}.nexus-project.json`;
    downloadTextFile(serializeEngineProject(next), filename, 'application/json');
    log(`Projet exporté : ${next.files.length} fichiers, ${formatProjectSize(projectSize(next.files))}.`, 'success');
  };

  const createFile = () => {
    const current = dirty ? saveCurrent() : project;
    const base = 'nouveau-fichier';
    let path = `${base}.txt`;
    let index = 2;
    while (current.files.some((file) => file.path === path)) path = `${base}-${index++}.txt`;
    const file: ProjectFile = { path, content: '# Nouveau fichier de projet\n', encoding: 'utf8' };
    const next = { ...current, files: [...current.files, file] };
    setProject(next);
    setSelectedPath(path);
    setDraft(file.content);
    setDirty(true);
    log(`Fichier ${path} créé.`, 'info');
  };

  const deleteSelected = () => {
    if (!selectedFile) return;
    const current = dirty ? saveCurrent() : project;
    const next = { ...current, files: current.files.filter((file) => file.path !== selectedFile.path) };
    setProject(next);
    setSelectedPath(next.files[0]?.path ?? null);
    setDraft(next.files[0]?.encoding === 'utf8' ? next.files[0].content : '');
    setDirty(true);
    log(`${selectedFile.path} retiré du projet local. Sauvegardez pour confirmer la suppression.`, 'info');
  };

  const run = async () => {
    if (running) return;
    const next = saveCurrent();
    const check = validateEngineProject(next);
    setRunning(true);
    setError(null);
    const nextCodeCount = next.files.filter((file) => file.encoding === 'utf8').length;
    log(`Vérification de ${next.files.length} fichier(s) et de ${nextCodeCount} source(s) texte.`, 'info');
    try {
      const result = onExecute
        ? await onExecute(next)
        : check.valid
          ? { kind: check.diagnostics.some((item) => item.severity === 'warning') ? 'warning' as const : 'success' as const, message: 'Contrôles statiques terminés. Le runtime natif reste à connecter.', output: check.diagnostics.map((item) => `${item.severity.toUpperCase()}${item.path ? ` ${item.path}` : ''}: ${item.message}`).join('\n') }
          : { kind: 'error' as const, message: 'Le projet contient des erreurs bloquantes.', output: check.diagnostics.map((item) => item.message).join('\n') };
      log(result.message, result.kind === 'error' ? 'error' : result.kind === 'warning' ? 'warning' : 'success');
      if (result.output) setLogs((current) => [...current, { id: ++logSequence.current, text: result.output ?? '', kind: 'info' }]);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Exécution impossible.';
      setError(message);
      log(message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const selectedIsText = selectedFile?.encoding === 'utf8';
  const lineCount = draft ? draft.split('\n').length : 0;
  return <section className="project-workspace" aria-label={`Projet open source ${engine}`}>
    <div className="project-toolbar">
      <div className="project-identity"><p className="eyebrow">OPEN SOURCE / PROJECT WORKSPACE</p><h2>{project.name}</h2><span>{project.files.length} fichiers · {formatProjectSize(projectSize(project.files))} · {dirty ? 'modifications non enregistrées' : 'projet local'}</span></div>
      <div className="project-actions">
        <input ref={filesInput} className="sr-only" type="file" multiple onChange={(event) => void importFiles(event.target.files)} />
        <input ref={(input) => { folderInput.current = input; if (input) input.setAttribute('webkitdirectory', ''); }} className="sr-only" type="file" multiple onChange={(event) => void importFiles(event.target.files)} />
        <button type="button" className="engine-button engine-button-ghost" onClick={() => folderInput.current?.click()}><FolderOpen size={14} />Importer un dossier</button>
        <button type="button" className="engine-button engine-button-ghost" onClick={() => filesInput.current?.click()}><Upload size={14} />Fichiers</button>
        <button type="button" className="engine-button engine-button-ghost" onClick={exportProject} disabled={!project.files.length}><Download size={14} />Exporter</button>
        <button type="button" className="engine-button engine-button-secondary" onClick={onOpenAtelier}><Monitor size={14} />Ouvrir l’atelier</button>
        <button type="button" className="engine-button engine-button-secondary" onClick={saveCurrent} disabled={!dirty}><Save size={14} />{dirty ? 'Sauver' : 'Sauvegardé'}</button>
        <button type="button" className="engine-button engine-button-primary" onClick={() => void run()} disabled={running || !project.files.length}><Play size={14} />{running ? 'Vérification…' : executeLabel}</button>
      </div>
    </div>
    {error && <div className="engine-error-banner" role="alert"><span>{error}</span><button type="button" onClick={() => setError(null)} aria-label="Fermer l’erreur"><X size={14} /></button></div>}
    <div className="project-workspace-grid">
      <aside className="project-files-panel">
        <div className="project-panel-heading"><div><p className="eyebrow">PROJECT EXPLORER</p><h3>Fichiers du dépôt</h3></div><button type="button" onClick={createFile} title="Créer un fichier"><Plus size={14} /></button></div>
        <div className="project-file-tools"><button type="button" onClick={loadExample}><RotateCcw size={12} />Exemple</button><a href={repositoryUrl} target="_blank" rel="noreferrer"><ExternalLink size={12} />Dépôt</a></div>
        <div className="project-file-tree">{project.files.length ? <TreeContents tree={tree} files={rootFiles} selectedPath={selectedPath} onSelect={selectFile} /> : <div className="project-empty-files"><FolderOpen size={22} /><p>Importez un dossier open source ou chargez l’exemple fourni.</p></div>}</div>
        <div className="project-file-summary"><span>Sources texte</span><strong>{codeCount}</strong><span>Assets binaires</span><strong>{project.files.length - codeCount}</strong></div>
      </aside>

      <section className="project-editor-panel">
        <div className="project-editor-heading"><div><p className="eyebrow">SOURCE EDITOR</p><h3>{selectedFile?.path ?? 'Aucun fichier sélectionné'}</h3></div>{selectedFile && <div><span>{selectedFile.encoding === 'utf8' ? `${lineCount} lignes` : 'Binaire'}</span><button type="button" onClick={() => downloadProjectFile(selectedFile)} title="Télécharger ce fichier"><Download size={13} /></button><button type="button" onClick={deleteSelected} title="Retirer du projet"><Trash2 size={13} /></button></div>}</div>
        {selectedFile ? selectedIsText ? <textarea aria-label={`Code de ${selectedFile.path}`} value={draft} onChange={(event) => { setDraft(event.target.value); setDirty(true); }} spellCheck={false} /> : <div className="project-binary-preview"><FileJson size={28} /><strong>{selectedFile.path}</strong><p>Fichier binaire importé et conservé dans l’export du projet.</p><span>{formatProjectSize(projectSize([selectedFile]))}</span><button type="button" className="engine-button engine-button-secondary" onClick={() => downloadProjectFile(selectedFile)}><Download size={14} />Télécharger l’asset</button></div> : <div className="project-editor-empty"><Code2 size={28} /><h3>Importez un projet pour commencer.</h3><p>Le dossier complet est conservé dans l’arborescence. Les fichiers texte sont éditables ; les assets binaires sont exportés avec le projet.</p><button type="button" className="engine-button engine-button-primary" onClick={() => folderInput.current?.click()}><Upload size={14} />Importer un dossier</button></div>}
        <div className="project-editor-status"><span>{selectedFile ? `${selectedFile.encoding === 'utf8' ? 'UTF-8' : 'Base64'} · ${formatProjectSize(projectSize([selectedFile]))}` : 'Aucun fichier'}</span><span>{dirty ? '● Non sauvegardé' : '✓ Project local'}</span></div>
      </section>

      <aside className="project-output-panel">
        <div className="project-panel-heading"><div><p className="eyebrow">EXECUTION / CHECKS</p><h3>Sortie du projet</h3></div>{validation.valid ? <CheckCircle2 size={16} /> : <X size={16} />}</div>
        <div className={`project-validation ${validation.valid ? 'valid' : 'invalid'}`}><strong>{validation.valid ? 'Structure lisible' : 'Erreurs à corriger'}</strong><p>{validation.diagnostics.length ? `${validation.diagnostics.length} contrôle(s) signalé(s)` : 'Aucun problème structurel détecté.'}</p></div>
        {validation.diagnostics.length > 0 && <div className="project-diagnostics">{validation.diagnostics.slice(0, 8).map((item, index) => <p key={`${item.path}-${index}`} className={`diagnostic-${item.severity}`}><strong>{item.severity}</strong>{item.path ? ` ${item.path}` : ''}: {item.message}</p>)}</div>}
        <div className="project-runtime-note"><p className="eyebrow">RUNTIME</p><p>{runtimeNote}</p><div className="engine-button-row"><a href={repositoryUrl} target="_blank" rel="noreferrer">Source et licence <ExternalLink size={12} /></a><button type="button" className="engine-button engine-button-ghost" onClick={onOpenGuide}>Guide vidéo</button></div></div>
        <div className="project-log" role="log" aria-live="polite"><p className="eyebrow">CONSOLE</p>{logs.length ? logs.map((entry) => <p key={entry.id} className={`log-${entry.kind}`}>{entry.text}</p>) : <p>Aucune exécution pour le moment. Importer puis lancer le contrôle ou le runtime disponible.</p>}</div>
      </aside>
    </div>
  </section>;
}
