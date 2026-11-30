import { formatDuration } from "../lib/duration";
import { STAT_STATES, STAT_STATE_LABELS, type StatState } from "../lib/prStats";

export const STAT_STATE_COLORS: Record<StatState, string> = {
  draft: "bg-status-neutral",
  waitingForReview: "bg-status-pending",
  inReview: "bg-status-changes",
  waitingToMerge: "bg-status-success",
};

interface StatsBarProps {
  durations: Record<StatState, number>;
  className?: string;
}

/**
 * The four states as one proportional bar. The segments are medians, so their
 * widths compare states against each other; they do not add up to the median
 * total time to merge.
 */
export function StatsBar({ durations, className }: StatsBarProps) {
  const total = STAT_STATES.reduce((sum, state) => sum + durations[state], 0);
  const label = STAT_STATES.map(
    (state) => `${STAT_STATE_LABELS[state]} ${formatDuration(durations[state])}`,
  ).join(", ");

  return (
    <div
      role="img"
      aria-label={total > 0 ? label : "No merged pull requests"}
      title={total > 0 ? label : undefined}
      className={
        "flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 " +
        (className ?? "")
      }
    >
      {total > 0 &&
        STAT_STATES.map((state) =>
          durations[state] > 0 ? (
            <div
              key={state}
              className={STAT_STATE_COLORS[state]}
              style={{ width: `${(durations[state] / total) * 100}%` }}
            />
          ) : null,
        )}
    </div>
  );
}

export function StatsLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
      {STAT_STATES.map((state) => (
        <li key={state} className="flex items-center gap-1.5">
          <span className={"h-2 w-2 rounded-full " + STAT_STATE_COLORS[state]} />
          {STAT_STATE_LABELS[state]}
        </li>
      ))}
    </ul>
  );
}
