# ADR-009: Save work in IndexedDB

- **Date:** 26 December 2026
- **Status:** Accepted. [ADR-013](013-accounts.md) adds an optional copy in an account

## Decision

Save the current draft and the last 30 attempts for each challenge in IndexedDB. Each upgrade of the database adds one migration step. Saved designs are checked again when they are loaded.

## Consequences

- Work survives a reload without an account, but does not move between devices. Learners can export it and import the file in another browser. Imported work is checked against a schema, and never replaces a newer draft.
- Passed challenges and finished lessons are saved separately, so they stay when old attempts are removed.
- Clearing browser data deletes it. If the browser blocks storage, the app still works and says that it is not saving.
- Attempts are stored without chart data, to save space.
