# Deploying for ₹0

Cloudflare Workers static assets (website) + Render (API and ML) + Neon (database). None of them needs a card for the free plan. If one asks for a card, stop: without a card there can be no charge.

## First time

**1. Neon.** Create a project in the Singapore region and copy its connection string.

**2. Render.** Open `https://render.com/deploy?repo=https://github.com/JaswanthMatsa/Fleetguardmanagement`. Check that the plan says **Free**, then fill in:

| Variable | Value |
|---|---|
| `DATABASE_URL` | The Neon connection string |
| `FRONTEND_URL` | `https://fleetguard.YOUR-SUBDOMAIN.workers.dev` |
| `GROQ_API_KEY` and the other keys | Leave empty, or one free key |

Render makes `JWT_SECRET`, `SEED_ADMIN_PASSWORD` and `SEED_PASSWORD` itself. Read the last two under **Environment**. Share only `SEED_PASSWORD` (manager and driver) with reviewers.

**3. Cloudflare.** Create an API token from the template **Edit Cloudflare Workers**, for your account only. The first deployment creates the site from `frontend/wrangler.jsonc`.

**4. GitHub.** Under **Settings, Secrets and variables, Actions** add:

| Secret | Value |
|---|---|
| `RENDER_DEPLOY_HOOK` | Render service, Settings, Deploy Hook |
| `CLOUDFLARE_API_TOKEN` | From step 3 |
| `SMOKE_PASSWORD` | The value of `SEED_PASSWORD` |

| Variable | Value |
|---|---|
| `RENDER_URL` | `https://YOUR-SERVICE.onrender.com` |
| `CLOUDFLARE_ACCOUNT_ID` | In the address of the Cloudflare dashboard |
| `SITE_URL` | `https://fleetguard.YOUR-SUBDOMAIN.workers.dev` |

## Every time after that

Push or merge to `master`. GitHub Actions runs all checks, deploys the backend, waits until that exact commit answers, and only then replaces the website. A failed check stops everything, so the working version stays online.

Check a deployment by hand:

```bash
API=https://YOUR-SERVICE.onrender.com WEB=https://fleetguard.YOUR-SUBDOMAIN.workers.dev EMAIL=manager@fleetguard.ai PASSWORD=... node deploy/smoke.mjs
```

## Limits of the free plans

Read from the providers' pages on 28 December 2026. They change.

| Host | Limit | What happens |
|---|---|---|
| Render | 512 MB memory, temporary disk | Data must live in Neon |
| | Sleeps after 15 quiet minutes | The next visitor waits about a minute; the site says so |
| | 750 hours a month | Enough for one service all month |
| | 5 GB outgoing traffic a month | Services stop until next month if no card is on file |
| | 500 build minutes a month | No new builds until next month |
| Neon | 1 GB, 100 compute hours, 5 GB traffic | Suspended until next month; data is kept |
| Cloudflare | Requests for static files are free and unlimited | Builds run in GitHub Actions |

An open Live page uses about 17 KB/s, or 60 MB an hour, so 5 GB is roughly 80 hours of watching. Do not add a service that pings the server to keep it awake.

Do not add a payment card to Render: with one, extra traffic is billed.

## Problems

| Sign | Cause |
|---|---|
| `JWT_SECRET must be...` in the log | It is missing or shorter than 32 characters |
| `database not reachable` | Wrong `DATABASE_URL`, or Neon's monthly hours are used up |
| The site says the server does not answer | Open `/health` on Render. If that works, `FRONTEND_URL` does not match the site's address exactly |
| "Reconnecting" stays | Same cause: sockets check `FRONTEND_URL` too |
| `ml: offline` in `/health` | The Python part starts later than Node. Wait a minute, then read the log |
| `daily limit reached` under an answer | `LLM_DAILY_LIMIT` is used up; answers quote the sources until the next day |

## If it outgrows free

In this order: a paid Render instance (no sleeping), then a separate ML service (`ML_SERVICE_URL` already allows it), then Redis for rate limits and sockets if there is more than one server.
