# GitHub Radar

Available at **[https://github-radar.vindshoej.dk/](https://github-radar.vindshoej.dk/)**.

A GoCD-inspired dashboard for personal use. Two views, switchable from the header:

- **Pull requests** — open PRs across a fixed list of repos, grouped by repo, with per-PR status (CI checks, review decision, mergeability).
- **Pipelines** — recent GitHub Actions workflow runs across repos, so you can see at a glance which changes are deployed to PROD and which are still **awaiting deployment** or **running**.

Fully static React + TypeScript SPA with no backend. The hosting server is used only to serve the static HTML, JavaScript, CSS, and other assets.

**No application data is saved on the hosting server.** Your GitHub personal access token, repository and pipeline configuration, and preferences are stored locally in your browser's `localStorage`. Your browser calls GitHub's GraphQL and REST APIs directly; your token and GitHub API responses are not sent to the hosting server. Each browser keeps its own independent setup.

## Run locally

Install Git and Node.js 24, then clone the repository and open its folder:

```bash
git clone https://github.com/henrikvindshoj/github-radar.git
cd github-radar
```

If you use nvm, run `nvm use` to select the version in `.nvmrc`. Install the dependencies and start the local development server:

```bash
npm ci
npm run dev
```

Open the local URL printed in the terminal, usually [http://localhost:5173](http://localhost:5173). Paste a fine-grained GitHub personal access token into the first-run dialog using the permissions below. Your token and settings stay in this browser's storage for the local site, separately from the hosted application.

Keep the terminal running while you use the app. Press `Ctrl+C` to stop the development server.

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

## CI and deployment

[CI and deploy](.github/workflows/ci.yml) runs the existing unit tests, deployment safeguards, and production build on pull requests to `main` and pushes to `main`. Successful main builds retain only `dist/` as a short-lived Actions artifact. When enabled, main builds deploy to [TEST](https://test-github-radar.vindshoej.dk/). Verify the site, then choose **Review deployments → production → Approve and deploy** in the same run to promote that artifact to [PROD](https://github-radar.vindshoej.dk/). See the [deployment guide](docs/deployment.md) for the one-time hosting, DNS, HTTPS, and credential setup.

## Architecture

- Single-page React app, no router
- TanStack Query for caching; one paced rolling queue refreshes the active view (including hidden browser tabs)
- Lightweight count queries followed by 25-PR cursor pages, rotated across repos; per-repo errors are isolated
- Status derivation lives in [`src/lib/status.ts`](src/lib/status.ts) and drives the colored status bar on each card

## Compact view

The **Compact** button in the header strips the PR board down to an overview: the header and filter bar slide off the top edge (hover the top of the window, or tab into them, to bring them back), group and repo headings disappear, and every PR flows through one continuous grid in configuration order.

Each compact card keeps only the essentials: status colour bar, author avatar, title, `repo #number`, its group, age, Ready/Draft state, the checks/review/merge icons and the ignore button. Branch names, diff counts and comment counts are left to the full board.

Collapsed groups are ignored in compact view -- the headings are gone, so every configured repository loads. Repo load failures collapse into one line above the list with a Retry action. The choice is remembered per browser and applies to the Pull requests view only.

## Spotting new pull requests

Pull requests opened recently get a blue card background and a **New** badge on both the full and compact boards, so a glance after a meeting shows what turned up while you were away.

The window is set with **New within** in the PR filter bar -- `Off`, `1h`, `2h`, `4h` (default), `8h`, `12h` or `24h` -- and is remembered per browser in `localStorage` under `ghpr.newPrHours`. Any value from 0 to 168 hours is accepted if you set that key by hand (for example `2.5`), and the menu then shows it alongside the presets. Cards age out on their own: the board re-checks the window every minute without waiting for a refresh.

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

## Rolling refresh

The default interval is **10 minutes**. On opening either view, Radar warms up with up to four targets in parallel: the first 25 open PRs per repository or the configured pipeline history. It then continues every remaining page in the background. Later sweeps count open PRs first and rotate 25-PR pages across repositories until all finish. If a sweep takes longer than the interval, the next starts immediately; otherwise it waits the remaining time. GitHub rate limits can delay progress. There is no 100-PR total cap. Rolling refresh continues when you switch browser tabs, with the same request pacing and rate-limit handling. Browsers can still throttle or suspend background tabs; returning to Radar wakes the scheduler to check whether the next sweep is due.

Existing cards stay visible during refresh. Partial pages update cards in place; counts never clear cached cards. New data updates them; closed PRs disappear after that repository finishes loading. Failed pages retain existing data. **Refresh** queues a sweep; **Off** stops periodic refresh. Filters and interval choices are remembered in this browser.

Pipeline summaries use the latest run, counting one awaiting deployment per workflow/branch. The newest and oldest/latest successful matching runs stay visible; intermediate matching runs start collapsed between them.

PR cards show **Approved**, or **Ready to merge** when approval, passing CI and known mergeability agree. Failing/errored CI makes the bar red, including drafts. GitHub verifies final merge requirements. Hover, focus or tap **Checks** for named results; details load only when opened and include check runs and commit statuses.
