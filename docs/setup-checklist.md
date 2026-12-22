# Setup checklist

Everything needed to run Quorum on free tiers, in the order to do it. About an hour in total. Never paste a key, token, or password into chat; each one goes straight into the place named below. Keep a copy of each in your password manager.

Two environments:

- **Production** serves the cabin trip. Vercel production deployment (from `main`) plus the `quorum-prod` Supabase project.
- **Preview** serves every push to the development branch, and the free iMessage sandbox test. Vercel preview deployments plus the `quorum-staging` Supabase project. Previews never touch production data.

The free iMessage sandbox points at Preview. The paid line, if you approve it, points at Production from Jan 8. Nothing in this checklist costs money; the paid line has its own approval request and isn't part of it.

## 1. Anthropic API key (5 minutes)

1. Go to console.anthropic.com and sign in.
2. **Billing**: add $5 of credit.
3. **Settings > Limits**: set the monthly spend limit to $10.
4. **API Keys > Create Key**. Name it `quorum`. Copy it into your password manager now; the console shows it once. It goes into Vercel in step 5.

## 2. iMessage free tiers (when I ask; not needed today)

The paid Sendblue AI Agent Production line ($100 a month, Jan 8 to 31) is approved; you buy it on Jan 8 and cancel by Jan 31.

Skip this today. I'll send exact steps for one tier at a time, only when I need it, starting with Sendblue Free (it also tests whether a number can join a group chat, which decides group mode by Jan 5). All three are free with no card; if any sign-up asks for a card or mentions a trial that turns paid, stop and tell me. Don't start Linq's 7-day trial, only its free Hobby plan.

- Sendblue Free (sandbox, 10 contacts).
- Photon Free (25 users).
- Linq Hobby (20 contacts, set up through its command-line tool).

Their keys go into Vercel, Preview only, under names I'll give you then.

## 3. Supabase projects (10 minutes)

Do this twice, once with the name `quorum-staging` and once with `quorum-prod`. The free plan allows two projects.

1. Go to supabase.com/dashboard and click **New project**.
2. Name it as above. Click **Generate a password** and save it in your password manager, labeled with the project name.
3. Region: **East US (North Virginia)**. Vercel runs the app's server code there by default, so this keeps database calls fast.
4. Plan: Free. Click **Create new project** and wait about two minutes.
5. Collect three values from the project and save them, labeled:
   - **Project ref**: the string after `/project/` in the browser URL (also under Project Settings > General > Project ID).
   - **Project URL**: click **Connect** at the top of the page, or Project Settings > Data API. It looks like `https://<ref>.supabase.co`.
   - **Publishable key** (starts `sb_publishable_`) and **secret key** (starts `sb_secret_`): Project Settings > API Keys. If no secret key exists, click **Create new secret key** and name it `vercel`.

Then, once, make an access token for GitHub:

6. Click your avatar (top right) > **Access Tokens** > **Generate new token**. Name it `github-migrations`. Copy it.

Leave the database empty. GitHub loads the schema from the repository (step 4), and dashboard edits to the schema are never used.

## 4. GitHub secrets and variables (5 minutes)

In the `trip-planner` repository on GitHub: **Settings > Secrets and variables > Actions**.

On the **Secrets** tab, click **New repository secret** for each:

| Name | Value |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | The access token from step 3.6 |
| `SUPABASE_STAGING_REF` | Staging project ref |
| `SUPABASE_STAGING_DB_PASSWORD` | Staging database password |
| `SUPABASE_PROD_REF` | Production project ref |
| `SUPABASE_PROD_DB_PASSWORD` | Production database password |

On the **Variables** tab, click **New repository variable** for each. These two aren't secret (the publishable key is meant for browsers); they let a daily job keep the staging project from pausing.

| Name | Value |
|---|---|
| `STAGING_SUPABASE_URL` | Staging project URL |
| `STAGING_SUPABASE_PUBLISHABLE_KEY` | Staging publishable key |

Staging gets the schema on the next push to the development branch. Production gets it only when a pull request merges into `main`.

## 5. Vercel project (15 minutes)

