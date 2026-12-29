import {
  PresenceSchema,
  SyncAckSchema,
  SyncBatchSchema,
  SyncOperationSchema,
  type Presence,
  type SyncAck,
  type SyncBatch,
  type SyncOperation,
} from '@nexus-cad/unified-kernel';
import { IndexedDbSyncFile, MemorySyncFile, type SyncFile } from './storage.js';

export type SyncState = 'idle' | 'offline' | 'pending' | 'syncing' | 'synced' | 'error';

export interface SyncStatus {
  state: SyncState;
  pendingCount: number;
  revision: number;
  presenceCount: number;
  error: string | null;
  storage: SyncFile['mode'];
}

export interface SyncTransport {
  push(batch: SyncBatch): Promise<SyncAck>;
}

export interface SnapshotOperationInput {
  baseRevision: number;
  revision: number;
  kind: SyncOperation['kind'];
  snapshot: SyncOperation['snapshot'];
  createdAt?: string;
  /** False pour les commits CAO discrets ; true pour les gestes continus. */
  coalesce?: boolean;
}

export interface SyncEngineOptions {
  projectId: string;
  memberId: string;
  transport: SyncTransport;
  file?: SyncFile;
  coalesceMs?: number;
  batchSize?: number;
  isOnline?: () => boolean;
  onStatus?: (status: SyncStatus) => void;
  onSnapshot?: (snapshot: SyncOperation['snapshot'] | null) => void;
  now?: () => Date;
  randomId?: () => string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Erreur de synchronisation inconnue';
}

function defaultRandomId(): string {
  if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
    throw new Error('crypto.randomUUID est requis pour créer une opération idempotente');
  }
  return crypto.randomUUID();
}

/**
 * File de snapshots optimistes. Une opération n'est jamais supprimée sans
 * accusé explicite ; les présences restent uniquement dans BroadcastChannel.
 */
export class SyncEngine {
  readonly projectId: string;
  readonly memberId: string;
  private readonly transport: SyncTransport;
  private readonly file: SyncFile;
  private readonly coalesceMs: number;
  private readonly batchSize: number;
  private readonly onlineCheck: () => boolean;
  private onlineOverride: boolean | null = null;
  private readonly onStatus?: (status: SyncStatus) => void;
  private readonly onSnapshot?: (snapshot: SyncOperation['snapshot'] | null) => void;
  private readonly now: () => Date;
  private readonly randomId: () => string;
  private queue: SyncOperation[] = [];
  private inFlight = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private flushing: Promise<void> | null = null;
  private channel: BroadcastChannel | null = null;
  private presence = new Map<string, Presence>();
  private state: SyncState = 'idle';
  private revision = 0;
  private error: string | null = null;
  private attempts = 0;
  private started = false;
  private lastSnapshot: SyncOperation['snapshot'] | null = null;
  private readonly listeners = new Set<(status: SyncStatus) => void>();

