import type { MechParameter, MechParameterValue } from '@nexus-cad/unified-kernel';
import { compileScad, exportDxf } from './compiler';
import { withScadParameterValues } from './scad-parser';

export function slugifyMechFilename(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mech-agent';
}

export function downloadMechBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export async function exportMechStl(
  code: string,
  parameters: MechParameter[],
  values: Record<string, MechParameterValue>,
  title: string,
): Promise<void> {
  const result = await compileScad(code, values, { parameters, quality: 'export' });
  downloadMechBlob(new Blob([result.stlBuffer], { type: 'model/stl' }), `${slugifyMechFilename(title)}.stl`);
}

export function exportMechScad(
  code: string,
  parameters: MechParameter[],
  values: Record<string, MechParameterValue>,
  title: string,
): void {
  const scad = withScadParameterValues(code, values, parameters);
  downloadMechBlob(new Blob([`${scad}\n`], { type: 'text/x-scad;charset=utf-8' }), `${slugifyMechFilename(title)}.scad`);
}

export async function exportMechDxf(
  code: string,
  parameters: MechParameter[],
  values: Record<string, MechParameterValue>,
  title: string,
): Promise<void> {
  const result = await exportDxf(code, values, { parameters, quality: 'export' });
  downloadMechBlob(new Blob([result.dxf], { type: 'application/dxf;charset=utf-8' }), `${slugifyMechFilename(title)}.dxf`);
}
