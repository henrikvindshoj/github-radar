import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchMergedPullRequestPage, type MergedPullRequestNode, type TimelineEvent } from '../src/lib/github.ts';
import { deriveSegments, percentile, summarize, type PrSegments } from '../src/lib/prStats.ts';

const HOUR = 3_600_000;
const T0 = Date.parse('2026-09-01T00:00:00Z');
const at = (hours: number) => new Date(T0 + hours * HOUR).toISOString();

const ready = (hours: number): TimelineEvent => ({ __typename: 'ReadyForReviewEvent', createdAt: at(hours) });
const toDraft = (hours: number): TimelineEvent => ({ __typename: 'ConvertToDraftEvent', createdAt: at(hours) });
const review = (hours: number, state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'PENDING', login = 'reviewer'): TimelineEvent =>
  ({ __typename: 'PullRequestReview', submittedAt: state === 'PENDING' ? null : at(hours), state, author: { login } });

function pr(events: TimelineEvent[], mergedHours: number, options: { truncated?: boolean; author?: string | null } = {}): MergedPullRequestNode {
  const author = options.author === undefined ? 'alice' : options.author;
  return {
    id: 'PR_1', number: 1, title: 'A change', url: 'https://example.test/1',
    createdAt: at(0), mergedAt: at(mergedHours),
    author: author === null ? null : { login: author, avatarUrl: '' },
    timelineItems: { nodes: events, pageInfo: { hasNextPage: options.truncated ?? false } },
  };
}

test('a PR that was never a draft reports no draft time and is not counted as one', () => {
  const s = deriveSegments(pr([review(2, 'APPROVED')], 3));
  assert.equal(s.wasDraft, false);
  assert.equal(s.durations.draft, 0);
  assert.equal(s.durations.waitingForReview, 2 * HOUR);
  assert.equal(s.total, 3 * HOUR);
});

test('a PR opened as a draft measures draft time up to ready for review', () => {
  const s = deriveSegments(pr([ready(5), review(8, 'APPROVED')], 10));
  assert.equal(s.wasDraft, true);
  assert.equal(s.durations.draft, 5 * HOUR);
  assert.equal(s.durations.waitingForReview, 3 * HOUR);
  assert.equal(s.durations.waitingToMerge, 2 * HOUR);
});

test('re-drafting adds every draft interval and keeps the first ready time', () => {
  const s = deriveSegments(pr([ready(2), toDraft(4), ready(7), review(9, 'APPROVED')], 10));
  assert.equal(s.durations.draft, 2 * HOUR + 3 * HOUR);
  // readyAt stays the first ready (hour 2), so waiting-for-review spans the re-draft.
  assert.equal(s.durations.waitingForReview, 7 * HOUR);
});

test('a PR still in draft when it merges counts draft time up to the merge', () => {
  const s = deriveSegments(pr([ready(2), toDraft(5)], 9));
  assert.equal(s.durations.draft, 2 * HOUR + 4 * HOUR);
});

test('a review submitted before the PR became ready never produces negative waiting time', () => {
  const s = deriveSegments(pr([review(1, 'COMMENTED'), ready(4)], 6));
  assert.equal(s.durations.waitingForReview, 0);
  assert.equal(s.reviewed, true);
  assert.equal(s.durations.inReview, 5 * HOUR);
});

test('an unreviewed PR waits for review until it merges', () => {
  const s = deriveSegments(pr([], 6));
  assert.equal(s.reviewed, false);
  assert.equal(s.approved, false);
  assert.equal(s.durations.waitingForReview, 6 * HOUR);
  assert.equal(s.durations.inReview, 0);
  assert.equal(s.durations.waitingToMerge, 0);
});

test('a reviewed but never approved PR stays in review until it merges', () => {
  const s = deriveSegments(pr([review(2, 'COMMENTED')], 6));
  assert.equal(s.reviewed, true);
  assert.equal(s.approved, false);
  assert.equal(s.durations.inReview, 4 * HOUR);
  assert.equal(s.durations.waitingToMerge, 0);
});

test('changes requested starts the review clock and the last approval ends it', () => {
  const s = deriveSegments(pr([review(2, 'CHANGES_REQUESTED'), review(5, 'APPROVED'), review(7, 'APPROVED', 'bob')], 9));
  assert.equal(s.durations.waitingForReview, 2 * HOUR);
  assert.equal(s.durations.inReview, 5 * HOUR);
  assert.equal(s.durations.waitingToMerge, 2 * HOUR);
});

