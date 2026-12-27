# Contributing to Proofload

Thank you for helping. You do not need to know the whole codebase, and you can contribute without writing code.

## Ways to help

| You want to                             | Start here                                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| Fix a mistake in a challenge            | Edit the file in `content/challenges` and open a pull request                                |
| Write a challenge                       | [Authoring guide](docs/authoring/README.md). Propose it in an issue first                    |
| Add or improve a language               | [Translation guide](docs/translating/README.md). No code needed                              |
| Review the labels in the evaluation set | [Evaluation guide](evals/README.md)                                                          |
| Fix a bug or add a feature              | [Open issues](https://github.com/sirojkhuja/proofload/issues). For a large change, ask first |

## Set up

You need Node.js 22.18 or newer (24 recommended) and [pnpm](https://pnpm.io/installation) 10.

```sh
git clone https://github.com/sirojkhuja/proofload.git
cd proofload
pnpm install
pnpm dev
```

Open the address it prints. No API key is needed.

## Check your work

```sh
pnpm check                  # format, lint, types and unit tests
pnpm challenges:validate    # runs every challenge through the simulator
pnpm translations           # finds mistakes in translations
pnpm evals:check            # confirms the evaluation cases
pnpm test:e2e               # browser tests, using your installed Chrome
```

CI runs all of these on every pull request.

## Where things are

| Folder                       | What it does                                     |
| ---------------------------- | ------------------------------------------------ |
| `apps/web`                   | The website                                      |
| `content/challenges`         | Challenges, as JSON files                        |
| `content/translations`       | One folder for each language                     |
| `packages/domain`            | Shared types: designs, metrics and evidence      |
| `packages/challenge-schema`  | The format of challenge files                    |
| `packages/challenge-loader`  | Loads and verifies challenges                    |
| `packages/simulator-adapter` | The only package that uses the simulation engine |
| `packages/evaluator`         | Rules, pass or fail, and the evidence list       |
| `packages/review-contracts`  | Checks AI reviews against the evidence           |
| `packages/ai-review`         | The review prompt and AI provider                |
| `packages/persistence`       | Saves work in the browser                        |

[Architecture](docs/architecture/README.md) explains how they fit together.

## Rules that keep reviews trustworthy

- AI never decides pass or fail, and never supplies a measurement.
- Do not add a metric unless the engine really measures it.
- Do not edit files in `packages/simulator-adapter/vendor`. A test will fail.
- If you change the review prompt, raise `PROMPT_VERSION` and say how you evaluated it.
- Never log, store or commit an API key or a learner's answers.

## Pull requests

- Keep each one about a single change.
- Start commit messages with a type, such as `feat:`, `fix:`, `docs:` or `test:`.
- Add a test for new behaviour and for every bug you fix.

### If you used AI

AI tools are welcome. Please say so in the pull request, in one sentence: which tool, and what it did. Spelling and autocomplete do not count.

- Read and test everything it wrote. You should be able to explain every change yourself.
- For a translation, say whether a native speaker has read it.
- Do not let an agent open pull requests, issues or comments that no person has read.

Saying that you used AI never counts against you. It tells reviewers where to look more carefully.

By contributing, you agree that your work is shared under the [MIT licence](LICENSE), and that you have the right to share it. Do not submit confidential interview questions.

Please follow the [code of conduct](CODE_OF_CONDUCT.md).
