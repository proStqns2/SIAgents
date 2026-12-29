import type { SyncOperation } from '@nexus-cad/unified-kernel';

export interface SyncFile {
  readonly mode: 'indexeddb' | 'memory';
  load(projectId: string): Promise<SyncOperation[]>;
  save(operation: SyncOperation): Promise<void>;
  remove(operationId: string): Promise<void>;
}

/** File de secours explicite pour les environnements sans IndexedDB (tests/SSR). */
export class MemorySyncFile implements SyncFile {
  readonly mode = 'memory' as const;
  private readonly operations = new Map<string, SyncOperation>();

  async load(projectId: string): Promise<SyncOperation[]> {
    return [...this.operations.values()].filter((operation) => operation.projectId === projectId);
  }

  async save(operation: SyncOperation): Promise<void> {
    this.operations.set(operation.operationId, structuredClone(operation));
  }

  async remove(operationId: string): Promise<void> {
    this.operations.delete(operationId);
  }
}

const DATABASE_NAME = 'nexus-cad-sync';
const STORE_NAME = 'operations';

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

/** Persistance locale des opérations, jamais des présence ou des secrets. */
export class IndexedDbSyncFile implements SyncFile {
  readonly mode = 'indexeddb' as const;
  private database: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (this.database) return this.database;
    this.database = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          const store = database.createObjectStore(STORE_NAME, { keyPath: 'operationId' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB unavailable'));
      request.onblocked = () => reject(new Error('IndexedDB upgrade blocked'));
    });
    return this.database;
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const database = await this.open();
    return database.transaction(STORE_NAME, mode).objectStore(STORE_NAME);
  }

  async load(projectId: string): Promise<SyncOperation[]> {
    const store = await this.store('readonly');
    const operations = await requestResult(store.getAll() as IDBRequest<SyncOperation[]>);
    return operations.filter((operation) => operation.projectId === projectId);
  }

  async save(operation: SyncOperation): Promise<void> {
    const store = await this.store('readwrite');
    await requestResult(store.put(operation));
  }

  async remove(operationId: string): Promise<void> {
    const store = await this.store('readwrite');
    await requestResult(store.delete(operationId));
  }
}
