# Deploying GitHub Radar to Simply.com

| Actions job | GitHub environment | Website | FTP directory |
| --- | --- | --- | --- |
| Deploy to TEST | TEST | https://test-github-radar.vindshoej.dk/ | /test-github-radar/ |
| Deploy to PROD | production | https://github-radar.vindshoej.dk/ | /github-radar/ |

Both sites are public. Use a separate, least-privilege token for testing. Each hostname has its own browser storage.

## Release a build

1. Merge to main or manually run **CI and deploy** on main. Pull requests only run checks. Main builds produce a seven-day artifact. TEST deploys automatically when enabled.
2. Open the latest main run and follow the TEST link. Refresh and verify the feature and dashboard data. If a newer merge arrives, verify the newer run instead and reject obsolete requests.
3. In the same run choose **Review deployments → production → Approve and deploy**. Reject if verification fails. GitHub enforces approval through the environment settings. Keep the environment name and protection rules intact.
4. PROD downloads the identical artifact by ID. Both jobs check the current main SHA. PROD also compares the live TEST HTML with the artifact before connecting to FTP. Check the PROD job and open the production site after success. If the artifact expired, run main again and repeat verification.

## Provisioning

1. On the existing Simply.com product, use **Website → Subdomains** to create only the missing host, with its own matching folder from the table. Confirm DNS points to the hosting product and the FTP path matches exactly. Never reuse another site's folder.
2. Add a temporary index.html, install the policy below, enable Let's Encrypt and force HTTPS. Verify the root URL returns HTTP 200 without redirects or certificate errors.
3. In **Settings → Environments**, limit both environments to the main branch. TEST has no approval. For production, require the owner as reviewer, allow self-review for owner-triggered runs, and disable administrator bypass. Configure this before enabling deployments.
4. Set SIMPLY_REMOTE_DIR in each environment as listed above. Enter SIMPLY_FTP_USERNAME and SIMPLY_FTP_PASSWORD as environment secrets in each. Simply.com plan credentials may have access to both sites. Protect changes to workflows and deployment scripts accordingly.
5. Set the repository Actions variable SIMPLY_DEPLOY_ENABLED to true when ready. Set it to false to suspend future runs. Cancel outstanding runs separately.

Provider references: [subdomain folders](https://www.simply.com/en/support/faq/general/111-setting-up-subdomains/), [FTPS settings](https://www.simply.com/en/support/faq/ftp/76-setting-up-ftp-and-ftps/), and [HTTPS protection](https://www.simply.com/en/support/faq/general/123-https-ssl-protection/).

### Browser security policy

Before deploying, append the [Apache header block](../deploy/simply/radar-csp.conf) to the existing `.htaccess` in the dedicated Radar subdomain folder. Create the file there if needed. Keep the existing hosting directives. Apache applies the block when serving `index.html`, including requests to the site root.

Check the public response with `curl -sS -D - -o /dev/null https://github-radar.vindshoej.dk/`. It must include the enforcing `Content-Security-Policy` from the block. The deployment checks this before opening FTPS and again after publishing. For a future policy change, add the new header alongside the old one before deploying, then remove the old one after verification.

The browser loads scripts and styles from Radar, calls the GitHub API, and displays images from Radar and GitHub's avatar service. Radar handles its forms in JavaScript. The policy blocks native form submissions and embedding the page in a frame. Browser token persistence works across restarts.

## Deployment safeguards

A public HTTPS preflight must return 200 with a valid certificate before any upload. Before replacing app files, a new random probe is uploaded to the configured folder, fetched over HTTPS at this hostname, compared, and removed. A mapping mismatch stops deployment without replacing existing files. The script uploads into the existing dedicated folder, stages each file before renaming it, publishes `index.html` last, and never deletes existing remote files. Failed uploads attempt to remove only their own temporary staging file. Old hashed assets and host-managed files such as `.htaccess` and `/.well-known/` remain intact.

The uploaded HTML is read back over FTPS, then compared byte-for-byte with the public HTTPS response. Redirects are rejected before following them. Cache transformations or invalid TLS also fail verification. Provider exception text is omitted from logs to avoid exposing account details.

Publishing over FTPS is not transactional. To roll back, revert the change on main and verify and approve the resulting build. Old assets remain available for open browser tabs.
