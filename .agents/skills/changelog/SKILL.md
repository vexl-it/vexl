---
name: changelog
description: Record a user-visible Vexl mobile change in the Unreleased changelog while implementing or reviewing a feature or fix. Use prepare-release to assemble and translate a release.
---

Read the actual diff, including shared packages and relevant tests. Check
`apps/mobile/CHANGELOG.md` for an existing bullet before adding one.

- For each distinct change people will notice, append one English line to
  `## [Unreleased]` in the same PR. Begin with `- `. Only use `- [Android] `
  or `- [iOS] ` when the change affects just that platform.
- Describe the result in terms someone using Vexl will recognize. For
  example, `- You can paste a club invitation code into one field.`
- Skip internal refactors, CI, tests, unreleased experiments and backend
  work with no observable app change. Never include personal data, exploit
  details, internal links or implementation identifiers.
- Keep one bullet per line with no blank lines between bullets. Keep the
  previous releases, version numbers and translations untouched. If a
  changelog check fails because a tested beta bullet changed, flag the
  conflict for release preparation.
- Run `node .github/scripts/mobile/changelog.mjs check HEAD` from the
  repository root to verify the format and history before committing.
