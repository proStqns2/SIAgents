const DATABASE_NAME = 'siagents-mech-agent';
const STORE_NAME = 'binaries';
const DATABASE_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB n’est pas disponible dans cet environnement.'));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Ouverture IndexedDB impossible.'));
    request.onblocked = () => reject(new Error('IndexedDB est bloquée par un autre onglet.'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = operation(transaction.objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Accès IndexedDB impossible.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Transaction IndexedDB annulée.'));
    });
  } finally {
    database.close();
  }
}

export async function readBinaryCache(key: string): Promise<Uint8Array | null> {
  const value = await withStore<ArrayBuffer | Uint8Array | undefined>('readonly', (store) => store.get(key) as IDBRequest<ArrayBuffer | Uint8Array | undefined>);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return null;
}

export async function writeBinaryCache(key: string, value: Uint8Array): Promise<void> {
  // Copy into a standalone ArrayBuffer so structured clone never retains a
  // larger WASM/zip backing buffer.
  const copy = value.slice().buffer as ArrayBuffer;
  await withStore('readwrite', (store) => store.put(copy, key) as IDBRequest<IDBValidKey>);
}

/** Fetch an asset once, then reuse its bytes from IndexedDB on later workers. */
export async function loadBinaryAsset(url: string, key: string): Promise<{ bytes: Uint8Array; fromCache: boolean }> {
  try {
    const cached = await readBinaryCache(key);
    if (cached && cached.byteLength > 0) return { bytes: cached, fromCache: true };
  } catch (error) {
    // A browser can disable storage. Keep the render available, but make the
    // fallback visible instead of silently claiming that caching succeeded.
    console.warn('MechAgent : cache IndexedDB indisponible, rechargement des assets.', error instanceof Error ? error.message : '');
  }
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Asset OpenSCAD inaccessible (${response.status}) : ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.byteLength) throw new Error(`Asset OpenSCAD vide : ${url}`);
  try {
    await writeBinaryCache(key, bytes);
  } catch (error) {
    console.warn('MechAgent : écriture du cache IndexedDB impossible.', error instanceof Error ? error.message : '');
  }
  return { bytes, fromCache: false };
}
