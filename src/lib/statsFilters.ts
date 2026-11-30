import type { PrSegments } from "./prStats";

export type StatsMode = "rolling" | "month";

export interface StatsFilters {
  mode: StatsMode;
  /** Rolling window length in days; one of STATS_WINDOWS. */
  windowDays: number;
  /** Calendar month as "YYYY-MM"; empty until one is picked. */
  month: string;
  onlyMine: boolean;
  /** Leave Dependabot's pull requests out of the numbers. */
  excludeDependabot: boolean;
}

export const STATS_WINDOWS: readonly number[] = [7, 30, 90];
export const MONTH_CHOICES = 24;

export const defaultStatsFilters: StatsFilters = {
  mode: "rolling",
  windowDays: 30,
  month: "",
  onlyMine: false,
  excludeDependabot: false,
};

export interface StatsRange {
  /** Inclusive YYYY-MM-DD lower bound. */
  since: string;
  /** Inclusive YYYY-MM-DD upper bound; absent for an open-ended rolling window. */
  until: string | undefined;
  /** "Last 30 days" / "September 2026". */
  label: string;
  /** True for a period that has not finished yet, so its numbers will still move. */
  partial: boolean;
}

const DAY_MS = 86_400_000;
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
// Every bound is UTC so the period does not shift with the viewer's timezone.
const monthLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function monthValue(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function rollingRange(windowDays: number, now: Date): StatsRange {
  return {
    since: isoDay(new Date(now.getTime() - windowDays * DAY_MS)),
    until: undefined,
    label: `Last ${windowDays} days`,
    partial: false,
  };
}

/** The months offered by the picker, current month first. */
export function recentMonths(now: Date, count = MONTH_CHOICES): Array<{ value: string; label: string }> {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - index, 1));
    return { value: monthValue(date), label: monthLabel.format(date) };
  });
}

/**
 * Turn persisted filters into the period actually queried.
 *
 * Preferences are only shallowly type-checked when read back from storage
 * (`readFilterPreferences`), so this is the validation boundary: an unknown
 * window or a month outside the picker falls back to the default rolling
 * window rather than sending a nonsense range to GitHub.
 */
export function resolveStatsRange(filters: StatsFilters, now: Date): StatsRange {
  if (filters.mode === "month") {
    const parsed = MONTH_PATTERN.exec(filters.month);
    const offered = parsed && recentMonths(now).some((m) => m.value === filters.month);
    if (parsed && offered) {
      const year = Number(parsed[1]);
      const month = Number(parsed[2]);
      const start = new Date(Date.UTC(year, month - 1, 1));
      // Day 0 of the next month is the last day of this one, leap years included.
      const end = new Date(Date.UTC(year, month, 0));
      return {
        since: isoDay(start),
        until: isoDay(end),
        label: monthLabel.format(start),
        partial: monthValue(now) === filters.month,
      };
    }
  } else if (STATS_WINDOWS.includes(filters.windowDays)) {
    return rollingRange(filters.windowDays, now);
  }
  return rollingRange(defaultStatsFilters.windowDays, now);
}

/** Both `dependabot[bot]` and the older `dependabot-preview[bot]` account. */
function isDependabot(author: string | null): boolean {
  return author !== null && author.toLowerCase().startsWith("dependabot");
}

/** The period itself is applied by the query; author filters apply locally. */
export function matchesStatsFilters(
  segments: Pick<PrSegments, "author">,
  filters: StatsFilters,
  viewer: string | null,
): boolean {
  if (filters.excludeDependabot && isDependabot(segments.author)) return false;
  if (!filters.onlyMine) return true;
  return Boolean(viewer && segments.author && segments.author.toLowerCase() === viewer.toLowerCase());
}