1. Go to vercel.com and sign in with GitHub (Hobby plan).
2. **Add New > Project**. Under Import Git Repository, if `trip-planner` isn't listed, click **Adjust GitHub App Permissions** and give Vercel access to that one repository only.
3. Import `trip-planner`. Project name: `quorum-trips` (this becomes `quorum-trips.vercel.app` if it's free; any name works). Check that **Framework Preset** says **Next.js**. If it says Other, change it to Next.js before deploying; with Other, every page returns 404. Leave build settings and environment variables as they are and click **Deploy**. The first production build may fail because `main` doesn't have the app yet. That's expected.
4. **Settings > Environment Variables**. Add each row below. For each, type the name, paste the value, untick the environments it doesn't belong to, and tick **Sensitive** where marked. Where a row lists two values, add the variable twice, once per environment. Never tick Development.

| Name | Production | Preview | Sensitive |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Prod project URL | Staging project URL | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Prod publishable key | Staging publishable key | No |
| `SUPABASE_SECRET_KEY` | Prod secret key | Staging secret key | Yes |
| `ANTHROPIC_API_KEY` | The key from step 1 | The same key | Yes |
| `CRON_SECRET` | Output of `openssl rand -hex 32` (a new one) | Leave unset | Yes |
| `MESSAGING_GROUP_MODE` | `direct` | `direct` | No |

Paste each value with no spaces or line breaks around it, and paste the Supabase URL exactly as `https://<ref>.supabase.co`, with nothing after `.co`. The app checks this at startup and on `/api/health`.

The iMessage variables from step 2 come later, Preview only. If you already added any `TELEGRAM_*` variables, delete them.

5. **Settings > Deployment Protection**: turn **Vercel Authentication** off. Otherwise Vercel asks every tester, and the iMessage provider's webhook, to log in to Vercel before they can open a preview. Previews hold only staging test data, and their URLs are long and unguessable.
6. **Deployments** tab: open the latest deployment of branch `claude/loving-darwin-0qgch0` (push a commit or wait for my next one if there isn't one) and click **Redeploy** so it picks up the variables. Copy two URLs and save them:
   - **Production URL**: Settings > Domains, the `.vercel.app` domain.
   - **Branch URL**: on that preview deployment, the domain under Domains that contains `git-claude-loving-darwin`. It stays the same across pushes.

7. Open `https://<branch URL>/api/health`. Every line should say `true` and `problems` should be empty. If not, it names the variable to fix (never its value). This page is off in production.

## 6. Supabase sign-in URLs (5 minutes)

Do this before anyone signs in, or sign-in emails link to `localhost`. So that sign-in links send people back to the right site. In each Supabase project, **Authentication > URL Configuration**:

| Project | Site URL | Redirect URLs (click Add URL) |
|---|---|---|
| `quorum-prod` | `https://<production URL>` | `https://<production URL>/**` |
| `quorum-staging` | `https://<branch URL>` | `https://<branch URL>/**` and `https://*-<your Vercel team slug>.vercel.app/**` |

Your Vercel team slug is the last part of the branch URL before `.vercel.app` (for example, `jane-does-projects`).

## 7. Gmail sign-in emails (15 minutes)

People sign in with a 6-digit code emailed to them. Supabase sends it through a Gmail account, free up to 500 emails a day. Use a new Gmail account made for this (for example, `quorum.trips@gmail.com`) rather than your personal one: the address is visible to everyone who signs in, and its password shouldn't unlock your own mail.

1. Create the Gmail account. On it, turn on **2-Step Verification**: myaccount.google.com > Security > 2-Step Verification. Google requires this before step 2.
2. Make an app password: myaccount.google.com/apppasswords. Name it `supabase`. Google shows 16 letters once; save them in your password manager.
3. In **each** Supabase project (`quorum-staging` and `quorum-prod`), go to **Authentication > Emails > SMTP Settings**, turn on **Enable custom SMTP**, and fill in:

| Field | Value |
|---|---|
| Sender email | The Gmail address |
| Sender name | `Quorum` |
| Host | `smtp.gmail.com` |
| Port | `465` |
| Minimum interval between emails | `30` seconds |
| Username | The Gmail address |
| Password | The 16-letter app password, without spaces |

4. In each project, **Authentication > Rate Limits**: set **Rate limit for sending emails** to `100` per hour. Supabase's default after switching to custom SMTP is lower than 24 people joining at once needs.
5. In each project, **Authentication > Sign In / Providers > Email**: set **Email OTP Length** to `6`, and leave Email OTP Expiration at `3600`.
6. Supabase keeps the email templates locked until custom SMTP (step 3 above) is saved, so do this after it. In each project, **Authentication > Emails > Templates**. For both the **Confirm signup** and **Magic Link** templates, set the subject to `Your sign-in code`, switch the body to source view, and replace it with the contents of [`supabase/templates/sign-in-code.html`](../supabase/templates/sign-in-code.html) from the repository. Save each.
7. In each project, **Authentication > Sign In / Providers > Email**: turn **Secure email change** off, so a change needs only the new address's code. Then in **Emails > Templates > Change Email Address**, set the subject to `Your sign-in code` and paste the same template.
8. Send yourself a test: on the preview's sign-in page, enter your email and check that the code arrives (and check spam the first time).

## 8. Tell me it's done

Say "setup done" and which steps, if any, you skipped (step 2 waits until Dec 28). Don't send any values. I'll then:

- Run the migration workflow and confirm staging has the schema.
- Check the preview deployment reads from staging.
- Send you the exact free-tier steps (step 2) before Dec 28.
