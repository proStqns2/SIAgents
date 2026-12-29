import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { buildExportGroup, disposeObject } from './robot-geometry';
import { downloadBlob } from './robot-store';
import type { RobotProject } from './robot-types';

function filename(project: RobotProject, extension: string): string {
  const slug = project.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'robot';
  return `${slug}.${extension}`;
}

export async function exportRobot(project: RobotProject, format: 'stl' | 'glb'): Promise<void> {
  if (!project.parts.length) throw new Error('Ajoutez au moins une pièce avant l’export.');
  const group = await buildExportGroup(project);
  try {
    if (format === 'stl') {
      const result = new STLExporter().parse(group, { binary: true });
      if (typeof result === 'string') throw new Error('Export STL binaire indisponible.');
      downloadBlob(new Blob([result.buffer as ArrayBuffer], { type: 'model/stl' }), filename(project, 'stl'));
    } else {
      const result = await new GLTFExporter().parseAsync(group, { binary: true });
      if (!(result instanceof ArrayBuffer)) throw new Error('Export GLB binaire indisponible.');
      downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), filename(project, 'glb'));
    }
  } finally {
    disposeObject(group);
  }
}

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });
}

export function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Lecture du fichier impossible.'));
    reader.readAsText(file);
  });
}
