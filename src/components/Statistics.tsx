import { useEffect, useMemo, useRef } from "react";
import { useConfig } from "../config/configStore";
import { repoKey, type Repo } from "../config/schema";
import { formatDuration } from "../lib/duration";
import {
  STAT_STATES,
  STAT_STATE_LABELS,
  summarize,
  type PrSegments,
  type StateSummary,
  type StatsSummary,
  type StatState,
} from "../lib/prStats";
import {
  matchesStatsFilters,
  resolveStatsRange,
  type StatsFilters,
} from "../lib/statsFilters";
import { usePrStatistics, type RepoStatsQuery } from "../hooks/usePrStatistics";
import { StatsBar, StatsLegend } from "./StatsBar";
import { EmptyState } from "./EmptyState";

interface StatisticsProps {
  filters: StatsFilters;
  viewer: string | null;
  onSummaryChange: (s: { isFetching: boolean; lastUpdated: number }) => void;
  refreshSignal: number;
}

/** The per-state medians, in the shape StatsBar draws. */
function medianDurations(summary: StatsSummary): Record<StatState, number> {
  return Object.fromEntries(
    STAT_STATES.map((state) => [state, summary.states[state].median]),
  ) as Record<StatState, number>;
}

/** An empty sample has no median to show; 0 ms would read as "<1m". */
function median(summary: StateSummary): string {
  return summary.count === 0 ? "—" : formatDuration(summary.median);
}

function p90(summary: StateSummary): string {
  return summary.count === 0 ? "—" : formatDuration(summary.p90);
}

function repoLabel(repo: Repo): string {
  return repo.label ?? repoKey(repo);
}

