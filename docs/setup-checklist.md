# Setup checklist

Everything needed to run Quorum on free tiers, in the order to do it. About an hour in total. Never paste a key, token, or password into chat; each one goes straight into the place named below. Keep a copy of each in your password manager.

Two environments:

- **Production** serves the cabin trip. Vercel production deployment (from `main`) plus the `quorum-prod` Supabase project.
- **Preview** serves every push to the development branch, and the Telegram test with 4 to 6 testers. Vercel preview deployments plus the `quorum-staging` Supabase project. Previews never touch production data.

The Telegram bot lives on Preview only, because the cabin group uses the web app and the bot test uses a test trip on staging data.

## 1. Anthropic API key (5 minutes)

1. Go to console.anthropic.com and sign in.
2. **Billing**: add $5 of credit.
3. **Settings > Limits**: set the monthly spend limit to $10.
4. **API Keys > Create Key**. Name it `quorum`. Copy it into your password manager now; the console shows it once. It goes into Vercel in step 5.

## 2. Telegram bot (5 minutes)

1. In Telegram, open a chat with **@BotFather** (blue check mark).
2. Send `/newbot`. For the name, send `Quorum Test`. For the username, send something ending in `bot`, such as `quorum_trip_test_bot`. Try another if it's taken.
3. BotFather replies with the token (digits, a colon, then letters). Save it in your password manager.
4. Leave privacy mode alone (don't send `/setprivacy`), and never make the bot an admin in a group. The bot sets its own command list when it first starts.
5. Note the username without the @. That's `TELEGRAM_BOT_USERNAME`.
6. Make a webhook secret: on your Mac, open Terminal and run `openssl rand -hex 32`. Save the output as `TELEGRAM_WEBHOOK_SECRET`.

Don't create the test Telegram group yet; that happens at the live test.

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
3. Import `trip-planner`. Project name: `quorum-trips` (this becomes `quorum-trips.vercel.app` if it's free; any name works). Framework: Next.js (detected). Leave build settings and environment variables as they are and click **Deploy**. The first production build may fail because `main` doesn't have the app yet. That's expected.
4. **Settings > Environment Variables**. Add each row below. For each, type the name, paste the value, untick the environments it doesn't belong to, and tick **Sensitive** where marked. Where a row lists two values, add the variable twice, once per environment. Never tick Development.

| Name | Production | Preview | Sensitive |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Prod project URL | Staging project URL | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Prod publishable key | Staging publishable key | No |
| `SUPABASE_SECRET_KEY` | Prod secret key | Staging secret key | Yes |
| `ANTHROPIC_API_KEY` | The key from step 1 | The same key | Yes |
| `CRON_SECRET` | Output of `openssl rand -hex 32` (a new one) | Leave unset | Yes |
| `TELEGRAM_BOT_TOKEN` | Leave unset | Token from step 2 | Yes |
| `TELEGRAM_BOT_USERNAME` | Leave unset | Username from step 2, no @ | No |
| `TELEGRAM_WEBHOOK_SECRET` | Leave unset | Secret from step 2.6 | Yes |

5. **Settings > Deployment Protection**: turn **Vercel Authentication** off. Otherwise Vercel asks every tester, and Telegram's webhook, to log in to Vercel before they can open a preview. Previews hold only staging test data, and their URLs are long and unguessable.
6. **Deployments** tab: open the latest deployment of branch `claude/loving-darwin-0qgch0` (push a commit or wait for my next one if there isn't one) and click **Redeploy** so it picks up the variables. Copy two URLs and save them:
   - **Production URL**: Settings > Domains, the `.vercel.app` domain.
   - **Branch URL**: on that preview deployment, the domain under Domains that contains `git-claude-loving-darwin`. It stays the same across pushes.

## 6. Supabase sign-in URLs (5 minutes)

So that sign-in links send people back to the right site. In each Supabase project, **Authentication > URL Configuration**:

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
6. In each project, **Authentication > Emails > Templates**. For both the **Confirm signup** and **Magic Link** templates, set the subject to `Your sign-in code`, switch the body to source view, and replace it with the contents of [`supabase/templates/sign-in-code.html`](../supabase/templates/sign-in-code.html) from the repository. Save each.
7. Send yourself a test: on the preview's sign-in page, enter your email and check that the code arrives (and check spam the first time).

## 8. Tell me it's done

Say "setup done" and which steps, if any, you skipped. Don't send any values. I'll then:

- Run the migration workflow and confirm staging has the schema.
- Check the preview deployment reads from staging.
- Register the Telegram webhook myself once the bot code is on the preview. It needs no secret from you: the endpoint only ever points Telegram at its own deployment.
