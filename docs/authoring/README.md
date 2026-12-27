# Writing a challenge

A challenge is a folder of JSON files. You do not need to change any code. You do need to know the topic well enough to defend more than one answer.

Propose your idea in an [issue](https://github.com/sirojkhuja/proofload/issues/new?template=challenge.yml) first, so nobody writes the same one.

## Start

```sh
pnpm challenges:new rate-limiter "Design a rate limiter"
pnpm challenges:validate rate-limiter --verbose
```

The first command copies the URL shortener under a new name, so your challenge is valid from the start. Change one part at a time and validate again.

## The files

| File                 | What it holds                                                          |
| -------------------- | ---------------------------------------------------------------------- |
| `challenge.json`     | Brief, targets, traffic, available components, questions, first design |
| `scenarios/*.json`   | The tests: traffic, failures and settings                              |
| `rubric.json`        | What good reasoning looks like                                         |
| `hints.json`         | Hints, from a nudge to nearly the answer                               |
| `solutions/*.json`   | At least one `reference` and one `alternative`                         |
| `flawed/*.json`      | At least two designs that fail, with the expected failures             |
| `sample-review.json` | An example review, about one of your designs                           |

The exact format is in [`packages/challenge-schema/src/schema.ts`](../../packages/challenge-schema/src/schema.ts).

## Write it in this order

1. **Choose one mistake to make visible.** In the URL shortener, it is a cache that hides a database that is too small.
2. **Set the numbers.** Work them out by hand first. A database that handles 20 queries at a time, at 3 ms each, serves 20 ÷ 0.003 ≈ 6,700 per second.
3. **Write the flawed designs**, and check that they fail for the reason you want.
4. **Write two solutions** that differ in more than size. If you can only find one, the targets are too narrow.
5. **Set targets and the budget** so both solutions pass and brute force does not.
6. **Write the brief, rubric and hints last.**

Do not guess results. Run `--verbose` and use what the simulator measured.

## Scenarios

- Failures name a kind of component, such as `"targetKind": "cache"`, because every learner uses different ids.
- With several groups of users, `run.mix` gives each group its share of the traffic, and a target can name one group with `client`.
- `onlyWith` skips a scenario for designs without that component. A design with no cache cannot lose one.
- `overrides` change settings for one test, such as starting with an empty cache.
- `ramp` lets traffic grow evenly and stay high, and `spike` raises it at once for a while.
- Put anything the test simplifies in `limitations`. Learners see it next to the results.

## Settings and rules

- `editable` settings are whole numbers. For a share, such as a target load, set `percent: true`: the learner sees 40 and the design stores 0.4.
- `when` shows a setting only while a choice has a certain value.
- `connectionSettings` lets learners set a time limit (`timeoutMs`), retries and a `fallback` on connections. Without it, they cannot.
- Targets for background jobs (`job_finish_rate`, `job_delay_p95_ms`) apply only to designs with a queue.
- If a design has several stores, each one that is read must also be written. This stops designs that read from a store nobody fills.

## Rubric

Describe reasoning, not products. "Explains what happens to the database when the cache fails" is good. "Uses Redis" is not.

If the simulator cannot test something, such as whether data is up to date, say so in the rubric and ask about it in a question.

## What the simulator cannot do

It does not model bandwidth, CPU, memory or the content of data, and its components are generic. See the [engine notes](../architecture/upstream-integration.md). Do not promise a test it cannot run.

## When something is wrong

Errors name the file and the exact place:

```text
scenarios/cache-down.json#/faults/0/targetKind: "cache" is not available in this challenge
flawed/cache-only.json#/expected: also failed: requirement success-peak in peak
```

## Lessons

A lesson is one file in `content/lessons`, with a before-and-after experiment. Write down the numbers that the simulator measured. `pnpm test` runs both designs again and compares.

## Playground examples

The playground’s components and starting examples are in `content/playground/playground.json`. Unit tests check that every component can be simulated and that every example works under its normal traffic.

The same file has the questions and the rubric for every playground design. They must fit any system, because the learner chooses the goal.

## Other languages

Write in English. Your texts show up as missing in the [translations](../translating/README.md), and stay English until somebody translates them.

## Before you open a pull request

- [ ] `pnpm challenges:validate <id>` passes
- [ ] Each target is measurable and has a unit
- [ ] Both solutions say when to prefer them and what they cost
- [ ] Someone else has tried it
- [ ] A company's name appears only with a public source
- [ ] Nothing comes from a confidential interview

When you change a published challenge in a way that affects results, raise its `version`. Learners are then asked to test their design again.
