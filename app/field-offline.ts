'use client';
// Offline működés a telefonon: ha nincs kapcsolat a szerverrel, a rögzítések, műveletek, üzenetek és fotók a
// telefon saját tárhelyén (IndexedDB) várnak, és a kapcsolat helyreálltakor sorrendben elküldjük őket.
// A szerver a telefon által adott azonosítók alapján (clientId, opId) az újraküldést nem rögzíti kétszer.

export type QueuedOp =
  | { id: string; type: 'create'; kind: string; data: Record<string, unknown>; at: string }
  | { id: string; type: 'act'; itemId: string; action: Record<string, unknown>; at: string }
  /** raktári mozgás (a művelet-azonosító miatt az újraküldés csak egyszer könyvelődik) */
  | { id: string; type: 'wms'; body: Record<string, unknown>; at: string };
type Store = 'ops' | 'blobs' | 'keys';

let dbp: Promise<IDBDatabase> | null = null;
function db() {
  return (dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('hd-terepi', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('ops', { keyPath: 'id' });
      r.result.createObjectStore('blobs');
      r.result.createObjectStore('keys');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}
async function tx<T>(store: Store, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = f(t.objectStore(store));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
  });
}

/** Hálózati (nem a szerver által elutasított) hiba-e: ilyenkor sorba tesszük és később újrapróbáljuk. */
export class OfflineError extends Error {}
export async function online(url: string, init?: RequestInit) {
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch {
    throw new OfflineError('Nincs kapcsolat a szerverrel.');
  }
  if ([502, 503, 504].includes(r.status)) throw new OfflineError('A szerver most nem érhető el.');
  // túlterhelés, szerverhiba: a tétel a telefonon marad és később újra próbáljuk (nem vész el);
  // a küldés azonosítóval megy (clientId / opId), így az ismétlés nem duplikál
  if ([408, 429, 500].includes(r.status)) throw new OfflineError('A szerver most nem tudta feldolgozni; később újrapróbáljuk.');
  return r;
}
/** A háttérben küldött sor: lejárt belépésnél (401) se dobjuk el a tételt – újrabelépés után elmegy. */
async function queued(url: string, init?: RequestInit) {
  const r = await online(url, init);
  if (r.status === 401) throw new OfflineError('Újra be kell jelentkezni; a rögzített tételek a telefonon várnak.');
  return r;
}

// ---- állapot a felületnek (hány tétel vár) ----
type Status = { pending: number; syncing: boolean; offline: boolean; error: string };
let status: Status = { pending: 0, syncing: false, offline: false, error: '' };
const subs = new Set<(s: Status) => void>();
const emit = (patch: Partial<Status>) => {
  status = { ...status, ...patch };
  subs.forEach(f => f(status));
};
export function subscribe(f: (s: Status) => void) {
  subs.add(f);
  f(status);
  return () => void subs.delete(f);
}
export const markOffline = (offline: boolean) => status.offline !== offline && emit({ offline });

export async function pendingOps(): Promise<QueuedOp[]> {
  const all = await tx<QueuedOp[]>('ops', 'readonly', s => s.getAll() as IDBRequest<QueuedOp[]>);
  return all.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}
export async function enqueue(op: QueuedOp) {
  await tx('ops', 'readwrite', s => s.put(op));
  emit({ pending: (await pendingOps()).length, offline: true });
}
/** Kapcsolat nélkül készült fotó: helyben tároljuk, ideiglenes kulccsal. */
export async function storeBlob(blob: Blob) {
  const key = 'pending:' + crypto.randomUUID();
  await tx('blobs', 'readwrite', s => s.put(blob, key));
  return key;
}

