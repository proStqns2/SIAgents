import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SyncBatch, SyncOperation } from '@nexus-cad/unified-kernel';
import { MemorySyncFile, SyncEngine, type SyncEngineOptions } from '../src/index.js';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const engines: SyncEngine[] = [];

function input(index: number, snapshot: unknown = { index }) {
  return {
    baseRevision: index,
    revision: index + 1,
    kind: 'snapshot.replace' as const,
    snapshot: snapshot as SyncOperation['snapshot'],
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
  };
}

function makeEngine(overrides: Partial<SyncEngineOptions> = {}): SyncEngine {
  const engine = new SyncEngine({
    projectId: PROJECT,
    memberId: MEMBER,
    transport: {
      push: vi.fn(async (batch: SyncBatch) => ({
        projectId: batch.projectId,
        revision: batch.operations.at(-1)?.revision ?? 0,
        acknowledged: batch.operations.map((operation) => operation.operationId),
      })),
    },
    file: new MemorySyncFile(),
    isOnline: () => false,
    ...overrides,
  });
  engines.push(engine);
  return engine;
}

afterEach(() => {
  engines.splice(0).forEach((engine) => engine.close());
  vi.restoreAllMocks();
});

describe('SyncEngine', () => {
  it('coalesce les snapshots non envoyés en conservant l’identifiant idempotent', async () => {
    const engine = makeEngine();
    await engine.start();
    const first = await engine.enqueue(input(0, { value: 'first' }));
    const second = await engine.enqueue({
      ...input(1, { value: 'latest' }),
      createdAt: new Date(Date.parse(first.createdAt) + 100).toISOString(),
    });
    expect(second.operationId).toBe(first.operationId);
    expect(engine.getStatus().pendingCount).toBe(1);
    expect(engine.getSnapshot()).toEqual({ value: 'latest' });
  });

  it('conserve cinq actions hors-ligne sans doublon puis les acquitte une seule fois', async () => {
    const push = vi.fn(async (batch: SyncBatch) => ({
      projectId: batch.projectId,
      revision: batch.operations.at(-1)?.revision ?? 0,
      acknowledged: batch.operations.map((operation) => operation.operationId),
    }));
    const file = new MemorySyncFile();
    const engine = makeEngine({ transport: { push }, file });
    await engine.start();
    for (let index = 0; index < 5; index += 1) await engine.enqueue(input(index));
    expect(engine.getStatus().pendingCount).toBe(5);
    expect(push).not.toHaveBeenCalled();
    expect(await file.load(PROJECT)).toHaveLength(5);

    engine.setOnline(true);
    await engine.flush();
    await vi.waitFor(() => expect(engine.getStatus().state).toBe('synced'));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0]?.[0].operations).toHaveLength(5);
    expect(await file.load(PROJECT)).toHaveLength(0);
    await engine.flush();
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('découpe les lots à 50 opérations maximum', async () => {
    const sizes: number[] = [];
    const engine = makeEngine({
      transport: {
        push: vi.fn(async (batch: SyncBatch) => {
          sizes.push(batch.operations.length);
          return {
            projectId: batch.projectId,
            revision: batch.operations.at(-1)?.revision ?? 0,
            acknowledged: batch.operations.map((operation) => operation.operationId),
          };
        }),
      },
    });
    await engine.start();
    for (let index = 0; index < 55; index += 1) await engine.enqueue(input(index));
    engine.setOnline(true);
    await vi.waitFor(() => expect(engine.getStatus().state).toBe('synced'), { timeout: 2_000 });
    expect(sizes).toEqual([50, 5]);
  });

  it('conserve la file après une erreur et retry sans dupliquer', async () => {
    const push = vi.fn()
      .mockRejectedValueOnce(new Error('réseau indisponible'))
      .mockImplementationOnce(async (batch: SyncBatch) => ({
        projectId: batch.projectId,
        revision: batch.operations.at(-1)?.revision ?? 0,
        acknowledged: batch.operations.map((operation) => operation.operationId),
      }));
    const engine = makeEngine({ transport: { push }, isOnline: () => true });
    await engine.start();
    await engine.enqueue(input(0));
    await engine.flush();
    expect(engine.getStatus().state).toBe('error');
    expect(engine.getStatus().pendingCount).toBe(1);
    await engine.flush();
    await vi.waitFor(() => expect(engine.getStatus().state).toBe('synced'));
    expect(push).toHaveBeenCalledTimes(2);
    expect(engine.getStatus().pendingCount).toBe(0);
  });

  it('enregistre un rollback comme une opération distincte et validée', async () => {
    const engine = makeEngine();
    await engine.start();
    const original = await engine.enqueue(input(0, { revision: 1 }));
    const rollback = await engine.rollback({
      baseRevision: 1,
      revision: 2,
      snapshot: { revision: 1 },
      // Même horodatage que le snapshot initial : aucun coalescing ne doit
      // effacer l’opération que le rollback doit restaurer.
      createdAt: original.createdAt,
      coalesce: true,
    });
    expect(rollback.kind).toBe('snapshot.rollback');
    expect(rollback.snapshot).toEqual({ revision: 1 });
    expect(rollback.operationId).not.toBe(original.operationId);
    expect(engine.getStatus().pendingCount).toBe(2);
  });
});
