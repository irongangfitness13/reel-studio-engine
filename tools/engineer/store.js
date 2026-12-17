// The phone's own copy of each session: the session record (typed values, landmark file, reads) and the clip Blobs.
// IndexedDB `igt-engineer`, version 1. `sessions` is keyed by the session's `id`; `videos` holds one Blob per key,
// the first clip under the session id and a second clip under `id + ':' + clipId`. indexedDB is only touched inside
// the functions, never at load. Not tested in Node.
const DB = 'igt-engineer', VERSION = 1;
let opened = null;

export function openStore() {
  if (opened) return opened;
  opened = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos');
    };
    req.onsuccess = () => {
      // Ask once that the browser keep this store under storage pressure (a filmed set is in no other place). The
      // answer changes nothing here, so it is not read.
      try { globalThis.navigator?.storage?.persist?.()?.catch?.(() => {}); } catch { /* not offered */ }
      resolve(req.result);
    };
    req.onerror = () => { opened = null; reject(req.error); };
  });
  return opened;
}

const ask = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

export async function putSession(session) {
  const db = await openStore();
  await ask(db.transaction('sessions', 'readwrite').objectStore('sessions').put(session));
}

export async function getSession(id) {
  const db = await openStore();
  return (await ask(db.transaction('sessions').objectStore('sessions').get(id))) ?? null;
}

export async function allSessions() {
  const db = await openStore();
  const all = await ask(db.transaction('sessions').objectStore('sessions').getAll());
  return all.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

// Removes the session and every clip Blob it owns (its id, and `id:` plus a clip id).
export async function deleteSession(id) {
  const db = await openStore();
  const tx = db.transaction(['sessions', 'videos'], 'readwrite');
  tx.objectStore('sessions').delete(id);
  tx.objectStore('videos').delete(id);
  tx.objectStore('videos').delete(IDBKeyRange.bound(id + ':', id + ':' + String.fromCharCode(0xffff)));
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
}

export async function putVideo(id, blob) {
  const db = await openStore();
  await ask(db.transaction('videos', 'readwrite').objectStore('videos').put(blob, id));
}

export async function getVideo(id) {
  const db = await openStore();
  return (await ask(db.transaction('videos').objectStore('videos').get(id))) ?? null;
}
