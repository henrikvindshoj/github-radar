import test from 'node:test';
import assert from 'node:assert/strict';
import { flattenPrs } from '../src/lib/compactBoard.ts';
import { defaultFilters } from '../src/lib/filters.ts';
import type { RepoGroup } from '../src/config/schema.ts';
import type { PullRequestNode } from '../src/lib/github.ts';

function pr(id: string, changes: Partial<PullRequestNode> = {}): PullRequestNode {
  return { id, number: 1, title: id, url: '', isDraft: false,
    createdAt: '', updatedAt: '', author: { login: 'author', avatarUrl: '' },
    headRefName: 'feature', baseRefName: 'main', mergeable: 'MERGEABLE',
    reviewDecision: null, additions: 0, deletions: 0,
    comments: { totalCount: 0 }, commits: { nodes: [] }, ...changes };
}

const groups: RepoGroup[] = [
  { name: 'platform', repos: [{ owner: 'acme', name: 'api' }, { owner: 'acme', name: 'web' }] },
  { name: 'tools', repos: [{ owner: 'acme', name: 'cli' }] },
];

const byName = new Map<string, PullRequestNode[]>([
  ['api', [pr('api-1'), pr('api-2')]],
  ['web', [pr('web-1')]],
  ['cli', [pr('cli-1', { isDraft: true })]],
]);
const prsFor = (repo: { name: string }) => byName.get(repo.name);

test('flattening keeps config order across groups and tags each PR with its group', () => {
  const items = flattenPrs(groups, prsFor, defaultFilters, null, new Set());
  assert.deepEqual(items.map(i => i.pr.id), ['api-1', 'api-2', 'web-1', 'cli-1']);
  assert.deepEqual(items.map(i => i.group), ['platform', 'platform', 'platform', 'tools']);
  assert.deepEqual(items.map(i => i.repo.name), ['api', 'api', 'web', 'cli']);
});

test('filters apply to the flattened list', () => {
  const items = flattenPrs(groups, prsFor, { ...defaultFilters, hideDrafts: true }, null, new Set());
  assert.deepEqual(items.map(i => i.pr.id), ['api-1', 'api-2', 'web-1']);
});

test('ignored PRs are hidden unless show ignored is on, and are marked when shown', () => {
  const ignored = new Set(['api-2']);
  const hidden = flattenPrs(groups, prsFor, defaultFilters, null, ignored);
  assert.deepEqual(hidden.map(i => i.pr.id), ['api-1', 'web-1', 'cli-1']);

  const shown = flattenPrs(groups, prsFor, { ...defaultFilters, showIgnored: true }, null, ignored);
  assert.deepEqual(shown.filter(i => i.ignored).map(i => i.pr.id), ['api-2']);
  assert.equal(shown.length, 4);
});

test('repos without loaded data are skipped', () => {
  const items = flattenPrs(groups, repo => (repo.name === 'web' ? [pr('web-1')] : undefined), defaultFilters, null, new Set());
  assert.deepEqual(items.map(i => i.pr.id), ['web-1']);
});
