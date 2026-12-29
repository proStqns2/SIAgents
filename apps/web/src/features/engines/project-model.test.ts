import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  parseEngineProject,
  readProjectFiles,
  serializeEngineProject,
  validateEngineProject,
  type EngineProject,
} from './project-model';

const source = { repository: 'https://github.com/godotengine/godot-demo-projects', license: 'MIT' };
const godotProject = (): EngineProject => ({
  schemaVersion: 'nexus.engine-project/v1',
  engine: 'godot',
  name: 'Test Godot',
  source,
  files: [
    { path: 'project.godot', content: 'config_version=5\n', encoding: 'utf8' },
    { path: 'main.tscn', content: '[gd_scene format=3]\n', encoding: 'utf8' },
    { path: 'main.gd', content: 'extends Node3D\nfunc _ready():\n\tpass\n', encoding: 'utf8' },
  ],
});

describe('engine project model', () => {
  it('round-trips a complete project without losing source files', () => {
    const project = godotProject();
    const restored = parseEngineProject(JSON.parse(serializeEngineProject(project)) as unknown, 'godot');
    expect(restored).toEqual(project);
    expect(validateEngineProject(restored).valid).toBe(true);
  });

  it('preserves binary assets as base64', () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 255]);
    const encoded = bytesToBase64(bytes);
    expect([...base64ToBytes(encoded)]).toEqual([...bytes]);
    const project = { ...godotProject(), files: [...godotProject().files, { path: 'icon.png', content: encoded, encoding: 'base64' as const }] };
    const restored = parseEngineProject(JSON.parse(serializeEngineProject(project)) as unknown, 'godot');
    expect(restored.files.at(-1)?.encoding).toBe('base64');
    expect([...base64ToBytes(restored.files.at(-1)?.content ?? '')]).toEqual([...bytes]);
  });

  it('rejects path traversal instead of trusting imported paths', () => {
    const project = { ...godotProject(), files: [{ path: '../outside.gd', content: 'extends Node', encoding: 'utf8' as const }] };
    expect(() => parseEngineProject(project, 'godot')).toThrow(/Chemin de fichier refusé/);
  });

  it('requires the Godot project marker', () => {
    const project = { ...godotProject(), files: godotProject().files.filter((file) => file.path !== 'project.godot') };
    const result = validateEngineProject(project);
    expect(result.valid).toBe(false);
    expect(result.diagnostics.some((item) => item.path === 'project.godot')).toBe(true);
  });

  it('imports a folder relative to its project root', async () => {
    const script = new File(['extends Node3D\n'], 'main.gd');
    Object.defineProperty(script, 'webkitRelativePath', { value: 'demo/main.gd' });
    const projectFile = new File(['config_version=5\n'], 'project.godot');
    Object.defineProperty(projectFile, 'webkitRelativePath', { value: 'demo/project.godot' });
    const project = await readProjectFiles([script, projectFile], 'godot');
    expect(project.engine).toBe('godot');
    expect(project.files.map((file) => file.path)).toEqual(['main.gd', 'project.godot']);
    expect(validateEngineProject(project).valid).toBe(true);
  });

  it('keeps binary files when normalizing an imported folder root', async () => {
    const script = new File(['extends Node3D\n'], 'main.gd');
    Object.defineProperty(script, 'webkitRelativePath', { value: 'nexus-godot-import/demo/main.gd' });
    const projectFile = new File(['config_version=5\n'], 'project.godot');
    Object.defineProperty(projectFile, 'webkitRelativePath', { value: 'nexus-godot-import/demo/project.godot' });
    const asset = new File([new Uint8Array([0, 255])], 'icon.png');
    Object.defineProperty(asset, 'webkitRelativePath', { value: 'nexus-godot-import/demo/icon.png' });
    const project = await readProjectFiles([script, projectFile, asset], 'godot');
    expect(project.files.map((file) => file.path)).toEqual(['main.gd', 'project.godot', 'icon.png']);
    expect(project.files.find((file) => file.path === 'icon.png')?.encoding).toBe('base64');
  });
});
