import OpenSCAD from '../../vendor/openscad-wasm/openscad.js';
import type { OpenSCAD as OpenScadInstance } from '../../vendor/openscad-wasm/openscad.d.js';
import { unzipSync } from 'fflate';
import type { MechParameter, MechParameterValue } from '@nexus-cad/unified-kernel';
import { createDxfProjectionCode, parseOpenScadError, scadParameterArguments } from './scad-parser';
import { binaryStlFromMesh, parseStl, type BoundingBoxMm } from './stl';
import { parseOffFaceColors, type MechFaceColor } from './off';

export type OpenScadQuality = 'preview' | 'export';
export type OpenScadLibraryName = 'BOSL' | 'BOSL2' | 'MCAD';
export type OpenScadLibraries = Partial<Record<OpenScadLibraryName, Uint8Array>>;

export interface OpenScadCompileInput {
  code: string;
  parameters?: MechParameter[];
  parameterValues?: Record<string, MechParameterValue>;
  quality?: OpenScadQuality;
  wasmBinary: ArrayBuffer | Uint8Array;
  libraries?: OpenScadLibraries;
}

export interface OpenScadCompileOutput {
  stlBuffer: ArrayBuffer;
  warnings: string[];
  logs: string[];
  durationMs: number;
  triangleCount: number;
  boundingBoxMm: BoundingBoxMm;
  /** Per-face colors from OpenSCAD OFF; null means no explicit SCAD color. */
  faceColors?: MechFaceColor[];
}

export interface OpenScadDxfOutput {
  dxf: string;
  warnings: string[];
  logs: string[];
  durationMs: number;
}

export class OpenScadCompileError extends Error {
  readonly code: string;
  readonly line?: number;
  readonly column?: number;
  readonly logs: string[];

  constructor(code: string, message: string, logs: string[] = [], line?: number, column?: number) {
    super(message);
    this.name = 'OpenScadCompileError';
    this.code = code;
    this.logs = logs;
    this.line = line;
    this.column = column;
  }
}

interface RunResult {
  outputs: Record<string, Uint8Array>;
  logs: string[];
  stdout: string[];
  stderr: string[];
  durationMs: number;
}

function fileExists(instance: OpenScadInstance, path: string): boolean {
  try {
    instance.FS.stat(path);
    return true;
  } catch {
    return false;
  }
}

function makeDirectory(instance: OpenScadInstance, path: string): void {
  if (!path || path === '/' || fileExists(instance, path)) return;
  const parent = path.split('/').slice(0, -1).join('/') || '/';
  makeDirectory(instance, parent);
  instance.FS.mkdir(path);
}

function safeArchivePath(name: string): boolean {
  return name.length > 0 && !name.startsWith('/') && !name.split('/').includes('..') && !name.includes('\\');
}

/** Mount only the three allow-listed, preloaded OpenSCAD libraries. */
export function mountOpenScadLibraries(instance: OpenScadInstance, libraries: OpenScadLibraries = {}): void {
  makeDirectory(instance, '/libraries');
  for (const name of ['BOSL', 'BOSL2', 'MCAD'] as const) {
    const archive = libraries[name];
    if (!archive) continue;
    const root = `/libraries/${name}`;
    makeDirectory(instance, root);
    const entries = unzipSync(archive);
    for (const [filename, content] of Object.entries(entries)) {
      if (filename.endsWith('/')) continue; // ZIP directory entry, not a file.
      if (!safeArchivePath(filename)) throw new Error(`Chemin unsafe dans la bibliothèque ${name}: ${filename}`);
      const destination = `${root}/${filename}`;
      makeDirectory(instance, destination.split('/').slice(0, -1).join('/'));
      instance.FS.writeFile(destination, content);
    }
  }
}

function warningLines(stderr: string[]): string[] {
  return stderr.filter((line) => /warning/i.test(line)).map((line) => line.replace(/^WARNING:\s*/i, ''));
}

function asCompileError(error: unknown, logs: string[]): OpenScadCompileError {
  if (error instanceof OpenScadCompileError) return error;
  const location = parseOpenScadError(logs);
  const message = error instanceof Error && error.message ? error.message : location.message;
  return new OpenScadCompileError('OPENSCAD_ERROR', message, logs, location.line, location.column);
}

