const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Render a duration with one unit of detail: "2d 4h", "4h 12m", "35m".
 * Days never roll up into weeks or months — a "3 month" median says less than
 * "94d" when you are comparing review turnaround.
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < MINUTE) return "<1m";

  const days = Math.floor(ms / DAY);
  if (days >= 1) {
    const hours = Math.floor((ms % DAY) / HOUR);
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }

  const hours = Math.floor(ms / HOUR);
  if (hours >= 1) {
    const minutes = Math.floor((ms % HOUR) / MINUTE);
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }

  return `${Math.floor(ms / MINUTE)}m`;
}
