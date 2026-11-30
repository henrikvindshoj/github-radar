import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDuration } from '../src/lib/duration.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

test('sub-minute durations read as less than a minute rather than zero', () => {
  assert.equal(formatDuration(0), '<1m');
  assert.equal(formatDuration(59_999), '<1m');
});

test('minutes, hours and days each keep one unit of detail', () => {
  assert.equal(formatDuration(35 * MINUTE), '35m');
  assert.equal(formatDuration(4 * HOUR + 12 * MINUTE), '4h 12m');
  assert.equal(formatDuration(2 * DAY + 4 * HOUR), '2d 4h');
});

test('a whole number of hours or days drops the empty smaller unit', () => {
  assert.equal(formatDuration(HOUR), '1h');
  assert.equal(formatDuration(13 * DAY), '13d');
});

test('days stay days rather than rolling up into weeks or months', () => {
  assert.equal(formatDuration(400 * DAY), '400d');
});

test('negative and non-finite durations render as a dash', () => {
  assert.equal(formatDuration(-1), '—');
  assert.equal(formatDuration(Number.NaN), '—');
  assert.equal(formatDuration(Number.POSITIVE_INFINITY), '—');
});
