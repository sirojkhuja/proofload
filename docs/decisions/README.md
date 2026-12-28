# Architecture decision records

Short records of decisions that are hard to reverse. Copy the format of an existing record, use the next number, and link it here.

| Record                                 | Decision                                                   |
| -------------------------------------- | ---------------------------------------------------------- |
| [ADR-001](001-separate-application.md) | Build a separate application                               |
| [ADR-002](002-vendor-the-engine.md)    | Vendor a pinned copy of the LoadSketch engine              |
| [ADR-003](003-design-format.md)        | Use the LoadSketch design format in our own envelope       |
| [ADR-004](004-vite-static-site.md)     | Build a static site with Vite on GitHub Pages              |
| [ADR-005](005-web-workers.md)          | Run each scenario in its own web worker                    |
| [ADR-006](006-evidence-check.md)       | Check every AI statement against an evidence list          |
| [ADR-007](007-own-api-key.md)          | Use the learner's own API key, for one visit               |
| [ADR-008](008-challenges-as-files.md)  | Keep challenges as validated files under MIT               |
| [ADR-009](009-local-storage.md)        | Save work in IndexedDB                                     |
| [ADR-010](010-pass-or-fail.md)         | Decide pass or fail with rules and measurements only       |
| [ADR-011](011-share-links.md)          | Put shared playground designs in the link itself           |
| [ADR-012](012-translations.md)         | One folder for each language, with English text as the key |
| [ADR-013](013-accounts.md)             | Optional accounts, on Vercel with Postgres                 |
