import { useCallback, useSyncExternalStore } from "react";

/** A set of strings persisted in localStorage and shared by every subscriber. */
interface Store {
  storageKey: string;
  listeners: Set<() => void>;
  cache: Set<string> | null;
}

type SetStorage = Pick<Storage, "getItem" | "setItem">;

const stores = new Map<string, Store>();
const EMPTY: ReadonlySet<string> = new Set<string>();

function getStore(storageKey: string): Store {
  let store = stores.get(storageKey);
  if (!store) {
    store = { storageKey, listeners: new Set(), cache: null };
    stores.set(storageKey, store);
  }
  return store;
}

export function readStringSet(
  storageKey: string,
  storage?: Pick<SetStorage, "getItem">,
): Set<string> {
  try {
    const raw = (storage ?? localStorage).getItem(storageKey);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
}

export function writeStringSet(
  storageKey: string,
  values: ReadonlySet<string>,
  storage?: Pick<SetStorage, "setItem">,
): void {
  try {
    (storage ?? localStorage).setItem(storageKey, JSON.stringify([...values]));
  } catch {
    // ignore quota / privacy errors
  }
}

function getSnapshot(store: Store): Set<string> {
  if (store.cache === null) store.cache = readStringSet(store.storageKey);
  return store.cache;
}

function commit(store: Store, next: Set<string>): void {
  store.cache = next;
  writeStringSet(store.storageKey, next);
  for (const listener of store.listeners) listener();
}

function subscribe(store: Store, cb: () => void): () => void {
  store.listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === store.storageKey) {
      store.cache = readStringSet(store.storageKey);
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    store.listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Drops `values` from the stored set; returns how many were present. */
export function removeFromStringSet(
  storageKey: string,
  values: Iterable<string>,
): number {
  const store = getStore(storageKey);
  const next = new Set(getSnapshot(store));
  let removed = 0;
  for (const value of values) if (next.delete(value)) removed++;
  if (removed > 0) commit(store, next);
  return removed;
}

export interface StringSetHandle {
  values: ReadonlySet<string>;
  has: (value: string) => boolean;
  toggle: (value: string) => void;
}

export function useStringSet(storageKey: string): StringSetHandle {
  const store = getStore(storageKey);

  const values = useSyncExternalStore(
    (cb) => subscribe(store, cb),
    () => getSnapshot(store),
    () => EMPTY as Set<string>,
  );

  const toggle = useCallback(
    (value: string) => {
      const next = new Set(getSnapshot(store));
      if (!next.delete(value)) next.add(value);
      commit(store, next);
    },
    [store],
  );

  const has = useCallback((value: string) => values.has(value), [values]);

  return { values, has, toggle };
}
