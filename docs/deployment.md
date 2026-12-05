# Deploying GitHub Radar to Simply.com

Target: **https://github-radar.vindshoej.dk/**. The owner selected existing Simply.com hosting and public website access. The GitHub token prompt protects GitHub API access; it does not restrict access to the website itself.

## Runtime and existing automation

- React 19 + TypeScript, built with Vite 8 and Tailwind CSS 4. `npm run build` typechecks and produces `dist/`.
- No backend, database, server-side secrets, or Node.js runtime is needed on the host. Node.js 24 is used only for tests/builds; `.nvmrc` matches CI and the existing TypeScript test command.
- The browser calls GitHub directly. Each user's PAT and configuration stay in that browser's localStorage. Never place a PAT in CI, a `VITE_*` variable, the bundled config, or an uploaded file.
- The existing `codex-review.yml` is an optional PR review workflow. It remains separate from build/test/deployment.

## One-time Simply.com setup

1. Confirm this product includes webhosting and FTPS, rather than DNS-only service. No new hosting purchase is required if the existing plan supports these features.
2. Under **Website > Subdomains**, create or inspect `github-radar.vindshoej.dk`. Use a dedicated folder named `github-radar`, separate from the main site's `public_html`. Simply.com fixes the folder mapping when creating a subdomain. Do not select the main website's folder.
3. Use File Manager or an FTPS client to find the folder **as visible over FTP**. The typical FTP path may be `/github-radar/`, but verify it; the server's absolute filesystem path is not necessarily the FTP path. The deployment script requires an existing absolute FTP path ending in `/github-radar`, and will refuse `/`, `/public_html`, path traversal, or a guessed missing folder. If the existing mapping has another name, adapt the script's folder guard in a reviewed change first.
4. Put a small temporary `index.html` in that dedicated folder so the hostname returns HTTP 200 before the first deployment. Ensure it serves this folder rather than another website.
5. In DNS, the hostname must point to the web server shown for **your hosting product**. Inspection on 5 December 2026 found an A record of `94.231.103.63`, no CNAME/AAAA answer, and Simply.com nameservers for `vindshoej.dk`. Verify that address against the product before changing anything. Do not add GitHub Pages DNS records or change the apex domain, mail, or unrelated subdomains.
6. Under **Website > HTTPS protection**, enable a **Let's Encrypt DV certificate** for `github-radar.vindshoej.dk`, then enable **Forced HTTPS**. The inspected hostname currently fails certificate hostname validation. Keep `/.well-known/` available for certificate issuance/renewal. Confirm the browser can open the hostname over HTTPS without a certificate warning, with a 200 response.
7. Find your product's FTP login details in the control panel. The job connects to `ftp.simply.com:21` using explicit TLS, passive transfers, and certificate verification. Both credentials and file transfers are encrypted. Simply.com provides one FTP account per webhosting plan, so its credentials may cover other websites on that plan; store them only in the GitHub environment below.

