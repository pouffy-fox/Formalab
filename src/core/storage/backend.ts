/**
 * Abstraction de stockage clé/valeur par « magasin ». L'application utilise
 * IndexedDB ; les tests utilisent la version en mémoire. Une future
 * synchronisation (Google Drive…) pourra s'appuyer sur la même interface.
 */
export interface StorageBackend {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  put<T>(store: StoreName, key: string, value: T): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
}

export type StoreName = 'projects' | 'settings' | 'meta';
const STORES: StoreName[] = ['projects', 'settings', 'meta'];

export class MemoryBackend implements StorageBackend {
  private data = new Map<string, Map<string, unknown>>();
  private s(store: StoreName) {
    if (!this.data.has(store)) this.data.set(store, new Map());
    return this.data.get(store)!;
  }
  async get<T>(store: StoreName, key: string) {
    const v = this.s(store).get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async getAll<T>(store: StoreName) {
    return Array.from(this.s(store).values()).map((v) => structuredClone(v) as T);
  }
  async put<T>(store: StoreName, key: string, value: T) {
    this.s(store).set(key, structuredClone(value));
  }
  async delete(store: StoreName, key: string) {
    this.s(store).delete(key);
  }
}

const DB_NAME = 'formalab3d';
/**
 * Version du schéma IndexedDB. Ne JAMAIS supprimer de magasin dans onupgradeneeded :
 * une mise à jour de l'application ne doit pas effacer les projets.
 */
const DB_VERSION = 1;

export class IndexedDBBackend implements StorageBackend {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB n’est pas disponible dans ce navigateur (navigation privée ?).'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close(); // laisse une nouvelle version de l'appli mettre à jour le schéma
        resolve(db);
      };
      req.onerror = () => reject(req.error ?? new Error('Ouverture de la base impossible.'));
      req.onblocked = () => reject(new Error('La base est bloquée par un autre onglet FormaLab. Ferme-le puis recharge.'));
    });
    this.dbPromise.catch(() => { this.dbPromise = null; });
    return this.dbPromise;
  }

  private async tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req.result as T);
      t.onerror = () => reject(t.error ?? req.error);
      t.onabort = () => reject(t.error ?? new Error('Transaction annulée (espace disque insuffisant ?).'));
    });
  }

  get<T>(store: StoreName, key: string) {
    return this.tx<T | undefined>(store, 'readonly', (s) => s.get(key));
  }
  getAll<T>(store: StoreName) {
    return this.tx<T[]>(store, 'readonly', (s) => s.getAll());
  }
  async put<T>(store: StoreName, key: string, value: T) {
    await this.tx(store, 'readwrite', (s) => s.put(value, key));
  }
  async delete(store: StoreName, key: string) {
    await this.tx(store, 'readwrite', (s) => s.delete(key));
  }
}

/** Demande au navigateur de ne pas effacer les données en cas de manque d'espace. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
