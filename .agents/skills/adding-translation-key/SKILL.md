---
name: adding-translation-key
description: How to add or change a user-facing string in the Vexl app and translate it into all shipped locales. Use whenever adding or modifying user-facing strings in apps/mobile (any text passed to t(), Typography content, notification copy, etc.).
---

# Adding or changing a translation key

Translations live in `packages/localization/locales/<locale>/<group>.json` — flat JSON with literal dotted keys (`"offerForm.next": "Next"`), i18next `{{variable}}` interpolation. English is the source of truth for meaning, and agents write every shipped locale themselves: a PR that adds or changes copy carries its own translations, and CI blocks it otherwise.

## Steps

1. **Write the English copy in `packages/localization/locales/en/<group>.json`.**
   - New copy must follow the Vexl voice — `docs/brand-narrative/` (start with `voice-and-personality.md` and `terminology-and-glossary.md`).
   - Reuse an existing key if the exact string already exists for the same meaning (search `locales/en/` first). Check the call sites for quantities, including preformatted numbers, progress labels, accessibility text and notifications. Follow [the plural rules](../../../docs/translating.md#count-dependent-copy) even when the old key has no `{{count}}`.
   - Pick the file matching the feature area (`offers.json`, `chat.json`, `settings.json`, …); the key's first dot-segment should fit the file's existing key families. Only create a new group file for a genuinely new feature area, with no hyphens in the name. Place the key next to related keys, not at the end of the file.
2. **Run `pnpm generate` in `packages/localization`** and commit the regenerated `src/translations.ts` together with the JSON — that makes the key available and type-checked at `t()` call sites.
3. **Translate.** Spawn one translator subagent covering all new and changed keys across all shipped locales. Re-translate changed English values even when the keys already exist. Follow `docs/translating.md`. When either English plural form changes, send both forms, the meaning of each number and whether zero can appear. Refresh the whole family in each locale.
4. **Verify.** Run `pnpm check:translations` in `packages/localization` and review representative counts per `docs/translating.md`. Resolve every error for your keys.

## Rules

- For each count-dependent message, replace the bare key with English `key_one` and `key_other`. Call `t` with the base key and numeric `count`. In “used of total contacts”, the total controls the noun. Pass `{count: total, used: formatInteger(used, locale)}`.
- `src/translations.ts` and `src/extraTranslations.ts` are generated — only `pnpm generate` writes them.
- Legal documents (terms of use, privacy policy, child safety) are not translation keys; they are published from the backoffice through content-service.
