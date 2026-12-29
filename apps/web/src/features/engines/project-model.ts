export type EngineProjectId = 'blender' | 'godot' | 'unreal';
export type ProjectFileEncoding = 'utf8' | 'base64';

export interface ProjectFile {
  path: string;
  content: string;
  encoding: ProjectFileEncoding;
}

export interface ProjectSource {
  repository: string;
  revision?: string;
  license: string;
  note?: string;
}

export interface EngineProject {
  schemaVersion: 'nexus.engine-project/v1';
  engine: EngineProjectId;
  name: string;
  source: ProjectSource;
  files: ProjectFile[];
}

export interface ProjectDiagnostic {
  path?: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
}

export interface ProjectValidation {
  valid: boolean;
  diagnostics: ProjectDiagnostic[];
}

export interface ProjectExecutionResult {
  kind: 'success' | 'warning' | 'error';
  message: string;
  output?: string;
}

const PROJECT_SCHEMA = 'nexus.engine-project/v1' as const;
const MAX_FILE_SIZE = 12 * 1024 * 1024;
const MAX_PROJECT_FILES = 600;
const TEXT_EXTENSIONS = new Set([
  'c', 'cc', 'cpp', 'cxx', 'h', 'hh', 'hpp', 'hxx', 'cs', 'gd', 'gdshader',
  'gdshaderinc', 'glsl', 'vert', 'frag', 'js', 'jsx', 'ts', 'tsx', 'json',
  'md', 'txt', 'py', 'rs', 'toml', 'yaml', 'yml', 'xml', 'html', 'css',
  'tscn', 'tres', 'godot', 'uproject', 'uplugin', 'cfg', 'ini', 'sh', 'bat',
  'uid', 'import', 'gitignore', 'prettierrc', 'eslintrc',
]);

export function isTextProjectFile(path: string): boolean {
  const name = path.split('/').pop()?.toLowerCase() ?? '';
  const extension = name.includes('.') ? name.split('.').pop() ?? '' : name;
  return TEXT_EXTENSIONS.has(extension) || name.startsWith('.') || !name.includes('.');
}

/** Paths are kept relative to the imported project; never trust a browser path. */
export function sanitizeProjectPath(value: string): string | null {
  const normalized = value.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter((part) => part && part !== '.');
  if (!parts.length || parts.some((part) => part === '..' || part.includes('\0'))) return null;
  const path = parts.join('/');
  if (path.length > 240 || path.split('/').some((part) => part.length > 100)) return null;
  return path;
}

function base64FromBytes(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  if (typeof globalThis.btoa !== 'function') throw new Error('Base64 non disponible dans cet environnement.');
  return globalThis.btoa(binary);
}

export function bytesToBase64(bytes: Uint8Array): string {
  return base64FromBytes(bytes);
}

export function base64ToBytes(value: string): Uint8Array {
  if (typeof globalThis.atob !== 'function') throw new Error('Base64 non disponible dans cet environnement.');
  const binary = globalThis.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function projectFileSize(file: ProjectFile): number {
  if (file.encoding === 'utf8') return new TextEncoder().encode(file.content).byteLength;
  try {
    return base64ToBytes(file.content).byteLength;
  } catch {
    return 0;
  }
}

export function projectSize(files: ProjectFile[]): number {
  return files.reduce((total, file) => total + projectFileSize(file), 0);
}

export function formatProjectSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function parseEngineProject(value: unknown, expectedEngine?: EngineProjectId): EngineProject {
  if (!value || typeof value !== 'object') throw new Error('Le projet doit être un objet JSON.');
  const candidate = value as Record<string, unknown>;
  if (candidate.schemaVersion !== PROJECT_SCHEMA) throw new Error('Format de projet NEXUS non reconnu.');
  if (candidate.engine !== 'blender' && candidate.engine !== 'godot' && candidate.engine !== 'unreal') {
    throw new Error('Le projet ne correspond à aucun atelier moteur.');
  }
  if (expectedEngine && candidate.engine !== expectedEngine) {
    throw new Error(`Ce fichier contient un projet ${candidate.engine}, pas un projet ${expectedEngine}.`);
  }
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) throw new Error('Le nom du projet est absent.');
  if (!Array.isArray(candidate.files) || candidate.files.length === 0) throw new Error('Le projet ne contient aucun fichier.');
  if (candidate.files.length > MAX_PROJECT_FILES) throw new Error(`Un projet est limité à ${MAX_PROJECT_FILES} fichiers.`);
  const source = candidate.source && typeof candidate.source === 'object' ? candidate.source as Record<string, unknown> : {};
  if (typeof source.repository !== 'string' || typeof source.license !== 'string') {
    throw new Error('La source et la licence du projet sont requises.');
  }
  const paths = new Set<string>();
  const files = candidate.files.map((entry): ProjectFile => {
    if (!entry || typeof entry !== 'object') throw new Error('Un fichier du projet est invalide.');
    const item = entry as Record<string, unknown>;
    if (typeof item.path !== 'string' || typeof item.content !== 'string') throw new Error('Chemin ou contenu de fichier invalide.');
    const path = sanitizeProjectPath(item.path);
    if (!path) throw new Error(`Chemin de fichier refusé : ${item.path}`);
    if (paths.has(path)) throw new Error(`Chemin dupliqué dans le projet : ${path}`);
    paths.add(path);
    const encoding = item.encoding === 'base64' ? 'base64' : item.encoding === 'utf8' || item.encoding === undefined ? 'utf8' : null;
    if (!encoding) throw new Error(`Encodage inconnu pour ${path}.`);
    if (encoding === 'utf8' && new TextEncoder().encode(item.content).byteLength > MAX_FILE_SIZE) {
      throw new Error(`${path} dépasse la limite de ${formatProjectSize(MAX_FILE_SIZE)}.`);
    }
    if (encoding === 'base64') {
      try { base64ToBytes(item.content); } catch { throw new Error(`Contenu Base64 invalide pour ${path}.`); }
    }
    return { path, content: item.content, encoding };
  });
  return {
    schemaVersion: PROJECT_SCHEMA,
    engine: candidate.engine,
    name: candidate.name.trim().slice(0, 120),
    source: {
      repository: source.repository,
      ...(typeof source.revision === 'string' ? { revision: source.revision } : {}),
      license: source.license,
      ...(typeof source.note === 'string' ? { note: source.note } : {}),
    },
    files,
  };
}

