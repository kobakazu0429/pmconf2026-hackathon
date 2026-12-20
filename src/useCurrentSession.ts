import { useCallback, useEffect, useRef, useState } from "react";
import {
  addShot as storeShot,
  createSession,
  deleteSession,
  getPhoto,
  getPhotos,
  getSession,
  type NewPhoto,
  type PhotoRecord,
  type Session,
} from "./library";
import { loadSettings, saveSettings } from "./settings";

// Cards on the stack in the viewfinder
const STACK_CARDS = 3;

export interface CurrentSession {
  /** False until the library has been read after the page loaded */
  loaded: boolean;
  session: Session | null;
  reference: PhotoRecord | null;
  /** The latest shots, newest first */
  recent: PhotoRecord[];
}

const EMPTY: CurrentSession = { loaded: true, session: null, reference: null, recent: [] };

async function read(id: string | null): Promise<CurrentSession> {
  if (!id) return EMPTY;
  const session = await getSession(id);
  if (!session) return EMPTY;
  const reference = session.referenceId ? await getPhoto(session.referenceId) : null;
  const recent = (await getPhotos(session.shotIds.slice(-STACK_CARDS))).reverse();
  return { loaded: true, session, reference, recent };
}

// The session the camera adds to: its お手本 and the latest shots. Kept across reloads.
export function useCurrentSession() {
  const [state, setState] = useState<CurrentSession>({ ...EMPTY, loaded: false });
  const current = useRef<CurrentSession>(state);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const commit = useCallback((next: CurrentSession) => {
    current.current = next;
    setState(next);
    saveSettings({ sessionId: next.session?.id ?? null });
  }, []);

  // One change at a time, in order: two quick shots must not start two sessions
  const run = useCallback(<T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(job, job);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  // A session that never got a shot is dropped when it is replaced, so the timeline stays tidy
  const dropIfEmpty = useCallback(async (keep?: string) => {
    const old = current.current.session;
    if (old && old.shotIds.length === 0 && old.id !== keep) await deleteSession(old.id);
  }, []);

  const reload = useCallback(
    () =>
      run(async () => {
        try {
          commit(await read(current.current.session?.id ?? loadSettings().sessionId));
        } catch (error) {
          console.error("Could not read the saved photos", error);
          commit(EMPTY);
        }
      }),
    [run, commit],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  /** A new お手本 starts a new session */
  const setReference = useCallback(
    (photo: NewPhoto) =>
      run(async () => {
        await dropIfEmpty();
        const session = await createSession(photo);
        const reference = session.referenceId ? await getPhoto(session.referenceId) : null;
        commit({ loaded: true, session, reference, recent: [] });
      }),
    [run, commit, dropIfEmpty],
  );

  /** Shots after this go to a new session without an お手本 */
  const clearReference = useCallback(
    () =>
      run(async () => {
        await dropIfEmpty();
        commit(EMPTY);
      }),
    [run, commit, dropIfEmpty],
  );

  /** A new session with the お手本 of an earlier one (from the timeline) */
  const reuseReference = useCallback(
    (sessionId: string) =>
      run(async () => {
        const source = await getSession(sessionId);
        const reference = source?.referenceId ? await getPhoto(source.referenceId) : null;
        if (!reference) return false;
        await dropIfEmpty();
        const { width, height, blob, thumb, source: from } = reference;
        const session = await createSession({ width, height, blob, thumb, source: from });
        const copy = session.referenceId ? await getPhoto(session.referenceId) : null;
        commit({ loaded: true, session, reference: copy, recent: [] });
        return true;
      }),
    [run, commit, dropIfEmpty],
  );

  const addShot = useCallback(
    (photo: NewPhoto) =>
      run(async () => {
        const session = current.current.session ?? (await createSession(null));
        const stored = await storeShot(session.id, photo);
        const before = current.current.session?.id === session.id ? current.current : EMPTY;
        commit({
          loaded: true,
          session: stored.session,
          reference: before.reference,
          recent: [stored.photo, ...before.recent].slice(0, STACK_CARDS),
        });
        return stored.photo;
      }),
    [run, commit],
  );

  return { ...state, reload, setReference, clearReference, reuseReference, addShot };
}

export type CurrentSessionApi = ReturnType<typeof useCurrentSession>;
