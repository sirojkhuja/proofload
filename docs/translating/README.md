# Translating Proofload

Each language is one folder in [`content/translations`](../../content/translations). The site finds the folders by itself, so you never change any code. Everything you have not translated yet stays English, so you can stop and open a pull request at any point.

## Add a language

```sh
pnpm translations new de "Deutsch" "German"
pnpm dev
```

The first value is the [language code](https://en.wikipedia.org/wiki/List_of_ISO_639_language_codes) and becomes part of the address: `/de/`. Then come the name in the language itself and in English.

The `numbers` in `language.json` say how your language writes 1,234.5. Check them. If your language does not group digits by three, remove them, and the browser decides.

The command creates every file with empty translations. Fill them in, and reload the page to see the result:

```json
{
  "Undo": "Rückgängig",
  "Redo": ""
}
```

The English text on the left is the key. Never change it.

## Where to start

| File                                  | What it holds                                              | Shown on                  |
| ------------------------------------- | ---------------------------------------------------------- | ------------------------- |
| `language.json`                       | Name, locale, and whether a person has reviewed everything | Language menu             |
| `interface.json`                      | Buttons, headings, measurements and errors                 | Every page                |
| `catalogue.json`                      | Titles and summaries                                       | Home page, search engines |
| `components.json`                     | Components and their settings                              | Every design              |
| `simulator.json`                      | What the diagram check and the simulator say               | Every design              |
| `shared.json`                         | Texts that several challenges use                          | Challenges and lessons    |
| `challenges/*.json`, `lessons/*.json` | One challenge or lesson each                               | That page                 |

Translate `interface.json` first, then `components.json`, because they decide your vocabulary. After that, every challenge and lesson is a separate, small job that different people can share.

## Rules

- Keep `{names}` in curly brackets exactly as they are. The site puts a value there. You can move them.
- Keep tags such as `<a>…</a>`, around the words that should be the link.
- `@@step` at the end of an English text is a note for you: this word is the name of a step. Leave the note out of your translation.
- Keep every number, but write it the way your language does: 6,700 or 6 700.
- In `simulator.json`, `{name}` can be any name the learner chose. Write sentences that stay correct with every name.
- Translate the meaning, not the words. It should read as if an engineer wrote it in your language.

Some texts change with a number. They have one line for each form that your language needs:

```json
"{n} points": {
  "one": "{n} балл",
  "few": "{n} балла",
  "many": "{n} баллов",
  "other": "{n} балла"
}
```

## Check your work

```sh
pnpm translations           # progress of every language, and mistakes
pnpm translations check de  # also lists what is missing
pnpm translations sync de   # after the English changed: adds new texts, removes old ones
```

CI runs the first command. Missing texts are fine. A lost `{name}` is a mistake and stops the build. "Look at" lines are only hints, for example when a number looks different.

Set `reviewed` to `true` in `language.json` when a person who knows the language and the topic has read everything. Until then, the home page says that nobody has checked the translation.

## When you write English texts

- In code, write `t('Undo')`, or `rich('Read <a>the guide</a>.', …)` for a link inside a sentence. Use `plural(n, '{n} point', '{n} points')` for numbers. Always pass plain strings, because the check looks for them in the code.
- Never build a sentence from pieces. Other languages have another word order.
- New sentences in the rules or the simulator adapter also belong in the `messages.ts` file next to them. `pnpm challenges:validate` finds the ones you forget.
- You do not have to translate a new text yourself.

## Not supported yet

The site has not been designed or tested for languages that are written from right to left. If you want to add one, please open an issue first.
