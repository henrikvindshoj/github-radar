import { useMemo } from "react";
import { AlertOctagon } from "lucide-react";
import type { RepoQuery } from "../hooks/usePullRequests";
import { repoKey, type Repo, type RepoGroup } from "../config/schema";
import { flattenPrs } from "../lib/compactBoard";
import type { Filters } from "../lib/filters";
import { CompactPrCard } from "./CompactPrCard";
import { EmptyState } from "./EmptyState";

interface CompactBoardProps {
  groups: RepoGroup[];
  entryByKey: ReadonlyMap<string, RepoQuery>;
  filters: Filters;
  viewer: string | null;
  ignored: ReadonlySet<string>;
  onToggleIgnore: (prId: string) => void;
}

export function CompactBoard({
  groups,
  entryByKey,
  filters,
  viewer,
  ignored,
  onToggleIgnore,
}: CompactBoardProps) {
  const items = useMemo(() => {
    const prsFor = (repo: Repo) =>
      entryByKey.get(repoKey(repo))?.query.data?.pullRequests.nodes;
    return flattenPrs(groups, prsFor, filters, viewer, ignored);
  }, [groups, entryByKey, filters, viewer, ignored]);

  const entries = [...entryByKey.values()];
  const failed = entries.filter((e) => e.query.isError);
  const allPending = entries.length > 0 && entries.every((e) => e.query.isPending);

  return (
    <div className="space-y-2">
      {failed.length > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <AlertOctagon className="h-3.5 w-3.5 flex-shrink-0" />
          <span className="truncate" title={failed.map((e) => repoKey(e.repo)).join(", ")}>
            {failed.length} {failed.length === 1 ? "repository" : "repositories"} failed to load
          </span>
          <button
            type="button"
            onClick={() => failed.forEach((e) => e.query.refetch())}
            className="ml-auto font-medium underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}

      {allPending ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card h-14 animate-pulse bg-slate-100 dark:bg-slate-900" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No pull requests to show"
          description="Hover the top edge to adjust filters or leave compact view."
        />
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {items.map((item) => (
            <CompactPrCard
              key={item.pr.id}
              item={item}
              onToggleIgnore={() => onToggleIgnore(item.pr.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
