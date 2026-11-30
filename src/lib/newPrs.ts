import { useCallback, useSyncExternalStore } from "react";

/**
 * "New" pull requests: anything opened within a configurable window, so a
 * glance at the board after a meeting shows what turned up while you were out.
 */
export const NEW_PR_HOURS_STORAGE_KEY = "ghpr.newPrHours";

/** Hours; 0 disables the highlight entirely. */
export const DEFAULT_NEW_PR_HOURS = 4;

/** Presets offered in the UI. Any value in [0, 168] is accepted from storage. */
export const NEW_PR_HOUR_OPTIONS: readonly number[] = [0, 1, 2, 4, 8, 12, 24];

const MAX_NEW_PR_HOURS = 168; // a week
const HOUR_MS = 3_600_000;
const TICK_MS = 60_000;

export function newPrHoursLabel(hours: number): string {
  return hours > 0 ? `${hours}h` : "Off";
}

export function readNewPrHours(storage?: Pick<Storage, "getItem">): number {
  try {
    const raw = (storage ?? localStorage).getItem(NEW_PR_HOURS_STORAGE_KEY);
    if (raw === null || raw.trim() === "") return DEFAULT_NEW_PR_HOURS;
    const hours = Number(raw);
    if (!Number.isFinite(hours) || hours < 0 || hours > MAX_NEW_PR_HOURS) {
      return DEFAULT_NEW_PR_HOURS;
    }
    return hours;
  } catch {
    return DEFAULT_NEW_PR_HOURS;
  }
}

function writeNewPrHours(hours: number): void {
  try {
    localStorage.setItem(NEW_PR_HOURS_STORAGE_KEY, String(hours));
  } catch {
    // Highlighting stays usable when browser storage is blocked or full.
  }
}

/** True when `createdAt` falls inside the window ending at `now`. */
export function isNewPr(createdAt: string, hours: number, now: number): boolean {
  if (!(hours > 0)) return false;
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return false;
  return now - created < hours * HOUR_MS;
}

interface Freshness {
  hours: number;
  /** Wall clock truncated to the minute, so cards age out on their own. */
  now: number;
}

const SERVER_SNAPSHOT: Freshness = { hours: DEFAULT_NEW_PR_HOURS, now: 0 };
const listeners = new Set<() => void>();
let snapshot: Freshness | null = null;
let timer: number | undefined;

function currentMinute(): number {
  return Math.floor(Date.now() / TICK_MS) * TICK_MS;
}

function getSnapshot(): Freshness {
  const now = currentMinute();
  if (snapshot === null) snapshot = { hours: readNewPrHours(), now };
  else if (snapshot.now !== now) snapshot = { hours: snapshot.hours, now };
  return snapshot;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  // One shared ticker drives every card, however many are on screen.
  if (timer === undefined) timer = window.setInterval(emit, TICK_MS);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== NEW_PR_HOURS_STORAGE_KEY) return;
    snapshot = { hours: readNewPrHours(), now: currentMinute() };
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
    if (listeners.size === 0 && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

export function useNewPrHours(): {
  hours: number;
  set: (hours: number) => void;
} {
  const { hours } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => SERVER_SNAPSHOT,
  );
  const set = useCallback((next: number) => {
    if (!Number.isFinite(next) || next < 0 || next > MAX_NEW_PR_HOURS) return;
    snapshot = { hours: next, now: currentMinute() };
    writeNewPrHours(next);
    emit();
  }, []);
  return { hours, set };
}

/** Predicate that re-renders its callers as the window rolls forward. */
export function useIsNewPr(): (createdAt: string) => boolean {
  const { hours, now } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => SERVER_SNAPSHOT,
  );
  return useCallback(
    (createdAt: string) => isNewPr(createdAt, hours, now),
    [hours, now],
  );
}
