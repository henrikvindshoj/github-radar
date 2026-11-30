import { useCallback, useMemo } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { fetchMergedPullRequestPage } from "../lib/github";
import { useToken } from "../lib/token";
import { repoKey, type Repo } from "../config/schema";
import { deriveSegments, type PrSegments } from "../lib/prStats";
import type { StatsRange } from "../lib/statsFilters";
import { useAuthScope } from "./useRollingRefresh";

/** 8 pages of 25 keeps the API cost of a busy repo predictable. */
const MAX_PAGES = 8;
const FRESH_MS = 15 * 60_000;
/** A period that has already ended cannot gain merged pull requests. */
const CLOSED_PERIOD_MS = 24 * 60 * 60_000;

export interface RepoStats {
  repo: Repo;
  segments: PrSegments[];
  /** More merged PRs matched than MAX_PAGES could load. */
  capped: boolean;
  totalCount: number;
}

export interface RepoStatsQuery {
  repo: Repo;
  data?: RepoStats;
  error?: Error;
  isFetching: boolean;
  isPending: boolean;
  dataUpdatedAt: number;
}

const QUERY_PREFIX = "repo-pr-stats";

/**
 * Per-repo lifecycle timings for pull requests merged inside `range`.
 *
 * Merged history is static, so this uses plain cached queries rather than the
 * rolling refresh the open-PR dashboard needs. Queries are keyed on the
 * resolved range, so two filters meaning the same period share a cache entry.
 */
export function usePrStatistics(repos: Repo[], range: StatsRange) {
  const token = useToken();
  const auth = useAuthScope(token);
  const client = useQueryClient();

  const staleTime = range.until && !range.partial ? CLOSED_PERIOD_MS : FRESH_MS;

  const descriptors = useMemo(
    () =>
      repos.map((repo) => ({
        repo,
        members: repo.teamMembers ? [...repo.teamMembers].sort() : undefined,
      })),
    [repos],
  );

  const results = useQueries({
    queries: descriptors.map(({ repo, members }) => ({
      queryKey: [QUERY_PREFIX, auth, repo.owner, repo.name, members ?? null, range.since, range.until ?? null],
      enabled: Boolean(token),
      staleTime,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<RepoStats> => {
        const segments: PrSegments[] = [];
        let cursor: string | null = null;
        let hasNextPage = true;
        let totalCount = 0;
        for (let page = 0; page < MAX_PAGES && hasNextPage; page++) {
          const result = await fetchMergedPullRequestPage(
            repo.owner, repo.name, range, cursor, members, token ?? undefined, signal,
          );
          totalCount = result.totalCount;
          for (const node of result.nodes) segments.push(deriveSegments(node));
          cursor = result.pageInfo.endCursor;
          hasNextPage = result.pageInfo.hasNextPage;
        }
        return { repo, segments, capped: hasNextPage, totalCount };
      },
    })),
  });

  const entries: RepoStatsQuery[] = descriptors.map(({ repo }, index) => {
    const result = results[index];
    return {
      repo,
      data: result.data,
      error: result.error ?? undefined,
      isFetching: result.isFetching,
      isPending: result.isPending && Boolean(token),
      dataUpdatedAt: result.dataUpdatedAt,
    };
  });

  const refresh = useCallback(() => {
    void client.invalidateQueries({ queryKey: [QUERY_PREFIX] });
  }, [client]);

  return {
    entries,
    busy: entries.some((e) => e.isFetching),
    lastUpdated: entries.reduce((latest, e) => (e.dataUpdatedAt > latest ? e.dataUpdatedAt : latest), 0),
    refresh,
    byRepo: new Map(entries.map((e) => [repoKey(e.repo), e])),
  };
}
