# Running Dynasty Singularity

How to run the site week to week on your own. No code and no Claude needed for anything on this page.

## The one place to look: `/admin`

Sign in with your founder email and open **https://dynastysingularity.com/admin**. Top to bottom:

1. **Site health:** green means the numbers are fresh and nothing is erroring.
2. **Weekly runs:** when each scheduled job last ran, whether it passed, its last lines, and a link to its full log.
3. Members and revenue, the email list and referrals, which paywalls people hit, recent errors, and **Publish** (post a drop, upload the prospect and draft boards).

If those panels look normal, the site is fine.

## What runs by itself, and when

The weekly jobs run on GitHub's computers. Your Mac can be off.

| When (Eastern) | Job | What it does |
|---|---|---|
| Tuesday 1:30 PM | `tuesday-full-run` | Loads last week's finished games, then publishes next week's projections and season sims, rebuilds the Dynasty Board and saves a backup. |
| Wednesday 9 AM | `game-results-only` | Picks up stat corrections and late numbers from Monday night. |
| Thursday 5 PM | `projections-only` | Republishes with the latest injury news before Thursday night. |
| Sunday 11 AM | `projections-only` | Last injury update before the 1 PM games. |

In summer every time is one hour later (GitHub's clock doesn't change for daylight saving). GitHub sometimes starts a scheduled run late or drops it when it's busy, so each job also has one or two later back-up times. A back-up time does nothing if the job already passed that day, and tries again if it failed.

Other automatic checks:
- **Every 3 hours**, GitHub checks that the site is up and the data is fresh.
- **Every night**, if the site's code changed that day, GitHub runs the tests, builds the site and checks that no secret key ends up in what visitors download. **Every Monday** it also checks the site's software for security problems.

**GitHub's free minutes (2,000 a month):** these used to run out because the tests ran on every single change (~2,800 minutes a month). They now run once a night, back-up times stop in seconds when the job already passed, and every job has a time limit, so a month uses roughly 600. GitHub emails you at 75%, 90% and 100%. If the minutes ever run out anyway: the weekly jobs stop until the 1st of next month, so either run the job on the Mac (`cd web` then `node --env-file=.env.local scripts/weekly-run.mjs projections-only`) or add a small budget in GitHub → Settings → Billing → Budgets.

## Your weekly routine (about 2 minutes)

- **Tuesday evening:** open `/admin`. *Weekly runs → Tuesday* should say **Passed** with today's date, and *Site health* should be green. Open Weekly Projection Rankings and check it shows the new week.
- **Any other day:** only if you got an email from GitHub (see below).
- **Every few weeks in season:** check whether any head coach has taken over or handed off offensive play-calling (search "takes over play-calling"). If one has, change that team's `hcCalls` in `web/lib/teamStaff.js` (the Dynasty Board's "Playcaller HC" column) or ask Claude to.

## When something goes wrong

GitHub emails you when a run fails or the 3-hourly check fails. Open `/admin` first: the failed job's **Last lines** usually say why.

| What you see | What it means | What to do |
|---|---|---|
| Tuesday **FAILED** with "Week N is not complete" | A game (often Monday night) wasn't final yet, or its stats hadn't posted. Game data was still published; projections were not. | Wait a few hours, then run `tuesday-full-run` again by hand (below). |
| A run failed with "CSV has only N rows" or "older than what is live" | The model produced something that looked wrong, so nothing was published. The site still shows the last good week. | Run it again once. If it fails again, it needs a developer: the model or a data source changed. |
| "Add the … repository secrets first" | GitHub doesn't have the database key. | Add the secrets (Setup, below). |
| Uptime check failed: "not ok" or "data is stale" | Rankings are more than 7.5 days old in season, or errors spiked. | Check *Weekly runs*. If Tuesday failed, run `tuesday-full-run` by hand. If errors spiked, look at *Recent errors*. |
| Uptime check failed: a page "answered 500" | The site itself is down. | Check Vercel → Deployments: if the newest deployment failed, press **Redeploy** on the last good one (⋯ menu → Redeploy). |
| A member says they paid but still see the free plan | Their payment was processed but their account wasn't upgraded. | Ask them to sign out and back in. Still wrong: find them in Stripe → Customers and check their subscription is Active; tell a developer the email if it is. |
| A refund | – | Stripe → Payments → the payment → Refund. Then **cancel the subscription** (Customers → them → subscription → Cancel now), so their access ends. |
| Someone can't sign in | Usually an unconfirmed email or a forgotten password. | Point them to **Forgot your password?** on the sign-in page. |

### Run a job by hand

GitHub → the repository → **Actions** → **Weekly run** → **Run workflow** → pick the job → **Run workflow**. It shows up in `/admin` when it finishes:

- Projections take about 30 to 45 minutes.
- Game data takes about a minute.

Direct link: https://github.com/faiz-k10/singularity-dynasty/actions/workflows/weekly.yml