async function runOpenScad(
  input: OpenScadCompileInput,
  arguments_: string[],
  outputPaths: string[],
): Promise<RunResult> {
  const started = Date.now();
  const stdout: string[] = [];
  const stderr: string[] = [];
  let instance: OpenScadInstance;
  try {
    instance = await OpenSCAD({
      noInitialRun: true,
      wasmBinary: input.wasmBinary,
      print: (text) => { stdout.push(text); },
      printErr: (text) => { stderr.push(text); },
    });
  } catch (error) {
    const logs = [...stdout, ...stderr];
    throw asCompileError(error, logs);
  }
  try {
    mountOpenScadLibraries(instance, input.libraries);
    instance.FS.writeFile('/input.scad', input.code);
    const args = [
      ...arguments_,
      '/input.scad',
      ...outputPaths.flatMap((path) => ['-o', path]),
    ];
    let exitCode: number;
    try {
      exitCode = instance.callMain(args);
    } catch (error) {
      const logs = [...stdout, ...stderr];
      throw asCompileError(error, logs);
    }
    const logs = [...stdout, ...stderr];
    if (exitCode !== 0) {
      const location = parseOpenScadError(logs);
      throw new OpenScadCompileError('OPENSCAD_ERROR', location.message, logs, location.line, location.column);
    }
    const outputs: Record<string, Uint8Array> = {};
    for (const outputPath of outputPaths) {
      try {
        outputs[outputPath] = instance.FS.readFile(outputPath, { encoding: 'binary' });
      } catch {
        throw new OpenScadCompileError('OPENSCAD_OUTPUT_MISSING', `OpenSCAD n’a pas produit ${outputPath}.`, logs);
      }
    }
    return { outputs, logs, stdout, stderr, durationMs: Math.max(0, Date.now() - started) };
  } catch (error) {
    if (error instanceof OpenScadCompileError) throw error;
    throw asCompileError(error, [...stdout, ...stderr]);
  }
}

function qualityArguments(quality: OpenScadQuality): string[] {
  // $fn is a special OpenSCAD variable; -D avoids editing the user's source.
  return [`-D$fn=${quality === 'export' ? 128 : 24}`];
}

export async function compileOpenScad(input: OpenScadCompileInput): Promise<OpenScadCompileOutput> {
  const parameters = input.parameters ?? [];
  const args = [
    ...qualityArguments(input.quality ?? 'preview'),
    ...scadParameterArguments(parameters, input.parameterValues),
    '--backend=manifold',
  ];
  // ASCII STL + OFF in one OpenSCAD invocation. The STL is converted to
  // binary below, while OFF retains color() values for each SCAD subset.
  const result = await runOpenScad(input, args, ['/out.stl', '/out.off']);
  try {
    const mesh = parseStl(result.outputs['/out.stl']!);
    let faceColors: MechFaceColor[] | undefined;
    const warnings = warningLines(result.stderr);
    try {
      const parsedColors = parseOffFaceColors(result.outputs['/out.off']!);
      if (parsedColors.length === mesh.triangleCount) faceColors = parsedColors;
      else warnings.push('Les couleurs OFF ne correspondent pas au maillage STL ; le matériau par défaut est utilisé.');
    } catch {
      warnings.push('Couleurs OFF illisibles ; le matériau par défaut est utilisé.');
    }
    return {
      stlBuffer: binaryStlFromMesh(mesh),
      faceColors,
      warnings,
      logs: result.logs,
      durationMs: result.durationMs,
      triangleCount: mesh.triangleCount,
      boundingBoxMm: mesh.boundingBoxMm,
    };
  } catch (error) {
    if (error instanceof Error && 'code' in error && (error.code === 'EMPTY_MESH' || error.code === 'INVALID_STL')) {
      const location = parseOpenScadError(result.logs);
      throw new OpenScadCompileError(String(error.code), error.message, result.logs, location.line, location.column);
    }
    throw error;
  }
}

export async function exportOpenScadDxf(input: OpenScadCompileInput): Promise<OpenScadDxfOutput> {
  const projectedCode = createDxfProjectionCode(input.code);
  const result = await runOpenScad(
    { ...input, code: projectedCode },
    [
      ...qualityArguments(input.quality ?? 'export'),
      ...scadParameterArguments(input.parameters ?? [], input.parameterValues),
      '--export-format=dxf',
      '--backend=manifold',
    ],
    ['/out.dxf'],
  );
  return {
    dxf: new TextDecoder().decode(result.outputs['/out.dxf']!),
    warnings: warningLines(result.stderr),
    logs: result.logs,
    durationMs: result.durationMs,
  };
}
