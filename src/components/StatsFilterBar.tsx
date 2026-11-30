import { useMemo } from "react";
import {
  recentMonths,
  STATS_WINDOWS,
  type StatsFilters,
} from "../lib/statsFilters";

interface ToggleProps {
  label: string;
  active: boolean;
  onToggle: () => void;
  disabled?: boolean;
  title?: string;
}

function Toggle({ label, active, onToggle, disabled, title }: ToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      title={title}
      aria-pressed={active}
      className={
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed " +
        (active
          ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800")
      }
    >
      {label}: {active ? "On" : "Off"}
    </button>
  );
}

interface StatsFilterBarProps {
  filters: StatsFilters;
  onChange: (next: StatsFilters) => void;
  viewerKnown: boolean;
}

export function StatsFilterBar({ filters, onChange, viewerKnown }: StatsFilterBarProps) {
  const months = useMemo(() => recentMonths(new Date()), []);
  const rolling = filters.mode === "rolling";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900">
        {STATS_WINDOWS.map((days) => {
          const active = rolling && filters.windowDays === days;
          return (
            <button
              key={days}
              type="button"
              onClick={() => onChange({ ...filters, mode: "rolling", windowDays: days })}
              aria-pressed={active}
              className={
                "inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium leading-none transition-colors " +
                (active
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800")
              }
            >
              Last {days} days
            </button>
          );
        })}
      </div>

      <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span className="sr-only">Month</span>
        <select
          value={rolling ? "" : filters.month}
          onChange={(e) =>
            e.target.value
              ? onChange({ ...filters, mode: "month", month: e.target.value })
              : onChange({ ...filters, mode: "rolling" })
          }
          className={
            "h-7 rounded-md border px-2 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-slate-500 dark:bg-slate-900 " +
            (rolling
              ? "border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400"
              : "border-slate-900 font-medium text-slate-900 dark:border-slate-100 dark:text-slate-100")
          }
        >
          <option value="">Month…</option>
          {months.map((month) => (
            <option key={month.value} value={month.value}>
              {month.label}
            </option>
          ))}
        </select>
      </label>

      <Toggle
        label="Only mine"
        active={filters.onlyMine}
        onToggle={() => onChange({ ...filters, onlyMine: !filters.onlyMine })}
        disabled={!viewerKnown}
        title={viewerKnown ? "Only count pull requests you authored" : "Set a token to identify yourself"}
      />
      <Toggle
        label="No Dependabot"
        active={filters.excludeDependabot}
        onToggle={() => onChange({ ...filters, excludeDependabot: !filters.excludeDependabot })}
        title="Leave Dependabot's pull requests out of the statistics"
      />
    </div>
  );
}
