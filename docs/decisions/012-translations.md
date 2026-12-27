# ADR-012: One folder for each language, with English text as the key

- **Date:** 27 December 2026
- **Status:** Accepted

## Context

We want to offer Russian and Uzbek first, and other developers should be able to add their own language without knowing the code. Challenges, lessons and simulator messages change often, and a translation must never block or break them.

## Decision

- A language is a folder in `content/translations`. The site, the page generator and the checks find it by themselves.
- The English text is the key. A reviewer sees both languages side by side, and a changed English text shows up as missing instead of staying wrong.
- Missing texts are shown in English. Only mistakes, such as a lost placeholder, fail the build.
- Every language has its own addresses, such as `/ru/playground/`, so links and search engines work. The language never changes while a page is open.
- Saved work, shared rules and simulator results stay in English, and are translated when they are shown. A learner can change the language at any time.
- The simulator returns finished English sentences, and we do not edit its code. `Language.message` compares them with a list of known sentences to find the names and numbers inside.

## Consequences

- We need no translation library, and a page loads only the texts it needs.
- Fixing a typing mistake in English also makes its translations count as missing.
- The same English text has the same translation everywhere. A note such as `@@step` separates two meanings.
- An update of the simulator can bring new sentences. They stay English until somebody adds them to the list.
- The AI reviewer gets the learner's language, and the evidence check reads numbers with a decimal comma. We have not evaluated reviews in other languages.
