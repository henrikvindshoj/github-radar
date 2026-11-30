import { useCallback } from "react";
import type { PullRequestState } from "./github.ts";
import { readStringSet, removeFromStringSet, useStringSet } from "./stringSetStore.ts";

export const IGNORED_PRS_STORAGE_KEY = "ghpr.ignoredPrs";

/** Ignored pull requests are keyed by their GraphQL node id, which never changes. */
export function readIgnoredPrs(
  storage?: Pick<Storage, "getItem">,
): Set<string> {
  return readStringSet(IGNORED_PRS_STORAGE_KEY, storage);
}

/**
 * Ids worth forgetting: a pull request that is no longer open can never show up
 * again, so keeping it ignored would only grow the list. Ids the lookup could
 * not resolve stay, so a transient failure never silently un-ignores anything.
 */
export function resolvedClosedIds(
  ignored: Iterable<string>,
  states: Readonly<Record<string, PullRequestState>>,
): string[] {
  const closed: string[] = [];
  for (const id of ignored) {
    const state = states[id];
    if (state !== undefined && state !== "OPEN") closed.push(id);
  }
  return closed;
}

/** Drops every ignored pull request the lookup reported as closed or merged. */
export function pruneIgnoredPrs(
  states: Readonly<Record<string, PullRequestState>>,
): number {
  return removeFromStringSet(
    IGNORED_PRS_STORAGE_KEY,
    resolvedClosedIds(readIgnoredPrs(), states),
  );
}

export function useIgnoredPrs(): {
  ignored: ReadonlySet<string>;
  isIgnored: (prId: string) => boolean;
  toggleIgnored: (prId: string) => void;
} {
  const { values, has, toggle } = useStringSet(IGNORED_PRS_STORAGE_KEY);
  const isIgnored = useCallback((prId: string) => has(prId), [has]);
  return { ignored: values, isIgnored, toggleIgnored: toggle };
}