Provider references: [subdomain folders](https://www.simply.com/en/support/faq/general/111-setting-up-subdomains/), [FTPS settings](https://www.simply.com/en/support/faq/ftp/76-setting-up-ftp-and-ftps/), and [HTTPS protection](https://www.simply.com/en/support/faq/general/123-https-ssl-protection/).

### Browser security policy

Before deploying, append the [Apache header block](../deploy/simply/radar-csp.conf) to the existing `.htaccess` in the dedicated Radar subdomain folder. Create the file there if needed. Keep the existing hosting directives. Apache applies the block when serving `index.html`, including requests to the site root.

Check the public response with `curl -sS -D - -o /dev/null https://github-radar.vindshoej.dk/`. It must include the enforcing `Content-Security-Policy` from the block. The deployment checks this before opening FTPS and again after publishing. For a future policy change, add the new header alongside the old one before deploying, then remove the old one after verification.

The browser loads scripts and styles from Radar, calls the GitHub API, and displays images from Radar and GitHub's avatar service. Radar handles its forms in JavaScript. The policy blocks native form submissions and embedding the page in a frame. Browser token persistence works across restarts.

## One-time GitHub setup

Under repository **Settings > Environments**, create `production`. Restrict deployment branches to **main only**. Add required reviewers if you want manual approval for every deployment; otherwise successful main builds deploy automatically once enabled.

Add these **environment secrets** directly in GitHub:

| Secret | Value |
| --- | --- |
| `SIMPLY_FTP_USERNAME` | Your product's FTP username |
| `SIMPLY_FTP_PASSWORD` | Your product's FTP password |

Add this **production environment variable**:

| Variable | Value |
| --- | --- |
| `SIMPLY_REMOTE_DIR` | Verified dedicated FTP folder, e.g. `/github-radar/` only if that is the actual mapping |

After the folder, public access, certificate, and credentials are ready, set this **repository Actions variable** under Settings > Secrets and variables > Actions > Variables:

| Variable | Value |
| --- | --- |
| `SIMPLY_DEPLOY_ENABLED` | `true` |

The enable variable must be at repository level because GitHub evaluates the deployment job condition before loading environment variables. Leave it absent or set it to `false` until setup is complete. Never paste passwords or tokens into chat, repository files, PRs, logs, or command arguments. No credentials have been added by this PR.

## Pipeline behavior

1. Pull requests to `main`, main pushes, and manual runs install the lockfile with `npm ci`, run the existing tests plus Python deployment tests, build the site, and validate the complete dist file set before artifact packaging can omit hidden paths.
2. Successful main builds upload only `dist/` to a seven-day Actions artifact. No deploy job runs for PRs or other branches; no hosting secrets enter the build job.
3. With the opt-in enabled, the `production` job downloads that same run's tested artifact and refuses a commit that is no longer the current main head. Actions are pinned to commit SHAs; checkout credentials are not persisted; the workflow token has only `contents: read`.
4. A public HTTPS preflight must return 200 with a valid certificate before any upload. Before replacing app files, a new random probe is uploaded to the configured folder, fetched over HTTPS at this hostname, compared, and removed. A mapping mismatch stops deployment without replacing existing files. The script uploads into the existing dedicated folder, stages each file before renaming it, publishes `index.html` last, and never deletes existing remote files. Failed uploads attempt to remove only their own temporary staging file. Old hashed assets and host-managed files such as `.htaccess` and `/.well-known/` remain intact.
5. The uploaded HTML is read back over FTPS, then compared byte-for-byte with the public HTTPS response. Redirects are rejected before following them. Cache transformations or invalid TLS also fail verification. Provider exception text is omitted from logs to avoid exposing account details.

Main deployments are not interrupted by newer pushes. GitHub concurrency keeps one active and one pending run; rapid pushes may replace a pending run, so the latest main state is what deploys. The site should not cache `index.html` for a long time. Hashed assets can use long cache lifetimes.

## First deployment and rollback

Merge the PR after review, finish the one-time setup, then choose **Actions > CI and deploy > Run workflow > main**. Inspect the deploy job and open the site. Test the GitHub token flow in your browser; no token is required by CI. Later pushes to `main` deploy automatically.

Set `SIMPLY_DEPLOY_ENABLED=false` to stop future deployments (this does not stop a job already running). For rollback, revert the bad change via a PR and merge the revert, producing a new tested main build. Rerunning an old commit is deliberately blocked. Old assets remain for existing browser sessions; periodically remove unreferenced assets manually after a suitable retention period. The script does not perform remote cleanup.

## Validation and limits

The existing 62 app tests and production build passed with Node.js 24. Twelve deployment safeguards are tested using a simulated FTP connection and isolated network checks, including staging-file cleanup and verification of the FTP-folder-to-HTTPS mapping. Live FTPS credentials, product folder mapping, and the repaired HTTPS certificate are still required before an end-to-end deployment can be verified.

The existing dependency audit reports vulnerabilities, including a high-severity Zod resource-exhaustion advisory in production dependencies. Dependency upgrades are not included in this deployment change; review them separately. This audit finding does not indicate that a token was exposed.

Per-file rename support, permissions, and behavior must be confirmed on the hosting product during the first run. Publishing HTML last reduces partial-update risk, but FTPS is not a transactional whole-site release. An upload or verification failure can require a retry or a revert; it does not trigger an automatic rollback. No DNS records, hosting files, credentials, or certificates were changed during preparation.
