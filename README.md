<p align="center"><img src="apps/web/public/favicon.svg" width="88" height="88" alt="Proofload logo"></p>
<h1 align="center">Proofload</h1>
<p align="center">Learn system design by building an architecture, testing it under load and defending your choices.</p>
<p align="center">
  <a href="https://proofload-learn.vercel.app/"><b>Try it in your browser</b></a> ·
  <a href="CONTRIBUTING.md">Contribute</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>
<p align="center">
  <a href="https://github.com/sirojkhuja/proofload/actions/workflows/ci.yml"><img src="https://github.com/sirojkhuja/proofload/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-0c5c4c" alt="MIT licence"></a>
</p>

![A cached design during the cache failure test: the cache is down, the database is full and requests are failing](docs/images/cache-failure.png)

In engineering, a **proof load** is a test load applied to a structure to prove that it holds. Proofload does the same for your system designs.

## How it works

1. **Predict** what will break.
2. **Build** a design from load balancers, services, caches, databases, queues and more.
3. **Test** it with normal traffic, peak traffic and failures. Watch requests move and queues grow.
4. **Explain** your choices in a few sentences.
5. **Review** the evidence, compare other valid designs and try again.

A simulator measures the results, and fixed rules decide whether your design passes. If you add your own Anthropic API key, an AI reviewer can also assess your reasoning. It must cite measured evidence, and statements that do not match it are removed.

## Challenges

| Challenge                                                                                                       | What breaks                                |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| [Send an email for every order](https://proofload-learn.vercel.app/challenges/order-emails/)                    | Customers wait for slow work               |
| [Be ready for the lunch rush](https://proofload-learn.vercel.app/challenges/lunch-rush/)                        | New servers arrive too late                |
| [Deliver photos to millions of visitors](https://proofload-learn.vercel.app/challenges/photo-sharing/)          | Large files fill the database              |
| [Protect an API from one noisy client](https://proofload-learn.vercel.app/challenges/rate-limiter/)             | One client takes all the capacity          |
| [Design a URL shortener](https://proofload-learn.vercel.app/challenges/url-shortener/)                          | A cache hides a database that is too small |
| [Keep taking bookings when the database crashes](https://proofload-learn.vercel.app/challenges/database-crash/) | A copy exists, but nobody uses it          |
| [Stay open when a partner is slow](https://proofload-learn.vercel.app/challenges/slow-partner/)                 | Waiting requests block all others          |
| [Store every message of a chat app](https://proofload-learn.vercel.app/challenges/chat-messages/)               | Replicas do not help with writes           |
| [Show live scores to every fan](https://proofload-learn.vercel.app/challenges/live-scores/)                     | Everyone asks when a cached page expires   |
| [Build a news feed](https://proofload-learn.vercel.app/challenges/news-feed/)                                   | The slow work happens at the wrong moment  |

## Lessons

Five [short lessons](https://proofload-learn.vercel.app/lessons/capacity/) explain one idea each: capacity, copies for reads, writes, waiting and queues. Their numbers come from the simulator, and tests measure them again on every change.

In **Test → Your attempts**, choose **Compare attempts** to see two saved results and their complexity points. The table flags differences in challenge or engine version.

## Playground

In the [playground](https://proofload-learn.vercel.app/playground/), you can draw any system from 16 components, choose the traffic, and break parts of it. Copy a link to share your design: the link contains the whole design, so the link works without an account.

Every test is saved as an attempt, so you can compare two versions of an idea. Say what your system is for, and you can check your reasoning or ask for an optional AI review against your own goal.

## Your progress

The [progress page](https://proofload-learn.vercel.app/progress/) shows which challenges you passed and which lessons you finished. No account is needed. Your work stays in your browser, and you can export it and import it in another one.

If you want the same work on every device, you can sign in with GitHub or Google. The [privacy page](https://proofload-learn.vercel.app/privacy/) says what is stored. You can delete your account at any time.

## Languages

[English](https://proofload-learn.vercel.app/), [Русский](https://proofload-learn.vercel.app/ru/) and [Oʻzbekcha](https://proofload-learn.vercel.app/uz/). AI wrote the Russian and Uzbek texts, and native speakers have not reviewed them yet. You can [add your language](docs/translating/README.md) without changing any code.

## Project status

Early. There are ten complete challenges and a playground. See the [roadmap](ROADMAP.md) for what comes next.

We have **not yet shown** that these reviews help people learn. The [experiment](evals/README.md) to find out is ready to run, and we are looking for reviewers and learners to take part.

## Run it yourself

You need Node.js 22.18 or newer and [pnpm](https://pnpm.io/installation) 10.

```sh
git clone https://github.com/sirojkhuja/proofload.git
cd proofload
pnpm install
pnpm dev
```

Accounts work locally without any setup: both buttons sign in a made-up learner, and the database lives in memory. To host your own copy with accounts, see [`apps/api`](apps/api/README.md).

## Contribute

You can help without writing code:

- [Write a challenge](docs/authoring/README.md). It is a folder of files, and a command checks it for you.
- [Add your language](docs/translating/README.md) or improve a translation. One command creates the files.
- Add an example to the playground, in [`content/playground/playground.json`](content/playground/playground.json).
- [Report a result or explanation](https://github.com/sirojkhuja/proofload/issues/new?template=content.yml) that seems wrong.
- Review the [evaluation cases](evals/README.md), if you have system design experience.

For code, read the [contributing guide](CONTRIBUTING.md) and the [architecture](docs/architecture/README.md).

## Limits

The simulator is for learning, not for capacity planning. It shows cause and effect, and it is good for comparing two designs under the same traffic. It does not model bandwidth, CPU, memory or the content of data. Do not use its numbers to size a real system.

## Credits

The simulation engine is from [LoadSketch](https://github.com/minchenlee/loadsketch) by Minchen Lee, used under the MIT licence. See [third-party notices](THIRD_PARTY_NOTICES.md).

Proofload is available under the [MIT licence](LICENSE).
