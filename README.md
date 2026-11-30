# GitHub Radar

A GoCD-inspired dashboard for personal use. Three views, switchable from the header:

- **Pull requests** — open PRs across a fixed list of repos, grouped by repo, with per-PR status (CI checks, review decision, mergeability).
- **Pipelines** — recent GitHub Actions workflow runs across repos, so you can see at a glance which changes are deployed to PROD and which are still **awaiting deployment** or **running**.
- **Statistics** — how long merged PRs spent in each lifecycle state (draft, waiting for review, in review, waiting to merge) over a chosen period.

Fully static React + TypeScript SPA. Talks directly to the GitHub GraphQL + REST APIs from the browser using a personal access token stored in `localStorage`. The monitored repos/pipelines are configured per browser and also stored in `localStorage`, so different users can run their own setup independently. No backend.

## Setup

```bash
npm install
npm run dev
```

Open the printed URL, paste a fine-grained GitHub PAT into the first-run dialog, and you're in.

### Required PAT scopes

Use a **fine-grained PAT** scoped to only the repos in your configuration. Repository permissions:

- `Contents: Read`
- `Pull requests: Read`
- `Actions: Read` (for the Pipelines view)
- `Metadata: Read` (implicit)

Create one at [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new).

> The token lives in this browser's `localStorage`. That makes it readable by any XSS on this origin. Personal use only.

## Configuring repos

Open the **Config** button in the header to edit the JSON directly in the app. It is validated by Zod ([`src/config/schema.ts`](src/config/schema.ts)) and saved to this browser's `localStorage`, so each user keeps their own setup. "Reset to default" restores the bundled config.

The bundled default lives in [`src/config/repos.json`](src/config/repos.json) and is used as the seed whenever a browser has no saved config:

```json
{
  "teams": {},
  "groups": [
    {
      "name": "examples",
      "repos": [
        { "owner": "vercel", "name": "next.js" },
        { "owner": "facebook", "name": "react" }
      ]
    }
  ]
}
```

## Configuring pipelines