export function serializeEngineProject(project: EngineProject): string {
  return JSON.stringify(project, null, 2);
}

export async function readProjectFiles(fileList: FileList | File[], expectedEngine?: EngineProjectId): Promise<EngineProject> {
  const files = Array.from(fileList);
  if (!files.length) throw new Error('Sélectionnez au moins un fichier.');
  if (files.length > MAX_PROJECT_FILES) throw new Error(`Sélection limitée à ${MAX_PROJECT_FILES} fichiers.`);
  const imported: ProjectFile[] = [];
  const paths = new Set<string>();
  let engine: EngineProjectId = expectedEngine ?? 'blender';
  let name = 'Projet importé';
  let source: ProjectSource = { repository: '', license: 'À préciser par l’utilisateur' };
  for (const file of files) {
    const path = sanitizeProjectPath(file.webkitRelativePath || file.name);
    if (!path) throw new Error(`Chemin refusé : ${file.name}`);
    if (path.startsWith('.git/') || path.includes('/.git/') || path.includes('/node_modules/')) continue;
    if (paths.has(path)) throw new Error(`Chemin dupliqué : ${path}`);
    if (file.size > MAX_FILE_SIZE) throw new Error(`${path} dépasse la limite de ${formatProjectSize(MAX_FILE_SIZE)}.`);
    paths.add(path);
    const isJsonProject = file.name.endsWith('.nexus-project.json') || file.name === 'project.nexus.json';
    if (isJsonProject && files.length === 1) {
      const project = parseEngineProject(JSON.parse(await file.text()) as unknown, expectedEngine);
      return project;
    }
    if (isTextProjectFile(path)) {
      imported.push({ path, content: await file.text(), encoding: 'utf8' });
    } else {
      imported.push({ path, content: base64FromBytes(new Uint8Array(await file.arrayBuffer())), encoding: 'base64' });
    }
    if (!expectedEngine && path.endsWith('project.godot')) engine = 'godot';
    if (!expectedEngine && (path.endsWith('.uproject') || path.endsWith('.uasset') || path.endsWith('.umap'))) engine = 'unreal';
    if (!expectedEngine && (path.endsWith('.py') || path.endsWith('.blend'))) engine = 'blender';
    if (path.endsWith('.nexus-project.json')) {
      const project = parseEngineProject(JSON.parse(await file.text()) as unknown, expectedEngine);
      if (!expectedEngine) engine = project.engine;
      name = project.name;
      source = project.source;
    }
  }
  if (!imported.length) throw new Error('Aucun fichier exploitable après filtrage du dossier.');
  name = (files[0]?.webkitRelativePath || files[0]?.name || '').split('/')[0] || files[0]?.name.replace(/\.[^.]+$/, '') || name;

  // A folder import commonly contains one extra repository directory. Keep the
  // paths relative to the actual project root so Godot/Unreal markers remain
  // at the root and exported projects can be opened by their native tools.
  const firstPath = imported[0]?.path ?? '';
  const commonRoot = firstPath.includes('/') ? firstPath.split('/')[0] : undefined;
  const hasCommonRoot = Boolean(commonRoot) && imported.every((file) => file.path.startsWith(`${commonRoot}/`));
  let normalizedFiles = hasCommonRoot
    ? imported.map((file) => ({ ...file, path: file.path.slice((commonRoot?.length ?? 0) + 1) }))
    : imported;

  // If a single Godot/Unreal project is nested in the selected folder, use its
  // directory as the project root. Do not guess when several project markers
  // or files outside that directory are present.
  const projectMarkers = engine === 'godot'
    ? normalizedFiles.filter((file) => file.path.endsWith('/project.godot'))
    : engine === 'unreal'
      ? normalizedFiles.filter((file) => /\.(uproject|uplugin)$/i.test(file.path) && file.path.includes('/'))
      : [];
  const projectMarker = projectMarkers.length === 1 ? projectMarkers[0] : undefined;
  if (projectMarker) {
    const rootPrefix = projectMarker.path.slice(0, projectMarker.path.lastIndexOf('/') + 1);
    if (normalizedFiles.every((file) => file.path.startsWith(rootPrefix))) {
      normalizedFiles = normalizedFiles.map((file) => ({ ...file, path: file.path.slice(rootPrefix.length) }));
    }
  }
  return { schemaVersion: PROJECT_SCHEMA, engine, name, source, files: normalizedFiles };
}