**Fallback if GitHub itself is down:** on your Mac, in Terminal, from the `web` folder, run:

```
node --env-file=.env.local scripts/weekly-run.mjs tuesday-full-run
```

The other job names also work in place of `tuesday-full-run`.

## Things you publish yourself (in `/admin` → Publish)

- **A drop / post:** title and link. It appears in the home page Feed.
- **Prospect rankings or a draft board:** upload the CSV. Every line is checked first, and the old board stays up if anything is wrong. The column format is in `csv-upload-formats.html`.

## Security and incidents

Attacks, breakdowns and what to do about each (leaked key, hacked account, data exposure, bill spikes): **`SECURITY.md`** in this folder.

## Where everything lives

| Service | What it's for | Link |
|---|---|---|
| Vercel | Hosts the site; deploys every change pushed to GitHub | vercel.com → project `web` |
| Supabase | Database and sign-ins | supabase.com/dashboard/project/nkzazbqjupexwnehkktl |
| Stripe | Payments, refunds, subscriptions | dashboard.stripe.com |
| GitHub | The code, the weekly runs, the alerts and the backups | github.com/faiz-k10/singularity-dynasty |
| Resend (once set up) | Sign-up confirmation and password emails (Supabase custom SMTP); the newsletter list is downloaded from /admin | resend.com |

**Backups:**
- Every Tuesday run saves a copy of every table plus the model files. On GitHub: open that run → **Artifacts** → backup (kept 60 days).
- Older backups made on your Mac are in `Website/Backups/`.

## Setup (one time)

1. **GitHub secrets.** GitHub → repository → Settings → Secrets and variables → Actions → **New repository secret**. Add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`

   Copy both values from `web/.env.local` on your Mac. Once Resend is set up, also add:
   - `RESEND_API_KEY`
   - `EMAIL_FROM`
   - `NEXT_PUBLIC_SITE_URL`
   - `EMAIL_FOOTER_ADDRESS`
2. **Test it.** Run `game-results-only` by hand (above). It should say Passed in `/admin` within a few minutes.
3. **Turn off the old Claude-run schedules** once a GitHub run has passed (Claude Code desktop app → Scheduled tasks → disable the four weekly ones). Until then they cover for each other:
   - **Tuesday and Sunday:** the Claude task runs first (noon / 10 AM), and GitHub skips if it passed.
   - **Wednesday and Thursday:** GitHub runs first, and the Claude task (renamed "fallback") skips if GitHub passed.

   The email can't send twice either way.
4. **Lock the paid tables (do once, after the Nov 9 2026 deploy is live).** Supabase → SQL Editor → paste the whole of `web/supabase/migrations/0044_lock_paid_tables.sql` → Run. Then open Weekly Projection Rankings and Player Season Simulations on the live site to check they still load. Before this, anyone holding the project's public key could download every ranking and simulation straight from the database.
5. **Night Sky plan time (Nov 19 2026): done.** Migration 0048 is run. Plan time is automatic; Discord roles, newsletter shout-outs and Singularity members' 1-on-1 consults are listed on /admin under "Night Sky rewards to give" -- do them, then press Mark done.
5b. **Newsletter quiz names (Nov 16 2026).** Supabase → SQL Editor → paste `web/supabase/migrations/0047_subscriber_quiz.sql` → Run. Until then the quiz still signs people up, but their first / last name and quiz result aren't saved.
6. **Turn on the CAPTCHA (Cloudflare Turnstile, free).** Cloudflare dashboard → Turnstile → Add widget (your domain + the vercel.app one, mode "Managed") → copy the **site key** and **secret key**. Then:
   - Vercel → Settings → Environment Variables: add `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (site key) and `TURNSTILE_SECRET_KEY` (secret key), then redeploy.
   - Supabase → Authentication → Attack Protection → **Enable CAPTCHA protection** → provider Turnstile → paste the **secret key** → Save.
   Do both together: with only Supabase on, sign-in stops working (no widget sends a token); with only Vercel on, sign-in shows the check but Supabase doesn't enforce it. Until then the site uses its other bot guards (a hidden trap field, a too-fast check and rate limits).