let running: Promise<void> | null = null;
/** A várakozó műveletek elküldése sorrendben; hálózati hibánál megáll és később újrapróbálja. */
export function sync(upload: (b: Blob) => Promise<string>): Promise<void> {
  return (running ??= (async () => {
    try {
      let ops = await pendingOps();
      emit({ pending: ops.length });
      if (!ops.length) return;
      emit({ syncing: true, error: '' });
      for (const op of ops) {
        try {
          if (op.type === 'wms') {
            const r = await queued('/api/wms', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(op.body),
            });
            if (!r.ok) {
              const j = (await r.json().catch(() => ({}))) as { error?: string };
              emit({ error: 'Raktári mozgás nem könyvelhető: ' + (j.error ?? r.status) });
            }
          } else if (op.type === 'create') {
            const photos = (op.data.photos as { key: string; at: string }[] | undefined) ?? [];
            const real: { key: string; at: string }[] = [];
            for (const p of photos) {
              if (!p.key.startsWith('pending:')) {
                real.push(p);
                continue;
              }
              // egyszer feltöltött fotót nem töltünk fel újra
              let key = await tx<string | undefined>(
                'keys',
                'readonly',
                s => s.get(p.key) as IDBRequest<string | undefined>,
              );
              if (!key) {
                const blob = await tx<Blob | undefined>(
                  'blobs',
                  'readonly',
                  s => s.get(p.key) as IDBRequest<Blob | undefined>,
                );
                if (!blob) continue;
                key = await upload(blob);
                await tx('keys', 'readwrite', s => s.put(key!, p.key));
              }
              real.push({ ...p, key });
            }
            const r = await queued('/api/field', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ kind: op.kind, data: { ...op.data, photos: real }, clientId: op.id }),
            });
            if (!r.ok) {
              const j = (await r.json().catch(() => ({}))) as { error?: string };
              emit({ error: 'Nem küldhető el (' + op.kind + '): ' + (j.error ?? r.status) });
            }
            for (const p of photos)
              if (p.key.startsWith('pending:')) await tx('blobs', 'readwrite', s => s.delete(p.key));
          } else {
            // helyben tárolt fotó hozzáadása egy meglévő tételhez: előbb a fotót töltjük fel
            const photo = (op.action as { photo?: { key: string; at: string } }).photo;
            if (photo?.key.startsWith('pending:')) {
              let key = await tx<string | undefined>(
                'keys',
                'readonly',
                s => s.get(photo.key) as IDBRequest<string | undefined>,
              );
              if (!key) {
                const blob = await tx<Blob | undefined>(
                  'blobs',
                  'readonly',
                  s => s.get(photo.key) as IDBRequest<Blob | undefined>,
                );
                if (blob) {
                  key = await upload(blob);
                  await tx('keys', 'readwrite', s => s.put(key!, photo.key));
                }
              }
              if (key) op.action = { ...op.action, photo: { ...photo, key } };
            }
            const r = await queued('/api/field', {
              method: 'PATCH',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ id: op.itemId, action: op.action, opId: op.id }),
            });
            if (!r.ok) {
              const j = (await r.json().catch(() => ({}))) as { error?: string };
              emit({ error: 'Egy művelet nem küldhető el: ' + (j.error ?? r.status) });
            }
          }
          // sikeres vagy a szerver által elutasított (pl. hibás adat) művelet: kikerül a sorból
          await tx('ops', 'readwrite', s => s.delete(op.id));
          ops = ops.filter(o => o.id !== op.id);
          emit({ pending: ops.length });
        } catch (e) {
          if (e instanceof OfflineError) {
            emit({ offline: true });
            return;
          }
          throw e;
        }
      }
      emit({ offline: false });
    } finally {
      emit({ syncing: false });
      running = null;
    }
  })());
}

// ---- törzsadatok és listák helyi másolata (újranyitáskor kapcsolat nélkül is legyen mit mutatni) ----
export function cacheSet(key: string, value: unknown) {
  try {
    localStorage.setItem('hd-terepi:' + key, JSON.stringify({ at: Date.now(), value }));
  } catch {
    // tele van vagy tiltott: nem baj, csak nem lesz helyi másolat
  }
}
export function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem('hd-terepi:' + key);
    return raw ? (JSON.parse(raw).value as T) : null;
  } catch {
    return null;
  }
}
