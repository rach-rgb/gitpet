# 🚀 Gitpet Cloudflare Deployment Guide

This comprehensive guide will walk you through deploying Gitpet to **Cloudflare Workers** and **D1 Database**.

---

## 📑 Table of Contents
1. [Prerequisites](#1-prerequisites)
2. [GitHub OAuth Setup](#2-github-oauth-setup)
3. [GitHub Repository Connection](#3-github-repository-connection)
4. [Cloudflare Infrastructure Setup](#4-cloudflare-infrastructure-setup)
5. [Environment Secrets](#5-environment-secrets)
6. [Manual Deployment](#6-manual-deployment)
7. [Releasing and rolling back](#7-releasing-and-rolling-back)
8. [Troubleshooting](#8-troubleshooting)

---

## 1. Prerequisites
- [Cloudflare Account](https://dash.cloudflare.com/)
- Node.js & npm installed
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-wrangler/) (`npm install -g wrangler`)
- A GitHub repository for your code

---

## 2. GitHub OAuth Setup
Gitpet uses GitHub for authentication. You must create an OAuth App in your GitHub account.

1. Navigate to **GitHub Settings > Developer settings > OAuth Apps > [New OAuth App](https://github.com/settings/applications/new)**.
2. **Application Name**: `Gitpet (Production)`
3. **Homepage URL**: `https://gitpet.rach-rgb.workers.dev`
4. **Authorization callback URL**: `https://gitpet.rach-rgb.workers.dev/auth/callback`
5. Click **Register application**.
6. Generate and save the **Client ID** and **Client Secret**.

---

## 3. GitHub Repository Connection
The repository is connected to **Cloudflare Workers Builds** (Worker `gitchi`): a commit on `main`
is built and deployed. Settings are under **Workers & Pages > gitchi > Settings > Build**.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `npm test` (a failing test stops the deployment) |
| Deploy command | `npx wrangler deploy` |
| Branch control > Enable Preview Builds | off: preview versions would use the production database |

---

## 4. Cloudflare Infrastructure Setup

### Create D1 Database
Create your production database and apply the migrations:

```bash
# 1. Create the database
npx wrangler d1 create petgotchi-db

# 2. Apply migrations/ to the remote database
npm run db:migrate:remote
```

> [!IMPORTANT]
> Copy the `database_id` from the output and update your `wrangler.toml`:
> ```toml
> [[d1_databases]]
> binding = "DB"
> database_name = "petgotchi-db"
> database_id = "PASTE-YOUR-ID-HERE"
> ```

### Upgrading an existing database
Migrate **before** deploying: the new code needs the new columns. If pushing to `main`
deploys automatically, do steps 1-3 before merging.

1. Back up the database. Keep the file outside the repository: it holds user data and encrypted tokens.
   ```bash
   npx wrangler d1 export petgotchi-db --remote --output=../petgotchi-backup.sql
   ```
2. Compare the existing columns with `migrations/0001_init.sql`. The initial migration only creates
   missing tables; it does not add missing columns.
   ```bash
   npx wrangler d1 execute petgotchi-db --remote --command="SELECT m.name AS t, p.name AS c FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table'"
   ```
   Add any missing column first. For example, if `users.allow_private_repos` is absent:
   ```bash
   npx wrangler d1 execute petgotchi-db --remote --command="ALTER TABLE users ADD COLUMN allow_private_repos INTEGER NOT NULL DEFAULT 0"
   ```
3. Apply the migrations.
   ```bash
   npm run db:migrate:remote
   ```
4. Deploy (Section 6), then check the next cron run (below).

The first sync after the upgrade applies no condition decay to existing pets.

To roll back, redeploy the previous version; the added columns can stay. Restore the backup only if data is wrong.

### Rate limiting
`wrangler.toml` defines two Rate Limiting bindings (login: 5/min per IP, card: 60/min per username).
Counts are approximate and kept per Cloudflare location. The Worker also counts every request in
memory, because the bindings were observed to allow everything on the Free plan. The memory count
is per instance, so it is not a shared limit. Before deploying:

1. Check that `namespace_id` `1001` and `1002` are not used by another Worker in your account.
2. Deploy. Support on the Workers Free plan has **not been verified**: if the deploy fails because
   of `[[ratelimits]]`, remove both blocks and deploy again. The Worker then counts in memory per
   instance, which is not a shared limit.
3. Request `/auth/login` six or more times within a minute and expect `429`.
   The card limit is 61 or more requests for one name; requests may reach several instances, so
   it can take more than that.
4. A `rate limit binding missing` warning in the logs means the memory fallback is in use.

### Authentication records
Search Workers Logs for `"msg":"audit"`. `action` is one of `login_success`, `login_failed`,
`access_denied`, `rate_limited`, `grant_revoked`, `grant_revoke_failed`, `account_deleted`,
`private_enabled`, `pet_created`, `pet_reset`, `pet_retired`.

Logins in progress during a deploy fail with `403` and work on retry; existing sessions stay.
A user's private-tracking status is updated at their next login.

### Checking the sync
Each cron run writes one JSON line with `"msg":"sync finished"`, `succeeded`, `failed`,
`totalTargets` and `durationMs` (Workers Logs, or `npx wrangler tail`). Failures carry an
`errorCode` and the internal user ID.

A run handles 8 pets, the least recently attempted first. On the Workers Free plan a cron run has
a 10 ms CPU limit, which has **not been verified** for this Worker: check the CPU time metric of the
Worker in the Cloudflare dashboard and look for "exceeded CPU" errors after deploying.

### Logs
Invocation logs are off (`wrangler.toml`): they store request URLs, which contain usernames. The
application's own JSON logs stay. Do not turn invocation logs on without redacting URLs.

### Security headers
Every response carries `Content-Security-Policy` and `Strict-Transport-Security`. After deploying,
open the dashboard with the browser console open and expect no CSP violations. `includeSubDomains`
tells browsers to use HTTPS for every subdomain of the host for a year.

Scripts and styles live in `src/shared/assets/` and are served from `/assets/`. Inline `<script>`,
`style=` and `on*=` attributes are blocked by the policy, and so are fonts or scripts from other origins.

---

## 5. Environment Secrets
Secrets are encrypted and managed by Cloudflare. They should **never** be committed to Git.

```bash
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put TOKEN_ENCRYPTION_KEY  # Random 32+ char string
npx wrangler secret put SESSION_SIGNING_KEY   # Random 32+ char string
```

> [!TIP]
> For local development, use a `.dev.vars` file (matching the keys above), run `npm run db:migrate`,
> then `npm run dev`.
>
> `npm test` runs the type checks and tests. If your system blocks the `workerd` binary
> (e.g. Windows Smart App Control), use Docker: `docker compose -f compose.test.yaml run --rm test`.
> Run `npm audit` after changing dependencies, and `npm sbom --sbom-format cyclonedx > sbom.json`
> to list every component of a release.

---

## 6. Manual Deployment
To deploy your application manually from your local machine:

```bash
npm run deploy
```

Once finished, your API will be live at your `*.workers.dev` subdomain. The cron trigger defined in `wrangler.toml` will automatically start syncing pet states every 30 minutes.

---

> [!IMPORTANT]
> **One-time setup:** before the first deployment, create the database (Section 4) and set the
> secrets (Section 5).

---

## 7. Releasing and rolling back
1. Back up and migrate the database (Section 4) **before** merging.
2. Merge a pull request into `main` and check the build log in Workers Builds.
3. Check `/`, a card, login and that `/debug` returns `403`, then the next `sync finished` log line.

To roll back, use **Deployments > Rollback** in the dashboard or `npx wrangler rollback`, then revert
the merge commit so that the next push does not deploy the same code again. A rollback does not
revert the database. D1 Time Travel can restore it (`npx wrangler d1 time-travel restore`), for
7 days on the Free plan; this overwrites later data.

---

## 8. Troubleshooting

| Issue | Solution |
| :--- | :--- |
| **D1 Binding Error** | Ensure `database_id` in `wrangler.toml` matches your actual D1 ID. |
| **OAuth Error 502** | Check if `GITHUB_CLIENT_ID` and `SECRET` are correctly set via `wrangler secret`. |
| **Cron not running** | Crons only execute on the deployed Worker, not in `wrangler dev` (unless using `--remote`). |
| **Migration Failure** | Use `npm run db:migrate:remote` and check the columns (Section 4). |

---

Developed with ❤️ by the Gitpet Team.
