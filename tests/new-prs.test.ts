import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_NEW_PR_HOURS,
  NEW_PR_HOURS_STORAGE_KEY,
  isNewPr,
  newPrHoursLabel,
  readNewPrHours,
} from "../src/lib/newPrs.ts";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const agoIso = (ms: number) => new Date(NOW - ms).toISOString();

function storageWith(raw?: string) {
  return { getItem: () => raw ?? null };
}

test("the window defaults to four hours until a valid value is stored", () => {
  assert.equal(DEFAULT_NEW_PR_HOURS, 4);
  assert.equal(readNewPrHours(storageWith()), 4);
  for (const raw of ["", "  ", "abc", "-1", "169", "NaN", "Infinity"]) {
    assert.equal(readNewPrHours(storageWith(raw)), 4);
  }
  assert.equal(
    readNewPrHours({
      getItem() {
        throw new Error("storage blocked");
      },
    }),
    4,
  );
});

test("stored windows inside the accepted range are kept, including off and fractions", () => {
  for (const raw of ["0", "1", "2.5", "4", "24", "168"]) {
    assert.equal(readNewPrHours(storageWith(raw)), Number(raw));
  }
  assert.equal(NEW_PR_HOURS_STORAGE_KEY, "ghpr.newPrHours");
  assert.equal(newPrHoursLabel(0), "Off");
  assert.equal(newPrHoursLabel(4), "4h");
});

test("only pull requests opened inside the window count as new", () => {
  assert.equal(isNewPr(agoIso(HOUR), 4, NOW), true);
  assert.equal(isNewPr(agoIso(4 * HOUR - 1000), 4, NOW), true);
  assert.equal(isNewPr(agoIso(4 * HOUR), 4, NOW), false);
  assert.equal(isNewPr(agoIso(5 * HOUR), 4, NOW), false);
  // A wider window picks the same PR back up.
  assert.equal(isNewPr(agoIso(5 * HOUR), 8, NOW), true);
});

test("highlighting off, unparsable dates and clock skew never mark a card wrongly", () => {
  assert.equal(isNewPr(agoIso(60_000), 0, NOW), false);
  assert.equal(isNewPr(agoIso(60_000), -1, NOW), false);
  assert.equal(isNewPr("not a date", 4, NOW), false);
  // A PR timestamped slightly in the future (clock skew) is still new.
  assert.equal(isNewPr(new Date(NOW + 60_000).toISOString(), 4, NOW), true);
});
