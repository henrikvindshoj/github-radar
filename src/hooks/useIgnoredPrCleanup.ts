import { useEffect, useRef } from "react";
import { fetchPullRequestStates } from "../lib/github";
import { pruneIgnoredPrs, readIgnoredPrs } from "../lib/ignoredPrs";
import { useToken } from "../lib/token";

/**
 * Once per token, forgets ignored pull requests that have since been closed or
 * merged, so the ignore list cannot grow without bound. Best effort: a failed
 * lookup leaves the list untouched and the next start tries again.
 */
export function useIgnoredPrCleanup(): void {
  const token = useToken();
  const cleaned = useRef<string | null>(null);

  useEffect(() => {
    if (!token || cleaned.current === token) return;
    const ignored = [...readIgnoredPrs()];
    if (ignored.length === 0) return;
    cleaned.current = token;
    const controller = new AbortController();
    void (async () => {
      try {
        pruneIgnoredPrs(await fetchPullRequestStates(ignored, token, controller.signal));
      } catch {
        // Offline, rate limited or unreadable: keep every id and retry next start.
        if (!controller.signal.aborted) cleaned.current = null;
      }
    })();
    return () => controller.abort();
  }, [token]);
}
