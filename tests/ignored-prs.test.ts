import test from "node:test";
import assert from "node:assert/strict";
import { fetchPullRequestStates, type PullRequestState } from "../src/lib/github.ts";
import { IGNORED_PRS_STORAGE_KEY, readIgnoredPrs, resolvedClosedIds } from "../src/lib/ignoredPrs.ts";
import { readStringSet, writeStringSet } from "../src/lib/stringSetStore.ts";

function memoryStorage(seed: Record<string, string> = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

test("ignored ids round-trip through storage and survive malformed values", () => {
  const storage = memoryStorage();
  writeStringSet(IGNORED_PRS_STORAGE_KEY, new Set(["PR_a", "PR_b"]), storage);
  assert.deepEqual([...readIgnoredPrs(storage)], ["PR_a", "PR_b"]);

  for (const raw of ["not json", '{"a":1}', '["PR_a", 7, null]']) {
    const broken = memoryStorage({ [IGNORED_PRS_STORAGE_KEY]: raw });
    const parsed = [...readIgnoredPrs(broken)];
    assert.deepEqual(parsed, raw.startsWith("[") ? ["PR_a"] : []);
  }
  assert.deepEqual([...readStringSet("ghpr.unset", storage)], []);
});

test("only pull requests resolved as closed or merged are dropped from the ignore list", () => {
  const ignored = ["open", "closed", "merged", "unresolved"];
  const states: Record<string, PullRequestState> = { open: "OPEN", closed: "CLOSED", merged: "MERGED" };
  assert.deepEqual(resolvedClosedIds(ignored, states), ["closed", "merged"]);
  // A lookup that returned nothing (failure, lost access) keeps every id.
  assert.deepEqual(resolvedClosedIds(ignored, {}), []);
});

test("pull request states are looked up in batches and ignore non-pull-request nodes", async () => {
  const original = globalThis.fetch;
  const batches: string[][] = [];
  globalThis.fetch = async (_input, init) => {
    const { query, variables } = JSON.parse(String(init?.body));
    assert.match(query, /PullRequestStates/);
    batches.push(variables.ids);
    return response({ data: { nodes: variables.ids.map((id: string, index: number) =>
      id === "gone" ? null
      : id === "issue" ? { __typename: "Issue", id }
      : { __typename: "PullRequest", id, state: index % 2 === 0 ? "OPEN" : "CLOSED" }) } });
  };
  try {
    const ids = [...Array(60).keys()].map(i => `PR_${i}`).concat("gone", "issue");
    const states = await fetchPullRequestStates(ids, "captured");
    assert.deepEqual(batches.map(batch => batch.length), [50, 12]);
    assert.equal(states.PR_0, "OPEN");
    assert.equal(states.PR_1, "CLOSED");
    assert.equal(Object.keys(states).length, 60);
    assert.equal("gone" in states, false);
    assert.equal("issue" in states, false);
  } finally { globalThis.fetch = original; }
});