  constructor(options: SyncEngineOptions) {
    this.projectId = options.projectId;
    this.memberId = options.memberId;
    this.transport = options.transport;
    this.file = options.file ?? (typeof indexedDB === 'undefined' ? new MemorySyncFile() : new IndexedDbSyncFile());
    this.coalesceMs = options.coalesceMs ?? 450;
    this.batchSize = Math.min(50, Math.max(1, options.batchSize ?? 50));
    this.onlineCheck = options.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine);
    this.onStatus = options.onStatus;
    this.onSnapshot = options.onSnapshot;
    this.now = options.now ?? (() => new Date());
    this.randomId = options.randomId ?? defaultRandomId;
    if (this.coalesceMs < 250 || this.coalesceMs > 600) {
      throw new Error('Le coalescing doit rester entre 250 et 600 ms');
    }
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    try {
      const stored = await this.file.load(this.projectId);
      this.queue = stored.map((operation) => SyncOperationSchema.parse(operation));
      this.queue.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      this.revision = this.queue.reduce((maximum, operation) => Math.max(maximum, operation.revision), 0);
      this.lastSnapshot = this.queue.at(-1)?.snapshot ?? null;
      this.startPresence();
      this.publishStatus();
      this.onSnapshot?.(this.lastSnapshot);
      if (this.queue.length > 0) await this.flush();
    } catch (error) {
      this.error = errorMessage(error);
      this.state = 'error';
      this.publishStatus();
    }
  }

  async enqueue(input: SnapshotOperationInput): Promise<SyncOperation> {
    const { coalesce = true, ...operationInput } = input;
    const createdAt = operationInput.createdAt ?? this.now().toISOString();
    const candidate = SyncOperationSchema.parse({
      ...operationInput,
      operationId: this.randomId(),
      projectId: this.projectId,
      memberId: this.memberId,
      createdAt,
    });
    const timestamp = Date.parse(createdAt);
    const coalescible = coalesce ? this.queue.find((operation) => {
      const existingTime = Date.parse(operation.createdAt);
      return !this.inFlight.has(operation.operationId)
        && this.state !== 'error'
        && timestamp - existingTime >= 0
        && timestamp - existingTime <= this.coalesceMs;
    }) : undefined;
    const operation = coalescible
      ? SyncOperationSchema.parse({ ...candidate, operationId: coalescible.operationId })
      : candidate;
    const index = coalescible
      ? this.queue.findIndex((item) => item.operationId === coalescible.operationId)
      : -1;
    if (index >= 0) this.queue[index] = operation;
    else this.queue.push(operation);
    this.queue.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    this.lastSnapshot = operation.snapshot;
    this.revision = Math.max(this.revision, operation.revision);
    this.error = null;
    this.attempts = 0;
    await this.file.save(operation);
    this.onSnapshot?.(operation.snapshot);
    this.state = this.online() ? 'pending' : 'offline';
    this.publishStatus();
    this.schedule(this.coalesceMs);
    return operation;
  }

  /** Force l'envoi après pointerup, sans attendre la fenêtre de coalescing. */
  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = this.flushInternal().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async flushInternal(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.online()) {
      this.state = 'offline';
      this.publishStatus();
      return;
    }
    if (this.queue.length === 0) {
      this.state = 'synced';
      this.error = null;
      this.publishStatus();
      return;
    }
    const batchOperations = this.queue.slice(0, this.batchSize);
    batchOperations.forEach((operation) => this.inFlight.add(operation.operationId));
    this.state = 'syncing';
    this.error = null;
    this.publishStatus();
    try {
      const batch = SyncBatchSchema.parse({
        projectId: this.projectId,
        memberId: this.memberId,
        operations: batchOperations,
      });
      const acknowledgement = SyncAckSchema.parse(await this.transport.push(batch));
      if (acknowledgement.projectId !== this.projectId) {
        throw new Error('Accusé de réception pour un autre projet');
      }
      const acknowledged = new Set(acknowledgement.acknowledged);
      for (const operation of batchOperations) {
        if (!acknowledged.has(operation.operationId)) continue;
        this.queue = this.queue.filter((item) => item.operationId !== operation.operationId);
        await this.file.remove(operation.operationId);
      }
      this.revision = Math.max(this.revision, acknowledgement.revision);
      this.attempts = 0;
      if (acknowledged.size !== batchOperations.length) {
        throw new Error('Accusé de réception incomplet : les opérations restent en file');
      }
      this.error = null;
      this.state = this.queue.length > 0 ? 'pending' : 'synced';
      this.publishStatus();
      if (this.queue.length > 0) this.schedule(0);
    } catch (error) {
      this.error = errorMessage(error);
      this.state = 'error';
      this.attempts += 1;
      this.publishStatus();
      const delay = Math.min(8_000, 250 * 2 ** Math.max(0, this.attempts - 1));
      this.schedule(delay);
    } finally {
      batchOperations.forEach((operation) => this.inFlight.delete(operation.operationId));
    }
  }

  private online(): boolean {
    return this.onlineOverride ?? this.onlineCheck();
  }

  setOnline(online: boolean): void {
    this.onlineOverride = online;
    if (!online) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.state = 'offline';
      this.error = null;
      this.publishStatus();
      this.sendPresence('offline');
      return;
    }
    this.state = this.queue.length > 0 ? 'pending' : 'synced';
    this.error = null;
    this.publishStatus();
    this.sendPresence('online');
    if (this.queue.length > 0) void this.flush();
  }

  async rollback(input: Omit<SnapshotOperationInput, 'kind'>): Promise<SyncOperation> {
    // Un rollback est une transaction distincte : il ne remplace jamais le
    // snapshot que l’on veut précisément restaurer.
    return this.enqueue({ ...input, kind: 'snapshot.rollback', coalesce: false });
  }

  getSnapshot(): SyncOperation['snapshot'] | null {
    return this.queue.at(-1)?.snapshot ?? this.lastSnapshot;
  }

  subscribe(listener: (status: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => this.listeners.delete(listener);
  }

  getStatus(): SyncStatus {
    return {
      state: this.state,
      pendingCount: this.queue.length,
      revision: this.revision,
      presenceCount: this.presence.size,
      error: this.error,
      storage: this.file.mode,
    };
  }

  getPresence(): Presence[] {
    return [...this.presence.values()];
  }

  close(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.timer = null;
    this.heartbeat = null;
    this.sendPresence('offline');
    this.channel?.close();
    this.channel = null;
    this.started = false;
  }

  private schedule(delay: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delay);
  }

  private publishStatus(): void {
    const status = this.getStatus();
    this.onStatus?.(status);
    this.listeners.forEach((listener) => listener(status));
  }

  private startPresence(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(`nexus-presence:${this.projectId}`);
    this.channel.onmessage = (event: MessageEvent<unknown>) => {
      const parsed = PresenceSchema.safeParse(event.data);
      if (!parsed.success || parsed.data.memberId === this.memberId) return;
      if (parsed.data.state === 'offline') this.presence.delete(parsed.data.memberId);
      else this.presence.set(parsed.data.memberId, parsed.data);
      this.publishStatus();
    };
    this.sendPresence('online');
    this.heartbeat = setInterval(() => this.sendPresence('online'), 5_000);
  }

  private sendPresence(state: Presence['state']): void {
    if (!this.channel) return;
    const presence = PresenceSchema.parse({
      type: 'presence',
      projectId: this.projectId,
      memberId: this.memberId,
      state,
      sentAt: this.now().toISOString(),
    });
    this.channel.postMessage(presence);
  }
}

export function createHttpSyncTransport(options: {
  endpoint?: string;
  fetchImpl?: typeof fetch;
  getAccessToken?: () => string | null | Promise<string | null>;
} = {}): SyncTransport {
  const endpoint = options.endpoint ?? '/api/sync/operations';
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    async push(batch: SyncBatch): Promise<SyncAck> {
      const validated = SyncBatchSchema.parse(batch);
      const token = await options.getAccessToken?.();
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(validated),
      });
      if (!response.ok) throw new Error(`Synchronisation HTTP ${response.status}`);
      return SyncAckSchema.parse(await response.json());
    },
  };
}
