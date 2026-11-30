import type { MergedPullRequestNode, TimelineEvent } from "./github";

/** The lifecycle states a merged pull request passes through, in order. */
export type StatState = "draft" | "waitingForReview" | "inReview" | "waitingToMerge";

export const STAT_STATES: readonly StatState[] = [
  "draft",
  "waitingForReview",
  "inReview",
  "waitingToMerge",
];

export const STAT_STATE_LABELS: Record<StatState, string> = {
  draft: "Draft",
  waitingForReview: "Waiting for review",
  inReview: "In review",
  waitingToMerge: "Waiting to merge",
};

export interface PrSegments {
  id: string;
  number: number;
  title: string;
  url: string;
  author: string | null;
  mergedAt: number;
  /** createdAt → mergedAt, measured directly and never summed from the segments. */
  total: number;
  durations: Record<StatState, number>;
  wasDraft: boolean;
  reviewed: boolean;
  approved: boolean;
  /** The timeline had more items than one page, so the review segments are unknown. */
  truncated: boolean;
}

export interface StateSummary {
  /** How many pull requests the state applies to; the median and p90 sample. */
  count: number;
  median: number;
  p90: number;
}

export interface StatsSummary {
  prCount: number;
  reviewedCount: number;
  approvedCount: number;
  truncatedCount: number;
  total: StateSummary;
  states: Record<StatState, StateSummary>;
}

/** Clock skew and out-of-order timeline entries must never produce a negative duration. */
function span(from: number, to: number): number {
  return Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, to - from) : 0;
}

function eventTime(event: TimelineEvent): number {
  const raw = event.__typename === "PullRequestReview" ? event.submittedAt : event.createdAt;
  return raw ? Date.parse(raw) : NaN;
}

/**
 * Split one merged pull request into the time it spent in each lifecycle state.
 *
 * Draft time is the sum of every draft interval, including a re-draft after the
 * PR was already ready. `readyAt` stays the *first* time it became ready, so a
 * re-draft shows up as a longer wait for review rather than as a reset.
 */
export function deriveSegments(pr: MergedPullRequestNode): PrSegments {
  const created = Date.parse(pr.createdAt);
  const merged = Date.parse(pr.mergedAt);
  const authorLogin = pr.author?.login ?? null;
  const truncated = pr.timelineItems.pageInfo.hasNextPage;

  const events = pr.timelineItems.nodes
    .map((event) => ({ event, time: eventTime(event) }))
    .filter((entry) => Number.isFinite(entry.time))
    .sort((a, b) => a.time - b.time);

  const draftEvents = events.filter(
    (e) => e.event.__typename === "ReadyForReviewEvent" || e.event.__typename === "ConvertToDraftEvent",
  );
  // A PR whose first draft event is "ready for review" must have been opened as a draft.
  const openedAsDraft = draftEvents[0]?.event.__typename === "ReadyForReviewEvent";

  let isDraft = openedAsDraft;
  let draftSince = created;
  let draft = 0;
  let readyAt = openedAsDraft ? NaN : created;
  for (const { event, time } of draftEvents) {
    if (event.__typename === "ReadyForReviewEvent") {
      if (isDraft) draft += span(draftSince, time);
      if (!Number.isFinite(readyAt)) readyAt = time;
      isDraft = false;
    } else if (!isDraft) {
      isDraft = true;
      draftSince = time;
    }
  }
  if (isDraft) draft += span(draftSince, merged);
  if (!Number.isFinite(readyAt)) readyAt = created;

  const reviews = events.filter(
    (e) =>
      e.event.__typename === "PullRequestReview" &&
      e.event.state !== "PENDING" &&
      e.event.author?.login !== authorLogin,
  );
  const firstReviewAt = reviews[0]?.time;
  const approvals = reviews.filter((e) => e.event.state === "APPROVED");
  const approvedAt = approvals[approvals.length - 1]?.time;

  const durations: Record<StatState, number> = {
    draft,
    waitingForReview: 0,
    inReview: 0,
    waitingToMerge: 0,
  };

  if (!truncated) {
    if (firstReviewAt === undefined) {
      durations.waitingForReview = span(readyAt, merged);
    } else {
      durations.waitingForReview = span(readyAt, firstReviewAt);
      if (approvedAt === undefined) {
        durations.inReview = span(firstReviewAt, merged);
      } else {
        durations.inReview = span(firstReviewAt, approvedAt);
        durations.waitingToMerge = span(approvedAt, merged);
      }
    }
  }

  return {
    id: pr.id,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    author: authorLogin,
    mergedAt: merged,
    total: span(created, merged),
    durations,
    wasDraft: draft > 0 || openedAsDraft,
    reviewed: !truncated && firstReviewAt !== undefined,
    approved: !truncated && approvedAt !== undefined,
    truncated,
  };
}

/** Linear-interpolation percentile over an ascending sample; `p` is 0…1. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const position = (sorted.length - 1) * p;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

function summarizeSample(values: number[]): StateSummary {
  values.sort((a, b) => a - b);
  return { count: values.length, median: percentile(values, 0.5), p90: percentile(values, 0.9) };
}

/** Whether a state's duration is meaningful for this pull request. */
function applies(state: StatState, segments: PrSegments): boolean {
  switch (state) {
    case "draft":
      return segments.wasDraft;
    case "waitingForReview":
      return !segments.truncated;
    case "inReview":
      return segments.reviewed;
    case "waitingToMerge":
      return segments.approved;
  }
}

/**
 * Aggregate pull requests into per-state medians. Each state samples only the
 * pull requests it applies to — a PR that was never a draft is not a zero-length
 * draft — and `count` reports that sample size.
 */
export function summarize(segments: readonly PrSegments[]): StatsSummary {
  const states = Object.fromEntries(
    STAT_STATES.map((state) => [
      state,
      summarizeSample(segments.filter((s) => applies(state, s)).map((s) => s.durations[state])),
    ]),
  ) as Record<StatState, StateSummary>;

  return {
    prCount: segments.length,
    reviewedCount: segments.filter((s) => s.reviewed).length,
    approvedCount: segments.filter((s) => s.approved).length,
    truncatedCount: segments.filter((s) => s.truncated).length,
    total: summarizeSample(segments.map((s) => s.total)),
    states,
  };
}