7. **Turn on real payments (Stripe live mode).** Everything in the code is ready and tested in test mode (Nov 17 2026: a real test subscription went through the webhook and was cancelled; checkout refuses signed-out visitors and other websites). The rest needs you, in this order:
   1. **Activate the account.** Stripe dashboard → switch **Test mode off** → it asks for your business details, bank account and ID. Payouts can't start until this is done.
   2. **What customers see.** Settings → **Business** → Public details: name `Dynasty Singularity`, website `https://dynastysingularity.com`, a support email. Settings → **Branding**: upload `brand/logo-dark-ds-1024.png` as the icon and pick the ember accent (`#E8643F`). Settings → **Statement descriptor**: `DYNASTY SINGULARITY` (what shows on card statements). Settings → **Customer emails**: turn on receipts for successful payments and refunds.
   3. **Create the live products, portal and webhook.** Developers → API keys (live) → reveal the **Secret key**. In the Terminal panel, from the `web` folder, run (paste your key in place of `sk_live_...`; never paste it into chat):
      `STRIPE_SECRET_KEY=sk_live_... SITE_URL=https://dynastysingularity.com node scripts/stripe-go-live.mjs`
      It prints a `STRIPE_WEBHOOK_SECRET=...` line and four `STRIPE_PRICE_...=` lines. Safe to run twice.
   4. **Give the live site the live keys.** Vercel → project `web` → Settings → Environment Variables → **Production** only: set `STRIPE_SECRET_KEY` (the live secret key), `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (Developers → API keys → live **Publishable key**, `pk_live_...`), `STRIPE_WEBHOOK_SECRET` and the four `STRIPE_PRICE_...` lines from step 3. Then Deployments → the latest → **Redeploy**. Leave `web/.env.local` on the test keys so local testing can never charge a real card.
   5. **Prove it with your own card.** On the live site, sign in, buy Explorer monthly. Your account page should show Explorer within seconds. Then Stripe → Payments → refund it, and Customers → you → subscription → **Cancel now**; your account should go back to Stargazer.
   6. **Sales tax:** whether you must collect it depends on where your customers live; ask an accountant. Stripe Tax can do it automatically if needed.

8. **Connect beehiiv (The Singularity Drive).** You write and send the newsletter in beehiiv; the site shows the newest three issues on the home page and hands every new subscriber to beehiiv.
   1. **Custom fields.** beehiiv → Audience → Custom fields → create three text fields named exactly `First Name`, `Last Name`, `Manager Type` (the quiz fills them, so you can segment by manager type). Without them subscribers still arrive, just without those details.
   2. **Your address.** beehiiv → Settings → Domains → add a web domain such as `letter.dynastysingularity.com`; it shows a DNS record to add at Cloudflare (DNS only, grey cloud).
   3. **Keys.** beehiiv → Settings → API → create an API key; the publication ID (`pub_...`) is on the same page. Add both to `web/.env.local` and to Vercel (all three environments), then Redeploy:
      `BEEHIIV_API_KEY=...` and `BEEHIIV_PUBLICATION_ID=pub_...` -- never paste the key into chat.
   4. **Bring over the people already on the list (once).** In the Terminal panel, from the `web` folder: `node --env-file=.env.local scripts/sync-beehiiv.mjs` (a dry run: it only counts), then the same with `--send`. It leaves out anyone who unsubscribed and the accounts that were added automatically at sign-up before Dec 6 2026 (they never chose the newsletter; beehiiv only accepts people who did). `--include-signups` adds them too if you decide to.
   5. From then on nothing to do: issues appear on the home page within 10 minutes of sending, and new subscribers (the quiz, and sign-ups that leave the newsletter box ticked) reach beehiiv on their own. The `/admin` "post a drop" list is only a fallback for when beehiiv isn't connected. An unsubscribe happens in beehiiv; our own list doesn't hear about it (it is no longer used to send).

### The Dynasty Board
It is rebuilt every Tuesday with the rest (through the newest week whose games are all final) and published to Supabase Storage (bucket `dynasty`). If the Tuesday log says "SKIPPED: dynasty ...", the board just stays on last week's numbers. To redo it by hand (works from any folder):

```bash
cd "/Users/mohammedkhan/Records/Business/Singularity/Website/claude files/model" && ./run_dynasty.sh && cd ../web && node --env-file=.env.local scripts/publish-dynasty.mjs
```

## Once a year

- **New season (August):** nothing to change. The model and the weekly job take the season from the date (the calendar year from March on; January / February still count as last season) and publish projections only while a regular season is on or week 1 is at most 9 days away, so the offseason runs publish nothing and the Tuesday before the opener publishes week 1. Check that first Tuesday run in `/admin`. To force a season, run the job with `SEASON=<year>`. Do update `web/lib/teamStaff.js` (coaches / GMs / play-callers) each offseason.
- **End of the regular season (January):** the Tuesday after week 18 publishes week 18's results and the dynasty board but no new projections (there is no week 19 to project). That is expected, not a failure.
- **Before week 1:** update `web/lib/teamStaff.js` for new head coaches, GMs and play-callers (ESPN publishes "Who calls plays for every NFL team" each preseason).
- **Before real payments:** Setup step 7 above (Stripe live mode), plus the attorney review of the Terms / Privacy / Disclaimer pages and whether NFL logos can be shown.
- **If you connect a custom domain:** update `SITE` in `.github/workflows/uptime.yml` and `SITE_URL` in `web/app/layout.js`, and add the new address to Supabase → Authentication → URL Configuration.

## What still needs a developer

New features, changes to the model or its numbers, a data source that stops working (nflverse or Sleeper changing their format), and anything above that a re-run doesn't fix. `CLAUDE.md` is the full technical history for whoever picks that up.
