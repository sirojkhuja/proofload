<p align="center"><img src="apps/web/public/favicon.svg" width="88" height="88" alt="Proofload logo"></p>
<h1 align="center">Proofload</h1>
<p align="center">Learn system design by building an architecture, testing it under load and defending your choices.</p>
<p align="center">
  <a href="https://sirojkhuja.github.io/proofload/"><b>Try it in your browser</b></a> ·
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

No account is needed. Your work stays in your browser.

In **Test → Your attempts**, choose **Compare attempts** to see two saved results and their complexity points. The table flags differences in challenge or engine version.

## Project status

Early. There are two complete challenges, a URL shortener and a rate limiter, and more are [planned](ROADMAP.md).

We have **not yet shown** that these reviews help people learn. The [experiment](evals/README.md) to find out is ready to run, and we are looking for reviewers and learners to take part.

## Run it yourself

You need Node.js 22.18 or newer and [pnpm](https://pnpm.io/installation) 10.

```sh
git clone https://github.com/sirojkhuja/proofload.git
cd proofload
pnpm install
pnpm dev
```

## Contribute

You can help without writing code:

- [Write a challenge](docs/authoring/README.md). It is a folder of files, and a command checks it for you.
- [Report a result or explanation](https://github.com/sirojkhuja/proofload/issues/new?template=content.yml) that seems wrong.
- Review the [evaluation cases](evals/README.md), if you have system design experience.

For code, read the [contributing guide](CONTRIBUTING.md) and the [architecture](docs/architecture/README.md).

## Limits

The simulator is for learning, not for capacity planning. It shows cause and effect, and it is good for comparing two designs under the same traffic. It does not model bandwidth, CPU, memory or the content of data. Do not use its numbers to size a real system.

## Credits

The simulation engine is from [LoadSketch](https://github.com/minchenlee/loadsketch) by Minchen Lee, used under the MIT licence. See [third-party notices](THIRD_PARTY_NOTICES.md).

Proofload is available under the [MIT licence](LICENSE).
