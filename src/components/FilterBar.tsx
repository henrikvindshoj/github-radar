import { Search, Sparkles, X } from "lucide-react";
import type { Filters } from "../lib/filters";
import {
  NEW_PR_HOUR_OPTIONS,
  newPrHoursLabel,
  useNewPrHours,
} from "../lib/newPrs";

interface FilterBarProps {
  filters: Filters;
  onChange: (next: Filters) => void;
  viewerKnown: boolean;
  ignoredCount: number;
}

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

export function FilterBar({ filters, onChange, viewerKnown, ignoredCount }: FilterBarProps) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const { hours: newPrHours, set: setNewPrHours } = useNewPrHours();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative flex-1 min-w-[12rem]">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={filters.search}
          onChange={(e) => set({ search: e.target.value })}
          placeholder="Search title, author, branch, #number"
          className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-7 pr-7 text-sm shadow-xs placeholder:text-slate-400 focus:border-slate-500 focus:outline-hidden focus:ring-1 focus:ring-slate-500 dark:border-slate-700 dark:bg-slate-900"
        />
        {filters.search && (
          <button
            type="button"
            onClick={() => set({ search: "" })}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5 text-slate-400" />
          </button>
        )}
      </div>
      <Toggle
        label="Hide drafts"
        active={filters.hideDrafts}
        onToggle={() => set({ hideDrafts: !filters.hideDrafts })}
      />
      <Toggle
        label="Only mine"
        active={filters.onlyMine}
        onToggle={() => set({ onlyMine: !filters.onlyMine })}
        disabled={!viewerKnown}
        title={viewerKnown ? "Show only PRs authored by you" : "Set a token to identify yourself"}
      />
      <Toggle
        label="Needs attention"
        active={filters.failingOnly}
        onToggle={() => set({ failingOnly: !filters.failingOnly })}
        disabled={!viewerKnown}
        title="Show other people's non-draft PRs awaiting review, excluding those you have already approved or requested changes on"
      />
      <Toggle
        label={ignoredCount > 0 ? `Show ignored (${ignoredCount})` : "Show ignored"}
        active={filters.showIgnored}
        onToggle={() => set({ showIgnored: !filters.showIgnored })}
        title="Reveal pull requests you have ignored so you can un-ignore them"
      />
      <Toggle
        label="Needs review"
        active={filters.needsReview}
        onToggle={() => set({ needsReview: !filters.needsReview })}
        title="Show only open PRs still waiting on required reviewers"
      />
      <label
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white py-1 pl-3 pr-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        title="Pull requests opened within this window are highlighted as new"
      >
        <Sparkles className="h-3.5 w-3.5 text-sky-500" />
        <span>New within</span>
        <select
          value={String(newPrHours)}
          onChange={(e) => setNewPrHours(Number(e.target.value))}
          aria-label="Highlight pull requests opened within"
          className="cursor-pointer rounded-sm bg-transparent py-0 pl-1 pr-5 text-xs font-medium focus:outline-hidden focus:ring-1 focus:ring-slate-500 dark:bg-slate-900"
        >
          {(NEW_PR_HOUR_OPTIONS.includes(newPrHours)
            ? NEW_PR_HOUR_OPTIONS
            : [...NEW_PR_HOUR_OPTIONS, newPrHours].sort((a, b) => a - b)
          ).map((hours) => (
            <option key={hours} value={hours}>
              {newPrHoursLabel(hours)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
