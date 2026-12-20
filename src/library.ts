// The photo library, kept in this browser only (IndexedDB). Nothing here talks to a server.
// localStorage would hold only 2–3 photos (about 5 MB per site), so photos go to IndexedDB;
// localStorage keeps only small settings (see settings.ts).
//
// A session is one attempt at a composition: an optional reference photo (お手本) and the shots
// taken against it. The timeline lists sessions, newest first.

export interface Session {
  id: string;
  createdAt: number;
  updatedAt: number;
  referenceId: string | null;
  /** Oldest first */
  shotIds: string[];
  /** The shot picked with 確定 */
  chosenId: string | null;
}

export type PhotoKind = "reference" | "shot";

export interface PhotoRecord {
  id: string;
  sessionId: string;
  kind: PhotoKind;
  createdAt: number;
  width: number;
  height: number;
  /** JPEG */
  blob: Blob;
  /** Small JPEG for the stack, the timeline and slides far from the current one */
  thumb: Blob;
  source: "camera" | "upload";
}

export type NewPhoto = Pick<PhotoRecord, "width" | "height" | "blob" | "thumb" | "source">;

const DB_NAME = "pmconf2026";
const DB_VERSION = 1;
const SESSIONS = "sessions";
const PHOTOS = "photos";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSIONS)) {
        db.createObjectStore(SESSIONS, { keyPath: "id" }).createIndex("createdAt", "createdAt");
      }
      if (!db.objectStoreNames.contains(PHOTOS)) {
        db.createObjectStore(PHOTOS, { keyPath: "id" }).createIndex("sessionId", "sessionId");
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab upgraded the database: reopen next time
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("failed to open IndexedDB"));
    request.onblocked = () => reject(new Error("IndexedDB is blocked by another tab"));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("transaction failed"));
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("request failed"));
  });
}

function newId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// Asks the browser not to clear the library under storage pressure. Safari may still remove it
// after 7 days without a visit to the site, so photos to keep must be saved to the Photos app.
let persistAsked = false;
async function askToPersist(): Promise<void> {
  if (persistAsked) return;
  persistAsked = true;
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Not supported: nothing to do
  }
}

export async function listSessions(): Promise<Session[]> {
  const db = await openDb();
  const all = await result(db.transaction(SESSIONS).objectStore(SESSIONS).getAll());
  return (all as Session[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function getSession(id: string): Promise<Session | null> {
  const db = await openDb();
  const found = await result(db.transaction(SESSIONS).objectStore(SESSIONS).get(id));
  return (found as Session | undefined) ?? null;
}

export async function getPhoto(id: string): Promise<PhotoRecord | null> {
  const db = await openDb();
  const found = await result(db.transaction(PHOTOS).objectStore(PHOTOS).get(id));
  return (found as PhotoRecord | undefined) ?? null;
}

/** In the order of `ids`; missing ones are left out */
export async function getPhotos(ids: string[]): Promise<PhotoRecord[]> {
  const db = await openDb();
  const store = db.transaction(PHOTOS).objectStore(PHOTOS);
  const found = await Promise.all(ids.map((id) => result(store.get(id))));
  return (found as (PhotoRecord | undefined)[]).filter((p): p is PhotoRecord => p !== undefined);
}

/** A new session, with its reference photo if there is one */
export async function createSession(reference: NewPhoto | null): Promise<Session> {
  const db = await openDb();
  const now = Date.now();
  const session: Session = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    referenceId: null,
    shotIds: [],
    chosenId: null,
  };
  const tx = db.transaction([SESSIONS, PHOTOS], "readwrite");
  if (reference) {
    const photo: PhotoRecord = {
      ...reference,
      id: newId(),
      sessionId: session.id,
      kind: "reference",
      createdAt: now,
    };
    session.referenceId = photo.id;
    tx.objectStore(PHOTOS).put(photo);
  }
  tx.objectStore(SESSIONS).put(session);
  await done(tx);
  void askToPersist();
  return session;
}

export async function addShot(
  sessionId: string,
  shot: NewPhoto,
): Promise<{ session: Session; photo: PhotoRecord }> {
  const db = await openDb();
  const tx = db.transaction([SESSIONS, PHOTOS], "readwrite");
  const sessions = tx.objectStore(SESSIONS);
  const session = (await result(sessions.get(sessionId))) as Session | undefined;
  if (!session) {
    tx.abort();
    throw new Error("session not found");
  }
  const now = Date.now();
  const photo: PhotoRecord = {
    ...shot,
    id: newId(),
    sessionId,
    kind: "shot",
    createdAt: now,
  };
  const updated: Session = { ...session, shotIds: [...session.shotIds, photo.id], updatedAt: now };
  tx.objectStore(PHOTOS).put(photo);
  sessions.put(updated);
  await done(tx);
  void askToPersist();
  return { session: updated, photo };
}

export async function setChosen(sessionId: string, shotId: string): Promise<Session> {
  const db = await openDb();
  const tx = db.transaction(SESSIONS, "readwrite");
  const store = tx.objectStore(SESSIONS);
  const session = (await result(store.get(sessionId))) as Session | undefined;
  if (!session) {
    tx.abort();
    throw new Error("session not found");
  }
  const updated: Session = { ...session, chosenId: shotId, updatedAt: Date.now() };
  store.put(updated);
  await done(tx);
  return updated;
}

/** Removes the session and all of its photos */
export async function deleteSession(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([SESSIONS, PHOTOS], "readwrite");
  const photos = tx.objectStore(PHOTOS);
  const keys = await result(photos.index("sessionId").getAllKeys(id));
  for (const key of keys) photos.delete(key);
  tx.objectStore(SESSIONS).delete(id);
  await done(tx);
}
