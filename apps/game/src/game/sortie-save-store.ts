import type { SortieSave } from '@voxel-strike/contracts';

const DATABASE_NAME = 'voxel-strike';
const STORE_NAME = 'sorties';
const ACTIVE_KEY = 'active';
const RECORD_KIND = 'voxel-strike-local-save-v1';

interface LocalSaveRecord {
  readonly kind: typeof RECORD_KIND;
  readonly revision: string;
  readonly value: unknown;
}

export type LocalSaveRead = { readonly present: false } | { readonly present: true; readonly value: unknown };

function readRecord(value: unknown): LocalSaveRecord | undefined {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('kind' in value) ||
    value.kind !== RECORD_KIND ||
    !('revision' in value) ||
    typeof value.revision !== 'string' ||
    !('value' in value)
  )
    return undefined;
  return value as LocalSaveRecord;
}

export class SortieSaveConflictError extends Error {
  constructor() {
    super(
      'Local save changed in another tab. Export this sortie and open the game without a seed to continue the latest local save.',
    );
    this.name = 'SortieSaveConflictError';
  }
}

/** A single local autosave slot. Writes are serialized so a newer sortie cannot be replaced by an older queued save. */
export class SortieSaveStore {
  #database: Promise<IDBDatabase> | undefined;
  #writeQueue: Promise<void> = Promise.resolve();
  #closed = false;
  #revision: string | undefined;
  #expectedPresent = false;

  async load(): Promise<LocalSaveRead> {
    const stored = await this.#readStorage();
    this.#expectedPresent = stored.present;
    const record = stored.present ? readRecord(stored.value) : undefined;
    this.#revision = record?.revision;
    return stored.present ? { present: true, value: record ? record.value : stored.value } : stored;
  }

  /** Read the latest local record without changing this tab's write revision. */
  async peek(): Promise<LocalSaveRead> {
    const stored = await this.#readStorage();
    if (!stored.present) return stored;
    const record = readRecord(stored.value);
    return { present: true, value: record ? record.value : stored.value };
  }

  async #readStorage(): Promise<LocalSaveRead> {
    if (this.#closed) throw new Error('Local save store is closed.');
    await this.#writeQueue.catch(() => undefined);
    const database = await this.#open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(ACTIVE_KEY);
      const keyRequest = store.getKey(ACTIVE_KEY);
      transaction.oncomplete = () =>
        resolve(
          keyRequest.result === undefined ? { present: false } : { present: true, value: request.result },
        );
      request.onerror = () => reject(request.error ?? new Error('Unable to read local sortie save.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Local save read was aborted.'));
    });
  }

  save(value: SortieSave): Promise<void> {
    if (this.#closed) return Promise.reject(new Error('Local save store is closed.'));
    const snapshot = structuredClone(value);
    const write = this.#writeQueue
      .catch(() => undefined)
      .then(async () => {
        const database = await this.#open();
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction(STORE_NAME, 'readwrite');
          const store = transaction.objectStore(STORE_NAME);
          const request = store.get(ACTIVE_KEY);
          const keyRequest = store.getKey(ACTIVE_KEY);
          // getRandomValues is also available on local HTTP origins that are not
          // classified as secure contexts (for example a container service hostname).
          const revision = Array.from(crypto.getRandomValues(new Uint32Array(4)), (word) =>
            word.toString(16).padStart(8, '0'),
          ).join('');
          let writing = false;
          keyRequest.onsuccess = () => {
            // IndexedDB serializes read-write transactions across tabs, so the compare
            // and replacement are atomic even when multiple tabs share the save slot.
            if (
              (keyRequest.result !== undefined) !== this.#expectedPresent ||
              readRecord(request.result)?.revision !== this.#revision
            ) {
              reject(new SortieSaveConflictError());
              return;
            }
            writing = true;
            store.put({ kind: RECORD_KIND, revision, value: snapshot } satisfies LocalSaveRecord, ACTIVE_KEY);
          };
          transaction.oncomplete = () => {
            if (writing) {
              this.#expectedPresent = true;
              this.#revision = revision;
              resolve();
            }
          };
          transaction.onabort = () => reject(transaction.error ?? new Error('Local save write was aborted.'));
          transaction.onerror = () =>
            reject(transaction.error ?? new Error('Unable to write local sortie save.'));
        });
      });
    this.#writeQueue = write;
    return write;
  }

  close(): void {
    this.#closed = true;
    void this.#writeQueue
      .catch(() => undefined)
      .then(() => this.#database?.then((database) => database.close()))
      .catch(() => undefined);
  }

  #open(): Promise<IDBDatabase> {
    if (!this.#database) {
      this.#database = new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(DATABASE_NAME, 1);
        let blocked = false;
        open.onupgradeneeded = () => {
          if (!open.result.objectStoreNames.contains(STORE_NAME)) open.result.createObjectStore(STORE_NAME);
        };
        open.onsuccess = () => {
          const database = open.result;
          if (blocked) {
            database.close();
            return;
          }
          database.onversionchange = () => {
            database.close();
            this.#database = undefined;
          };
          resolve(database);
        };
        open.onerror = () => reject(open.error ?? new Error('Unable to open local save database.'));
        open.onblocked = () => {
          blocked = true;
          reject(new Error('Local save database is busy in another tab.'));
        };
      }).catch((error: unknown) => {
        this.#database = undefined;
        throw error;
      });
    }
    return this.#database;
  }
}
