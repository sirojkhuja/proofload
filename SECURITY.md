# Security

## Report a problem

Please [report it privately on GitHub](https://github.com/sirojkhuja/proofload/security/advisories/new). Do not open a public issue.

Include the steps to reproduce it and what an attacker could do. We aim to reply within a week. This is a volunteer project, so fixes can take longer. We will credit you if you want.

Only the latest version, on the `main` branch and the public site, gets security fixes.

## What matters most

- Anything that exposes a learner's API key
- A challenge or design file that runs code in the page
- Reading or changing another learner's work or account
- Learner text that makes the AI review show false results

## How the app protects learners

- Accounts are optional. Without one, work is saved only in the learner's browser.
- With an account, the server stores a name, an email address and the learner's work. It stores no provider tokens, IP addresses or passwords. Every request for work is limited to the signed-in learner.
- The browser checks work from the server against the same schemas as an imported file.
- An API key is kept in memory for the visit. It is not saved, logged or put in a URL, and it is sent only to the AI provider.
- The page's Content Security Policy allows connections only to the site itself and `api.anthropic.com`.
- Design and challenge files are checked against strict schemas and size limits. They are never executed.

A key used in a browser can still be read by a malicious extension. Use a key with a low spending limit, and delete it when you are done.
