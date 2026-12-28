# API

Sign-in, and one copy of each learner's work. Read [ADR-013](../../docs/decisions/013-accounts.md) for the reasons.

| Address          | What it does                                                              |
| ---------------- | ------------------------------------------------------------------------- |
| `GET /api/me`    | Who is signed in, and which ways to sign in exist                         |
| `POST /api/sync` | Takes this browser's changes and returns those of the learner's others    |
| `/api/auth/*`    | [Better Auth](https://better-auth.com): sign in, sign out, delete account |

`pnpm dev` runs it with a database in memory and made-up learners. `src/dev.ts` does that, and is never deployed.

## Host your own copy

`pnpm build:vercel` builds the site and this function for Vercel. Set these variables for Production:

| Variable                                   | Value                                                                       |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| `SITE_URL`                                 | The address of the site, without a slash at the end                         |
| `DATABASE_URL`                             | A Postgres database. The build creates the tables                           |
| `BETTER_AUTH_SECRET`                       | The output of `openssl rand -base64 32`                                     |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | From a [GitHub OAuth app](https://github.com/settings/developers)           |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From a [Google OAuth client](https://console.cloud.google.com/auth/clients) |

The callback addresses are `<SITE_URL>/api/auth/callback/github` and `<SITE_URL>/api/auth/callback/google`. A provider without its two variables is not offered. Without a database, the site works and does not mention accounts.