function balancedDelimiters(content: string): boolean {
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  const stack: string[] = [];
  let quote = '';
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index] ?? '';
    const next = content[index + 1] ?? '';
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') { blockComment = false; index += 1; }
      continue;
    }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (char === quote) quote = '';
      continue;
    }
    if (char === '/' && next === '/') { lineComment = true; index += 1; continue; }
    if (char === '#' && /\.(py|gd|sh)$/i.test(content.slice(0, 80))) { lineComment = true; continue; }
    if (char === '/' && next === '*') { blockComment = true; index += 1; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(' || char === '[' || char === '{') stack.push(char);
    if (char === ')' || char === ']' || char === '}') {
      if (stack.pop() !== pairs[char]) return false;
    }
  }
  return stack.length === 0 && !quote && !blockComment;
}

export function validateEngineProject(project: EngineProject): ProjectValidation {
  const diagnostics: ProjectDiagnostic[] = [];
  const paths = new Set(project.files.map((file) => file.path));
  const codeFiles = project.files.filter((file) => file.encoding === 'utf8' && isTextProjectFile(file.path));
  if (!project.files.length) diagnostics.push({ message: 'Le projet est vide.', severity: 'error' });
  if (project.engine === 'blender' && !project.files.some((file) => /\.(py|js|jscad|blend)$/i.test(file.path))) {
    diagnostics.push({ message: 'Ajoutez un script Python Blender (.py), un source JSCAD (.js) ou un fichier .blend.', severity: 'error' });
  }
  if (project.engine === 'godot') {
    if (!paths.has('project.godot')) diagnostics.push({ path: 'project.godot', message: 'Le projet Godot doit contenir project.godot à sa racine.', severity: 'error' });
    if (!project.files.some((file) => file.path.endsWith('.tscn'))) diagnostics.push({ message: 'Aucune scène .tscn importée.', severity: 'warning' });
  }
  if (project.engine === 'unreal' && !project.files.some((file) => /\.(uproject|uplugin|uasset|umap|cpp|h|ts)$/i.test(file.path))) {
    diagnostics.push({ message: 'Ajoutez un projet .uproject, un asset Unreal ou les sources du streamer.', severity: 'error' });
  }
  for (const file of codeFiles) {
    if (file.path.endsWith('.uproject') || file.path.endsWith('.uplugin')) {
      try { JSON.parse(file.content); } catch { diagnostics.push({ path: file.path, message: 'JSON Unreal invalide.', severity: 'error' }); }
    }
    if (/\.(py|gd|cpp|cc|cxx|h|hpp|js|ts|tsx|sh)$/i.test(file.path) && !balancedDelimiters(file.content)) {
      diagnostics.push({ path: file.path, message: 'Délimiteurs ou commentaires non équilibrés ; vérification statique seulement.', severity: 'warning' });
    }
    if (file.path.endsWith('.gd') && !/^\s*extends\s+/m.test(file.content)) {
      diagnostics.push({ path: file.path, message: 'GDScript sans directive extends ; à vérifier dans Godot.', severity: 'info' });
    }
  }
  const errors = diagnostics.filter((item) => item.severity === 'error').length;
  return { valid: errors === 0, diagnostics };
}

export function downloadTextFile(content: string, filename: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadProjectFile(file: ProjectFile): void {
  const bytes = file.encoding === 'utf8' ? new TextEncoder().encode(file.content) : base64ToBytes(file.content);
  const url = URL.createObjectURL(new Blob([bytes]));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.path.split('/').pop() || 'fichier';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
