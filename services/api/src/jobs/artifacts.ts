import { createHash } from 'node:crypto';
import sharp from 'sharp';
import type { CadArtifact, CadBuildResult } from '@nexus-cad/cad-kernel';
import type { EngineeringBlueprint, JobArtifact } from '@nexus-cad/unified-kernel';
import { renderEngineeringMeshSvg } from '../engineering/artifacts.js';
import type { CachedArtifact } from './cache.js';

const MAX_ARTIFACT_BYTES = 6_000_000;

function bytesOf(data: CadArtifact['data']): Buffer {
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  return Buffer.from(data);
}

function cachedArtifact(format: CachedArtifact['format'], mimeType: string, data: Buffer): CachedArtifact {
  if (data.byteLength === 0) throw new Error(`L’artefact ${format} est vide.`);
  if (data.byteLength > MAX_ARTIFACT_BYTES) throw new Error(`L’artefact ${format} dépasse ${MAX_ARTIFACT_BYTES} octets.`);
  return { format, mimeType, data, sha256: createHash('sha256').update(data).digest('hex') };
}

function fromCadArtifact(artifact: CadArtifact): CachedArtifact {
  return cachedArtifact(artifact.format, artifact.mimeType, bytesOf(artifact.data));
}

/** Convertit les exports du worker en artefacts persistés dans le job local. */
export async function compileArtifacts(
  build: CadBuildResult,
  blueprint: EngineeringBlueprint,
): Promise<CachedArtifact[]> {
  if (!blueprint.cad3d) throw new Error('La section cad3d est obligatoire pour les exports.');
  const artifacts: CachedArtifact[] = [];
  for (const artifact of build.artifacts) artifacts.push(fromCadArtifact(artifact));
  const svg = renderEngineeringMeshSvg(build, blueprint);
  artifacts.push(cachedArtifact('svg', 'image/svg+xml; charset=utf-8', Buffer.from(svg, 'utf8')));
  const png = await sharp(Buffer.from(svg, 'utf8')).png({ compressionLevel: 9 }).toBuffer();
  artifacts.push(cachedArtifact('png', 'image/png', png));
  return artifacts;
}

export function artifactToJobArtifact(jobId: string, artifact: CachedArtifact): JobArtifact {
  return {
    format: artifact.format,
    mimeType: artifact.mimeType,
    url: `/api/jobs/${encodeURIComponent(jobId)}/artifacts/${artifact.format}`,
    dataBase64: artifact.data.toString('base64'),
    byteSize: artifact.data.byteLength,
    sha256: artifact.sha256,
  };
}
