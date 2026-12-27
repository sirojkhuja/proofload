# ADR-011: Put shared playground designs in the link itself

- **Date:** 27 December 2026
- **Status:** Accepted

## Context

Learners want to show a design to somebody else. The site has no server and no accounts.

## Decision

A share link contains the whole design and its traffic, compressed, in the part of the address after `#`. Browsers do not send that part to a server. The page checks the content with the same schema as an imported file, and stops unpacking when it becomes larger than a design may be.

## Consequences

- Sharing works without a server, and nobody else can list shared designs.
- A link cannot be changed or withdrawn. A changed design needs a new link.
- Links are long, and some chat apps may cut them off. Export and import are the alternative.
