import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultStatsFilters,
  matchesStatsFilters,
  recentMonths,
  resolveStatsRange,
  type StatsFilters,
} from '../src/lib/statsFilters.ts';
import type { PrSegments } from '../src/lib/prStats.ts';

const NOW = new Date('2026-10-27T09:30:00Z');
const rolling = (windowDays: number): StatsFilters => ({ ...defaultStatsFilters, mode: 'rolling', windowDays });
const month = (value: string): StatsFilters => ({ ...defaultStatsFilters, mode: 'month', month: value });

test('a rolling window ends open and spans the requested number of whole days', () => {
  assert.deepEqual(resolveStatsRange(rolling(7), NOW), { since: '2026-10-20', until: undefined, label: 'Last 7 days', partial: false });
  assert.equal(resolveStatsRange(rolling(30), NOW).since, '2026-09-27');
  assert.equal(resolveStatsRange(rolling(90), NOW).since, '2026-07-29');
});

test('a calendar month is bounded by its own first and last day', () => {
  assert.deepEqual(resolveStatsRange(month('2026-08'), NOW), { since: '2026-08-01', until: '2026-08-31', label: 'August 2026', partial: false });
  assert.equal(resolveStatsRange(month('2026-09'), NOW).until, '2026-09-30');
  assert.equal(resolveStatsRange(month('2026-02'), NOW).until, '2026-02-28');
});

test('February in a leap year keeps its extra day', () => {
  // 2024-02 is older than the 24 months the picker offers from NOW, so this
  // case needs a clock close enough for it to be selectable at all.
  assert.equal(resolveStatsRange(month('2024-02'), new Date('2024-06-15T00:00:00Z')).until, '2024-02-29');
});

test('selecting December does not roll the year over when finding its last day', () => {
  const range = resolveStatsRange(month('2025-12'), NOW);
  assert.equal(range.since, '2025-12-01');
  assert.equal(range.until, '2025-12-31');
  assert.equal(range.label, 'December 2025');
});

test('the current month is selectable and flagged as still in progress', () => {
  const range = resolveStatsRange(month('2026-10'), NOW);
  assert.equal(range.since, '2026-10-01');
  assert.equal(range.until, '2026-10-31');
  assert.equal(range.partial, true);
});

test('a month outside the offered range falls back to the default rolling window', () => {
  const fallback = resolveStatsRange(rolling(defaultStatsFilters.windowDays), NOW);
  for (const bad of ['2020-01', '2027-01', 'september', '2026-13', '']) {
    assert.deepEqual(resolveStatsRange(month(bad), NOW), fallback, `accepted ${bad}`);
  }
});

test('an unsupported rolling window falls back to the default rather than querying it', () => {
  const fallback = resolveStatsRange(rolling(defaultStatsFilters.windowDays), NOW);
  for (const bad of [0, -7, 45, Number.NaN]) {
    assert.deepEqual(resolveStatsRange(rolling(bad), NOW), fallback, `accepted ${bad}`);
  }
});

test('the month picker offers the current month first and goes back a fixed span', () => {
  const months = recentMonths(NOW);
  assert.equal(months[0].value, '2026-10');
  assert.equal(months[0].label, 'October 2026');
  assert.equal(months.length, 24);
  assert.equal(months[months.length - 1].value, '2024-11');
});

test('excluding Dependabot drops its pull requests and keeps everyone else', () => {
  const filters = { ...defaultStatsFilters, excludeDependabot: true };
  for (const author of ['dependabot[bot]', 'Dependabot[bot]', 'dependabot-preview[bot]']) {
    assert.equal(matchesStatsFilters({ author } as PrSegments, filters, null), false, author);
  }
  for (const author of ['alice', 'dependency-bot', null]) {
    assert.equal(matchesStatsFilters({ author } as PrSegments, filters, null), true, String(author));
  }
  // Off by default, so existing numbers are unchanged until the option is used.
  assert.equal(matchesStatsFilters({ author: 'dependabot[bot]' } as PrSegments, defaultStatsFilters, null), true);
});

test('excluding Dependabot applies on top of only mine', () => {
  const filters = { ...defaultStatsFilters, excludeDependabot: true, onlyMine: true };
  assert.equal(matchesStatsFilters({ author: 'dependabot[bot]' } as PrSegments, filters, 'dependabot[bot]'), false);
  assert.equal(matchesStatsFilters({ author: 'alice' } as PrSegments, filters, 'alice'), true);
});

test('only mine compares logins case-insensitively and keeps everything otherwise', () => {
  const seg = { author: 'Alice' } as PrSegments;
  assert.equal(matchesStatsFilters(seg, { ...defaultStatsFilters, onlyMine: true }, 'alice'), true);
  assert.equal(matchesStatsFilters(seg, { ...defaultStatsFilters, onlyMine: true }, 'bob'), false);
  assert.equal(matchesStatsFilters(seg, { ...defaultStatsFilters, onlyMine: true }, null), false);
  assert.equal(matchesStatsFilters({ author: null } as PrSegments, { ...defaultStatsFilters, onlyMine: true }, 'alice'), false);
  assert.equal(matchesStatsFilters(seg, defaultStatsFilters, null), true);
});
