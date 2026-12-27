# Evaluating the AI review

The main idea behind Proofload is that a review is better when it can see measured results. This folder is how we find out whether that is true.

**Status:** the cases and tools are ready. The experiment has not been run, and the labels are drafts by one author. Do not claim that evidence improves reviews until the steps below are done.

## The cases

`cases.json` has 20 answers to the URL shortener challenge.

| Category                        | Cases |
| ------------------------------- | ----: |
| Structural or capacity mistakes |     5 |
| Capacity and bottleneck         |     4 |
| Availability and failure        |     3 |
| Consistency and stale data      |     3 |
| Valid but unusual designs       |     3 |
| Good designs with clear reasons |     2 |

`pnpm evals:check` runs every design through the simulator and confirms that it passes or fails as labelled. It is free and runs in CI.

## Running the experiment

1. Ask two experienced engineers to review the labels. Resolve disagreements, then set `labelStatus` to `reviewed`.
2. Set `ANTHROPIC_API_KEY` and run `pnpm evals:run --yes`. It sends 40 requests and costs money.
3. Give `blind-review.md` from the new folder in `evals/runs` to the reviewers. Keep `blind-key.json` to yourself until they finish.
4. Ask five learners which review helped them more, and give them a follow-up task.
5. Write the results in `evals/reports`, including the counts, the model, the prompt version and the disagreements.

## What counts as success

| Measure                                 | Target      |
| --------------------------------------- | ----------- |
| Known issues found                      | 16 of 20    |
| Valid designs unfairly criticised       | At most 2   |
| Shown findings that cite real evidence  | All of them |
| Learners who prefer the evidence review | 4 of 5      |

The set has 15 cases with a known issue, so "16 of 20" from the original plan cannot be scored as written. Until the maintainers agree on a new target, report the count out of 15 next to the number of good designs handled fairly out of 5.

Five learners give an early signal, not proof.

## When to run it again

The cases cover the URL shortener only. Reviews of playground designs use an extra part of the prompt, and have no cases yet.

Run it after any change to the prompt, the model, a rubric or the simulator adapter. Compare the results with the last report before releasing the change.