export function Statistics({ filters, viewer, onSummaryChange, refreshSignal }: StatisticsProps) {
  const { groups, repos } = useConfig();

  const range = useMemo(
    () => resolveStatsRange(filters, new Date()),
    [filters.mode, filters.windowDays, filters.month],
  );

  const { entries, busy, lastUpdated, refresh } = usePrStatistics(repos, range);

  useEffect(() => {
    onSummaryChange({ isFetching: busy, lastUpdated });
  }, [busy, lastUpdated, onSummaryChange]);

  const consumedRefresh = useRef(refreshSignal);
  useEffect(() => {
    if (refreshSignal === consumedRefresh.current) return;
    consumedRefresh.current = refreshSignal;
    refresh();
  }, [refreshSignal, refresh]);

  const queryByRepo = new Map(entries.map((e) => [repoKey(e.repo), e]));
  const segmentsFor = (repo: Repo): PrSegments[] =>
    (queryByRepo.get(repoKey(repo))?.data?.segments ?? []).filter((s) =>
      matchesStatsFilters(s, filters, viewer),
    );

  if (repos.length === 0) {
    return (
      <EmptyState
        title="No repositories configured"
        description="Add repositories in the Config editor to see pull request statistics."
      />
    );
  }

  const overall = summarize(repos.flatMap(segmentsFor));
  const loading = overall.prCount === 0 && entries.some((e) => e.isPending);
  const failed = entries.filter((e) => e.error);
  // "0 merged pull requests" would be a claim about repositories we never read.
  const allFailed = entries.length > 0 && failed.length === entries.length;
  const capped = entries.filter((e) => e.data?.capped);
  const truncated = repos.reduce(
    (count, repo) => count + segmentsFor(repo).filter((s) => s.truncated).length,
    0,
  );

  return (
    <div className="space-y-8">
      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">{range.label}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {loading
                ? "Loading merged pull requests…"
                : allFailed
                  ? "No data loaded"
                  : `${overall.prCount} merged pull request${overall.prCount === 1 ? "" : "s"}`}
              {range.partial && " · period still in progress"}
            </p>
          </div>
          <StatsLegend />
        </div>

        <StatsBar durations={medianDurations(overall)} className="h-3" />

        <table className="w-full text-xs tabular-nums">
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>
              <th scope="col" className="py-1 text-left font-medium">State</th>
              <th scope="col" className="py-1 text-right font-medium">Median</th>
              <th scope="col" className="py-1 text-right font-medium">p90</th>
              <th scope="col" className="py-1 text-right font-medium">Pull requests</th>
            </tr>
          </thead>
          <tbody>
            {STAT_STATES.map((state) => (
              <tr key={state} className="border-t border-slate-100 dark:border-slate-800">
                <th scope="row" className="py-1 text-left font-normal">{STAT_STATE_LABELS[state]}</th>
                <td className="py-1 text-right">{median(overall.states[state])}</td>
                <td className="py-1 text-right text-slate-500 dark:text-slate-400">
                  {p90(overall.states[state])}
                </td>
                <td className="py-1 text-right text-slate-500 dark:text-slate-400">
                  {overall.states[state].count}
                </td>
              </tr>
            ))}
            <tr className="border-t border-slate-200 font-medium dark:border-slate-700">
              <th scope="row" className="py-1 text-left">Total time to merge</th>
              <td className="py-1 text-right">{median(overall.total)}</td>
              <td className="py-1 text-right text-slate-500 dark:text-slate-400">
                {p90(overall.total)}
              </td>
              <td className="py-1 text-right text-slate-500 dark:text-slate-400">{overall.total.count}</td>
            </tr>
          </tbody>
        </table>

        <p className="text-xs text-slate-400 dark:text-slate-500">
          Each state is measured only over the pull requests it applies to, so the
          counts differ and the segments do not add up to the total.
          {capped.length > 0 &&
            ` ${capped.length} repositor${capped.length === 1 ? "y has" : "ies have"} more merged pull requests than were loaded.`}
          {truncated > 0 &&
            ` ${truncated} pull request${truncated === 1 ? " has" : "s have"} too long a timeline to measure review time.`}
        </p>

        {failed.length > 0 && (
          <p className="text-xs text-status-failure">
            Could not load {failed.map((e) => repoKey(e.repo)).join(", ")}.
          </p>
        )}
      </section>

      {groups.map((group) => {
        const groupSummary = summarize(group.repos.flatMap(segmentsFor));
        return (
          <section key={group.name} className="space-y-3">
            <h2 className="border-b border-slate-200 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {group.name}
              <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
                {" "}
                {group.repos.some((r) => queryByRepo.get(repoKey(r))?.isPending)
                  ? "(loading…)"
                  : `(${groupSummary.prCount} merged)`}
              </span>
            </h2>
            <div className="card overflow-x-auto p-0">
              <table className="w-full text-xs tabular-nums">
                <thead className="text-slate-500 dark:text-slate-400">
                  <tr className="border-b border-slate-100 dark:border-slate-800">
                    <th scope="col" className="px-3 py-2 text-left font-medium">Repository</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">PRs</th>
                    {STAT_STATES.map((state) => (
                      <th key={state} scope="col" className="px-3 py-2 text-right font-medium">
                        {STAT_STATE_LABELS[state]}
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                    <th scope="col" className="w-32 px-3 py-2 text-left font-medium">Split</th>
                  </tr>
                </thead>
                <tbody>
                  {group.repos.map((repo) => (
                    <StatsRepoRow
                      key={repoKey(repo)}
                      repo={repo}
                      entry={queryByRepo.get(repoKey(repo))}
                      summary={summarize(segmentsFor(repo))}
                    />
                  ))}
                  {group.repos.length > 1 && (
                    <tr className="border-t border-slate-200 font-medium dark:border-slate-700">
                      <th scope="row" className="px-3 py-2 text-left">All of {group.name}</th>
                      <td className="px-3 py-2 text-right">{groupSummary.prCount}</td>
                      {STAT_STATES.map((state) => (
                        <td key={state} className="px-3 py-2 text-right">
                          {median(groupSummary.states[state])}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right">{median(groupSummary.total)}</td>
                      <td className="px-3 py-2">
                        <StatsBar durations={medianDurations(groupSummary)} />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

interface StatsRepoRowProps {
  repo: Repo;
  entry?: RepoStatsQuery;
  summary: StatsSummary;
}

function StatsRepoRow({ repo, entry, summary }: StatsRepoRowProps) {
  const status = entry?.error
    ? entry.error.message
    : entry?.isPending
      ? "Loading…"
      : summary.prCount === 0
        ? "No merged pull requests"
        : null;

  return (
    <tr className="border-t border-slate-100 dark:border-slate-800">
      <th scope="row" className="px-3 py-2 text-left font-normal">
        <a
          href={`https://github.com/${repoKey(repo)}/pulls?q=is%3Apr+is%3Amerged`}
          target="_blank"
          rel="noreferrer"
          className="hover:underline"
        >
          {repoLabel(repo)}
        </a>
        {repo.team && (
          <span className="ml-1.5 text-slate-400 dark:text-slate-500">{repo.team}</span>
        )}
      </th>
      {status ? (
        <td colSpan={STAT_STATES.length + 3} className="px-3 py-2 text-slate-400 dark:text-slate-500">
          {status}
        </td>
      ) : (
        <>
          <td className="px-3 py-2 text-right">{summary.prCount}</td>
          {STAT_STATES.map((state) => (
            <td key={state} className="px-3 py-2 text-right">
              {median(summary.states[state])}
            </td>
          ))}
          <td className="px-3 py-2 text-right">{median(summary.total)}</td>
          <td className="px-3 py-2">
            <StatsBar durations={medianDurations(summary)} />
          </td>
        </>
      )}
    </tr>
  );
}
