import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { JobManager } from '../src/jobs/store';
import { generationCacheKey } from '../src/jobs/cache';
import { planDeterministicPlate } from '../src/jobs/planner';
import type { JobRequest, JobStatusResponse } from '@nexus-cad/unified-kernel';

const PLATE_PROMPT = 'Boîtier aluminium 120×80×40 mm avec 4 trous M4 aux coins';

function request(prompt = PLATE_PROMPT): JobRequest {
  return { prompt, domain: 'cad3d' };
}

function terminal(manager: JobManager, id: string): Promise<JobStatusResponse> {
  return new Promise((resolve, reject) => {
    let unsubscribe = (): void => undefined;
    const finish = (status: JobStatusResponse): void => {
      if (status.status === 'succeeded' || status.status === 'failed') {
        unsubscribe();
        resolve(status);
      }
    };
    try {
      const subscription = manager.subscribe(id, () => {
        try { finish(manager.getStatus(id)); } catch (error) { unsubscribe(); reject(error); }
      });
      unsubscribe = subscription.unsubscribe;
      finish(subscription.initial);
    } catch (error) {
      unsubscribe();
      reject(error);
    }
  });
}

describe('jobs CAO locaux', () => {
  it('compile un GLB réel, contrôle son empreinte et réutilise le cache SHA-256', async () => {
    let sequence = 0;
    const manager = new JobManager({ id: () => `job-test-${++sequence}` });
    const firstAccepted = manager.create(request());
    const first = await terminal(manager, firstAccepted.jobId);
    expect(first.status).toBe('succeeded');
    expect(first.result?.metrics.cacheHit).toBe(false);
    expect(first.result?.metrics.triangles).toBeGreaterThan(0);
    expect(first.result?.metrics.manifold).toBe(true);
    expect(first.result?.metrics.volumeMm3).toBeGreaterThan(380_000);
    expect(first.result?.artifacts.map((artifact) => artifact.format)).toEqual(['stl', 'glb', 'jscad', 'svg', 'png']);
    for (const artifact of first.result?.artifacts ?? []) {
      const bytes = Buffer.from(artifact.dataBase64, 'base64');
      expect(bytes.byteLength).toBe(artifact.byteSize);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(artifact.sha256);
    }
    const glb = first.result?.artifacts.find((artifact) => artifact.format === 'glb');
    expect(Buffer.from(glb!.dataBase64, 'base64').subarray(0, 4).toString('ascii')).toBe('glTF');
    expect(manager.artifact(firstAccepted.jobId, 'glb').data.subarray(0, 4).toString('ascii')).toBe('glTF');

    const secondAccepted = manager.create(request());
    const second = await terminal(manager, secondAccepted.jobId);
    expect(second.status).toBe('succeeded');
    expect(second.result?.metrics.cacheHit).toBe(true);
    expect(manager.cacheSize).toBe(1);
  }, 20_000);

  it('retourne un résultat failed explicite pour des perçages impossibles', async () => {
    let sequence = 0;
    const manager = new JobManager({ id: () => `job-invalid-${++sequence}` });
    const accepted = manager.create(request('Boîtier aluminium 1×1×1 mm avec 4 trous M4'));
    const status = await terminal(manager, accepted.jobId);
    expect(status.status).toBe('failed');
    expect(status.result?.status).toBe('failed');
    expect(status.error?.code).toBe('CAD_HOLES_OUTSIDE_PLATE');
    expect(status.result?.artifacts).toEqual([]);
  }, 10_000);

  it('calcule une clé stable et sensible à l’IR', () => {
    const ir = planDeterministicPlate(PLATE_PROMPT)!;
    const key = generationCacheKey(request(), ir, 'jscad');
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(generationCacheKey(request(), ir, 'jscad')).toBe(key);
    expect(generationCacheKey(request(), { ...ir, width: ir.width + 1 }, 'jscad')).not.toBe(key);
  });
});
