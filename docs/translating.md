# Spawning translator subagents

Shared reference for the `adding-translation-key` and `translation-audit` skills: how an agent delegates Vexl string translation to subagents. Translation is always subagent work — the orchestrating agent prepares inputs and verifies, it does not translate.

## Model by harness

Spawn through the current harness's native subagent mechanism, with the model that harness runs cheapest at quality:

| Harness       | Translator model            |
| ------------- | --------------------------- |
| Claude Code   | Opus                        |
| Cursor        | Gemini Flash                |
| Codex / GPT   | sol                         |
| anything else | inherit the session default |

## Fan-out

- **New or changed keys in a PR** (inline flow): spawn **one** subagent carrying all keys and all target locales — one mind keeps terminology consistent across locales for the same string.
- **Audit** (parity repair): spawn one subagent **per locale**, in parallel — each carries only its locale's gap list. When the whole scope is a handful of keys, one subagent for all locales (the inline shape) does the job instead.

## Target locales

The shipped locales are `APP_LOCALES` in `packages/localization/scripts/generateTranslations.mjs`; translate into every one of them except `en`. `EXTRA_LOCALES` are committed but unshipped and are never translated (see `packages/localization/README.md`).

## The subagent's prompt must carry

1. An instruction to read `docs/brand-narrative/translator-brief.md` **first** — voice, glossary, the terms that are never translated.
2. The work items with group file, key, English value and any previous English value. Send plural families together, even when only one form changed. Identify the number that selects the form, explain other placeholders and state whether zero can appear.
3. The target locale(s).
4. The translator rules below, or a pointer to this section.

## Count-dependent copy

Read the call site and the whole sentence. Check nouns, verbs, adjectives and pronouns, including surrounding text, accessibility labels and notifications. A count may be preformatted, named `total`, or displayed in a separate heading.

- Use English `key_one` and `key_other` for each message that depends on a quantity. Remove the old bare key and update all callers. Keep the whole phrase together so translators can change word order and agreement.
- In the mobile app, call `t` with the base key and the raw numeric `count`. It selects the form and formats `{{count}}` for the locale. Avoid manual suffixes, choosing a form with `n === 1`, or passing a formatted string as `count`.
- In “Using 1 of 2 contacts”, the total controls “contacts”. Use `t('contactPreferences.usage.using', {count: total, used: formatInteger(used, locale)})`. Give the fully selected message its own family so it can say “Using 1 contact”. If two nouns depend on different numbers, translate each count separately and interpolate the result into the enclosing message.

## Translator rules

- Write translations directly into `packages/localization/locales/<locale>/<group>.json`, placing each key at the same position it has in the `en` file.
- Preserve placeholder names and secondary values such as `{{used}}` in every form. Only omit `{{count}}` in `_one` when the wording expresses one and no other displayed value selects it. Keep numeric counters numeric. Never introduce placeholders or add digit grouping in the translation.
- Translate the whole family into the target language's CLDR cardinal categories. Look them up with `node -e "console.log(new Intl.PluralRules('cs').resolvedOptions().pluralCategories)"`. Czech, Slovak and Polish need `_one`, `_few`, `_many` and `_other`. Japanese and Chinese need only `_other`. Check the grammar of each complete phrase, including case after prepositions.
- Check zero separately. Portuguese `pt` selects `_one` for 0, so include an explicit `_zero` wherever 0 can appear (“0 ofertas”). Preserve and refresh existing zero overrides even when only the English singular changed.
- `infoPlist` is in scope like any other group. Legal documents (terms of use, privacy policy, child safety) are not in this package; they are published from the backoffice through content-service.

## Verify

After the subagent(s) finish, run `pnpm check:translations` in `packages/localization` and resolve errors for your keys. The checker verifies structure and placeholders. Review actual wording for 0 where shown, 1, 2, 5 and a grouped value such as 12,345 in English and a language with more categories such as Czech. Check partial and full progress, especially 0 of 1 and 1 of 2, and use the same wording for visible and accessible text where they convey the same information.
