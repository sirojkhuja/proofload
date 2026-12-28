# ADR-013: Optional accounts, on Vercel with Postgres

- **Date:** 28 December 2026
- **Status:** Accepted. Replaces the hosting part of [ADR-004](004-vite-static-site.md) and extends [ADR-009](009-local-storage.md)

## Context

Work was saved in one browser only. Learners could move it with a file, but two devices never stayed the same. That needs a server, and GitHub Pages has none.

## Decision

- Host the site on Vercel, still as static files, with one small Node.js function under `/api`. CI starts the deployment after all checks pass.
- Sign in with GitHub or Google, using [Better Auth](https://better-auth.com). The data is in our own Postgres database, on Neon.
- The browser stays the place where work is read and written. The server keeps a copy, and `POST /api/sync` exchanges changes. For each draft, attempt or finished lesson, the latest change wins.
- The server never looks inside the work. The browser checks everything it receives, like an imported file.

## Consequences

- Everything works without an account, without a connection, and on a static host. There, the site does not mention accounts.
- Two devices that change the same design at the same time keep only the latest version. Attempts are separate items, so none are lost.
- Chart data is not sent, because it is large. On another device, a result shows its numbers, and running the test again brings the chart back.
- We now hold personal data: name, email address and work. We do not store provider tokens, pictures, IP addresses or browser names. Deleting an account deletes its rows at once.
- Signing out empties the browser, because it may be shared.
- An account can hold 3,000 items and 30 MB.

## Rejected

- **A hosted sign-in service:** less code, but it holds the learners' data and adds another company.
- **Email and password:** we would have to protect passwords and send emails.
- **Merging two versions of a design:** hard to explain, and rarely needed by one person.