test('self-reviews and pending reviews do not start the review clock', () => {
  const s = deriveSegments(pr([review(1, 'COMMENTED', 'alice'), review(2, 'PENDING'), review(4, 'APPROVED')], 6));
  assert.equal(s.durations.waitingForReview, 4 * HOUR);
  assert.equal(s.durations.inReview, 0);
  assert.equal(s.durations.waitingToMerge, 2 * HOUR);
});

test('out-of-order timestamps never yield a negative segment or total', () => {
  const s = deriveSegments(pr([ready(8), review(3, 'APPROVED')], 2));
  for (const value of Object.values(s.durations)) assert.ok(value >= 0, `negative segment: ${value}`);
  assert.ok(s.total >= 0);
});

test('a truncated timeline keeps total and draft but drops the review segments', () => {
  const s = deriveSegments(pr([ready(2), review(4, 'APPROVED')], 8, { truncated: true }));
  assert.equal(s.truncated, true);
  assert.equal(s.total, 8 * HOUR);
  assert.equal(s.durations.draft, 2 * HOUR);
  assert.equal(s.durations.waitingForReview, 0);
  assert.equal(s.durations.inReview, 0);
  assert.equal(s.durations.waitingToMerge, 0);
  assert.equal(s.reviewed, false);
  assert.equal(s.approved, false);
});

test('percentile interpolates linearly on odd and even sample sizes', () => {
  assert.equal(percentile([10, 20, 30], 0.5), 20);
  assert.equal(percentile([10, 20, 30, 40], 0.5), 25);
  assert.equal(percentile([10, 20, 30, 40], 0.9), 37);
  assert.equal(percentile([42], 0.9), 42);
  assert.equal(percentile([], 0.5), 0);
});

test('summaries sample each state only from the PRs it applies to', () => {
  const segments: PrSegments[] = [
    deriveSegments(pr([ready(2), review(4, 'APPROVED')], 6)),   // draft, reviewed, approved
    deriveSegments(pr([review(1, 'COMMENTED')], 5)),            // no draft, reviewed, not approved
    deriveSegments(pr([], 4)),                                  // no draft, never reviewed
    deriveSegments(pr([ready(1), review(2, 'APPROVED')], 9, { truncated: true })),
  ];
  const summary = summarize(segments);
  assert.equal(summary.prCount, 4);
  assert.equal(summary.reviewedCount, 2);
  assert.equal(summary.approvedCount, 1);
  assert.equal(summary.states.draft.count, 2);
  assert.equal(summary.states.waitingForReview.count, 3);
  assert.equal(summary.states.inReview.count, 2);
  assert.equal(summary.states.waitingToMerge.count, 1);
  assert.equal(summary.total.count, 4);
  assert.equal(summary.total.median, 5.5 * HOUR);
  assert.equal(summary.truncatedCount, 1);
});

test('an empty sample summarises to zeroes rather than NaN', () => {
  const summary = summarize([]);
  assert.equal(summary.prCount, 0);
  assert.equal(summary.total.median, 0);
  assert.equal(summary.states.inReview.p90, 0);
});

test('the merged search is bounded by the range and restricted to the team authors', async () => {
  const original = globalThis.fetch;
  const searches: string[] = [];
  globalThis.fetch = async (_input, init) => {
    searches.push(JSON.parse(String(init?.body)).variables.q);
    return new Response(JSON.stringify({ data: { search: { nodes: [{ __typename: 'Issue' }], issueCount: 3, pageInfo: { hasNextPage: false, endCursor: null } } } }), { status: 200 });
  };
  try {
    const rolling = await fetchMergedPullRequestPage('o', 'r', { since: '2026-09-27' }, null, undefined, 'tok');
    // Search returns issues as well as pull requests; only pull requests count.
    assert.deepEqual(rolling.nodes, []);
    assert.equal(rolling.totalCount, 3);

    await fetchMergedPullRequestPage('o', 'r', { since: '2026-09-01', until: '2026-09-30' }, null, ['Ann', 'bob'], 'tok');

    assert.ok(searches[0].includes('repo:o/r'), searches[0]);
    assert.ok(searches[0].includes('is:merged'), searches[0]);
    assert.ok(searches[0].includes('merged:>=2026-09-27'), searches[0]);
    assert.ok(!searches[0].includes('author:'), searches[0]);
    assert.ok(searches[1].includes('merged:2026-09-01..2026-09-30'), searches[1]);
    assert.ok(searches[1].includes('author:Ann author:bob'), searches[1]);
  } finally {
    globalThis.fetch = original;
  }
});

test('a team with no members is answered without calling GitHub', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('no request expected'); };
  try {
    const page = await fetchMergedPullRequestPage('o', 'r', { since: '2026-09-01' }, null, [], 'tok');
    assert.deepEqual(page, { nodes: [], totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null } });
  } finally {
    globalThis.fetch = original;
  }
});
