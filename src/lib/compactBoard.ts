import type { Repo, RepoGroup } from "../config/schema";
import type { PullRequestNode } from "./github";
import { matchesFilters, type Filters } from "./filters.ts";

/** One pull request plus the context a compact card has to carry itself. */
export interface CompactPrItem {
  pr: PullRequestNode;
  repo: Repo;
  group: string;
  ignored: boolean;
}

/** Loaded pull requests for a repo, or undefined while it has no data yet. */
export type PrLookup = (repo: Repo) => readonly PullRequestNode[] | undefined;

/**
 * Flattens every group's pull requests into a single filtered list, keeping
 * configuration order (group, then repo, then the order GitHub returned).
 */
export function flattenPrs(
  groups: readonly RepoGroup[],
  prsFor: PrLookup,
  filters: Filters,
  viewer: string | null,
  ignored: ReadonlySet<string>,
): CompactPrItem[] {
  const items: CompactPrItem[] = [];
  for (const group of groups) {
    for (const repo of group.repos) {
      const prs = prsFor(repo);
      if (!prs) continue;
      for (const pr of prs) {
        if (!matchesFilters(pr, filters, viewer, ignored)) continue;
        items.push({ pr, repo, group: group.name, ignored: ignored.has(pr.id) });
      }
    }
  }
  return items;
}
