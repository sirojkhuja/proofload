# ADR-004: Build a static site with Vite and host it on GitHub Pages

- **Date:** 26 December 2026
- **Status:** Accepted. [ADR-013](013-accounts.md) moved the hosting to Vercel

## Context

Everything runs in the browser. The plan suggested Next.js, or Vite if search pages are not a priority.

## Decision

Use Vite and React. The build writes a separate HTML file for each challenge, with its own title and description. GitHub Actions deploys `main` after all checks pass.

## Consequences

- Hosting is free, needs no extra account, and anyone can reproduce it in a fork.
- Search engines see titles and descriptions, but not the full brief. If search traffic matters later, we can render the brief at build time.
- GitHub Pages cannot send custom headers, so the security policy is a `meta` tag. That tag cannot stop other sites from embedding the page.

## Rejected

- **Next.js:** its server features are not needed, and it adds complexity to a static build that uses web workers.
