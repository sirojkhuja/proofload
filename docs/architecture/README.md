# Architecture

Proofload is a static website. The simulation, checks and storage all run in the browser. An optional server only handles sign-in and keeps a copy of a learner's work, so several devices stay the same.

## From a design to a review

```mermaid
flowchart LR
  C[Challenge files] --> W[Workspace]
  W -->|design document| R[Structure rules]
  W -->|design document| S[Simulator in web workers]
  R --> O[Pass or fail]
  S --> O
  R --> E[Evidence list]
  S --> E
  O --> E
  A[Learner's answers] --> E
  E --> AI[AI review, optional]
  AI --> V[Evidence check]
  V --> P[Review page]
  O --> P
```

## The boundaries that matter

1. **The design document is the source of truth.** The canvas only draws it.
2. **Only `simulator-adapter` knows the engine.** Everything else uses our own evidence types.
3. **Code decides pass or fail.** The AI's response format has no field for it.
4. **AI statements are claims until checked.** `review-contracts` removes any that cite unknown evidence, name unknown components or state a number that is not in the evidence.
5. **Files are data.** Challenges and imported designs are checked against strict schemas and never executed.

## How packages depend on each other

```mermaid
flowchart BT
  domain
  review-contracts --> domain
  challenge-schema --> domain
  challenge-schema --> review-contracts
  simulator-adapter --> challenge-schema
  evaluator --> simulator-adapter
  challenge-loader --> evaluator
  ai-review --> evaluator
  persistence --> evaluator
  web --> challenge-loader
  web --> ai-review
  web --> persistence
  web -.->|HTTP only| api
```

Packages never import from `apps/web`.

## Accounts

```mermaid
flowchart LR
  P[Pages] <--> D[(Browser storage)]
  D <-->|changes, latest wins| A["/api/sync"]
  A <--> N[(Postgres)]
```

Pages only ever use the browser's storage, so they work without an account or a connection. `packages/persistence` records what changed, `apps/web/src/account` exchanges it, and `apps/api` stores it. [ADR-013](../decisions/013-accounts.md) explains why.

## What the evidence check cannot do

It catches made-up numbers, components and tests. It does not understand meaning, so a review can cite real evidence and still draw a poor conclusion. It also accepts a number that appears anywhere in the evidence with the same unit, even if it belongs to another component. The [evaluation set](../../evals/README.md) exists to measure these mistakes.

## Reproducing a result

Each result records the engine version, the scenario version, the seed and a hash of the design. The same four give the same numbers. Moving or renaming a component does not change the hash.

## More

- [Decision records](../decisions/README.md)
- [How we reuse the LoadSketch engine](upstream-integration.md)
- [Writing a challenge](../authoring/README.md)