Pipeline tracking is configured in the **same** config (Config editor / [`src/config/repos.json`](src/config/repos.json) default). The workflow name is set **per repo** (workflow names differ across repos, so the name is repeated on each entry — that's expected). Shared settings like `branch`, `runsToShow`, and `prodEnvironment` live in a top-level `pipelineDefaults` block and can still be overridden per repo:

```json
{
  "pipelineDefaults": {
    "branch": "main",
    "runsToShow": 10,
    "prodEnvironment": "PROD"
  },
  "groups": [
    {
      "name": "core",
      "repos": [
        { "owner": "your-org", "name": "service-a", "pipeline": { "workflow": "Build and publish main" } },
        {
          "owner": "your-org",
          "name": "service-b",
          "pipeline": { "workflow": "Deploy", "branch": "release" }
        },
        {
          "owner": "your-org",
          "name": "service-c",
          "pipeline": { "enabled": false }
        }
      ]
    }
  ]
}
```

Per-repo `pipeline` fields:

| Field | Default | Meaning |
| --- | --- | --- |
| `workflow` | _(required per repo)_ | Workflow display name or file name to match (e.g. `Build and publish main` or `build-and-publish.yml`) |
| `branch` | `main` (from `pipelineDefaults`) | Branch whose runs to track |
| `runsToShow` | `10` (from `pipelineDefaults`) | Upper bound of recent runs to fetch (see truncation note below) |
| `prodEnvironment` | `PROD` (from `pipelineDefaults`) | Display label for the production target |
| `enabled` | `true` | Set to `false` to hide this repo from the Pipelines view |

A repo appears on the Pipelines view only if it has a `workflow` set and is not disabled. You can still put a `workflow` in `pipelineDefaults` as a fallback if most repos share the same name.

### Monitoring multiple pipelines from one repo

Use a `pipelines` array instead of a single `pipeline` to track several workflows from the same repo (each renders as its own section):

```json
{
  "owner": "your-org",
  "name": "multi-service",
  "pipelines": [
    { "workflow": "service-one", "branch": "master" },
    { "workflow": "service-two", "branch": "master" }
  ]
}
```

Each array entry takes the same fields as `pipeline` and inherits any unset field from `pipelineDefaults`. Entries are de-duplicated by `workflow` + `branch`.

### Pipeline status semantics

Status is derived from each workflow run's `status` / `conclusion`:

| Color | State | Meaning |
| --- | --- | --- |
| green | In PROD | Run completed successfully (deployed) |
| orange | Awaiting deployment | Waiting on a deployment approval / environment protection rule |
| yellow | Running | Queued or in progress |
| red | Failed | Failed, timed out, or startup failure |
| gray | No deployment | Cancelled / skipped / stale |

The per-repo header shows how many runs are still awaiting PROD, or "Up to date" when everything has shipped.

The list is truncated to everything **up to and including the first run that reached PROD** — older runs are already shipped and hidden. `runsToShow` is only the upper bound fetched from GitHub; if PROD isn't reached within that many runs, all fetched runs are shown.

## Scripts

- `npm run dev` -- Vite dev server
- `npm run build` -- typecheck + production build to `dist/`
- `npm run preview` -- serve the production build
- `npm run typecheck` -- TS only, no emit

## Architecture

- Single-page React app, no router
- TanStack Query for caching; one paced rolling queue refreshes the active view (including hidden browser tabs)
- Lightweight count queries followed by 25-PR cursor pages, rotated across repos; per-repo errors are isolated
- Status derivation lives in [`src/lib/status.ts`](src/lib/status.ts) and drives the colored status bar on each card

## Ignoring pull requests

Every PR card has an eye button that hides that pull request from the board. Ignored PRs are remembered per browser (`localStorage`, keyed by the PR's GraphQL node id) and stay out of the repo counters.

Turn on **Show ignored** in the PR filter bar to bring them back, dimmed and badged, so you can un-ignore them; the toggle shows how many are currently ignored. The other filters still apply while it is on.

At startup the stored ids are resolved in one batched query and every pull request that is no longer open is forgotten, so the list cannot grow without bound. If that lookup fails, nothing is dropped and the next start tries again.

## Status semantics

| Color | Meaning |
| --- | --- |
| green | Checks passing AND review approved |
| yellow | Checks running / awaiting review |
| red | Any required check failing |
| orange | Changes requested by reviewer |
| gray | Draft, or no signals available |

## Pull request statistics

The **Statistics** view measures pull requests that were **merged** inside a period you pick, so every duration is complete. Choose either a rolling window — last 7, 30 or 90 days — or a specific calendar month from the last 24. Picking the current month works and is labelled as still in progress, since its numbers keep moving. The period is a whole-day, UTC range, so it does not shift with your timezone.

Each merged PR is split into four states:

| State | From | To |
| --- | --- | --- |
| Draft | opened as a draft, plus any later convert-to-draft | ready for review |
| Waiting for review | first time it became ready | first review by someone other than the author |
| In review | first review | last approval |
| Waiting to merge | last approval | merged |

**Total time to merge** is measured straight from opened to merged, never summed from the segments. A PR that was never reviewed waits for review until it merges; one that was reviewed but never approved stays in review until it merges. Both are counted, not dropped.

**No Dependabot** leaves Dependabot's pull requests out of the numbers; **Only mine** keeps just your own. Both filter the pull requests after they are loaded, so they do not change how many are fetched per repo.

Numbers are **median and p90**, reported per repo, per group and overall. Each state samples only the PRs it applies to — a PR that was never a draft is not a zero-length draft — so the per-state counts differ and the bar segments do not add up to the total. Self-reviews and pending reviews do not start the review clock. Repos scoped to a `team` count only that team's authors, exactly as the Pull requests view does.

Up to 200 merged PRs are loaded per repo (8 pages of 25), newest first; the page says so when a repo has more. A closed month is cached for a day since it can no longer change; rolling windows and the current month use the normal 15-minute cache. **Refresh** reloads the current period.

## Rolling refresh

The default interval is **10 minutes**. On opening either view, Radar warms up with up to four targets in parallel: the first 25 open PRs per repository or the configured pipeline history. It then continues every remaining page in the background. Later sweeps count open PRs first and rotate 25-PR pages across repositories until all finish. If a sweep takes longer than the interval, the next starts immediately; otherwise it waits the remaining time. GitHub rate limits can delay progress. There is no 100-PR total cap. Rolling refresh continues when you switch browser tabs, with the same request pacing and rate-limit handling. Browsers can still throttle or suspend background tabs; returning to Radar wakes the scheduler to check whether the next sweep is due.

Existing cards stay visible during refresh. Partial pages update cards in place; counts never clear cached cards. New data updates them; closed PRs disappear after that repository finishes loading. Failed pages retain existing data. **Refresh** queues a sweep; **Off** stops periodic refresh. Filters and interval choices are remembered in this browser.

Pipeline summaries use the latest run, counting one awaiting deployment per workflow/branch. The newest and oldest/latest successful matching runs stay visible; intermediate matching runs start collapsed between them.

PR cards show **Approved**, or **Ready to merge** when approval, passing CI and known mergeability agree. Failing/errored CI makes the bar red, including drafts. GitHub verifies final merge requirements. Hover, focus or tap **Checks** for named results; details load only when opened and include check runs and commit statuses.
