Purpose: Monorepo for Vexl mobile app, backend services, and shared tooling. Vexl mobile app is peer to peer bitcoin marketplace that allows users to trade bitcoin within their social network (based on imported phonen number contacts).

## Imporant principles

Vexl takes user privacy seriously. It's very important, to the core of our mission, that we minimize the amount of user data we collect and store. This means that most of the information we store on the server db is stored encrypted by client - such as offer content or user profiles. Whenever we add a new feature we need to keep this in mind. We go great lenghts to make sure that we can never access our users data and reveal their identity - so we don't store phone numbers in plaintext and we consider clearly what metadata we report and store to backend so we avoid backend being able to link user activity to real world identities. We want our users to feel safe without having to trust us. This is a core principle of our product and we need to keep it in mind when designing new features and implementing them!

You - the coding agent - are expected to bring up any concerns about user privacy and data security - as described above - whenever you think a new feature or implementation might have implications for those. If you see a potential risk, please STOP what you are doing, raise it and we can discuss how to mitigate it - unless clearly and undisputedly told othewise!

## code style

It's always better to remove code than to add a new code. If you see an oportunity to make something simpler or remove code that is no longer used do it!

Long term maintainability is a core priority. If you add new functionality, first check if there is shared logic that can be extracted to a separate module. Duplicate logic across multiple files is a code smell and should be avoided. Don't be afraid to change existing code. Don't take shortcuts by just adding local logic to solve a problem.

When changing any UI / UX in the mobile app or in the ui package you must read @docs/ui_coding_guideline.md and follow the guidelines described there!

- **NEVER use the `as` keyword in TypeScript.** Use `Schema.decodeUnknown` to validate external data via `effect/Schema`.
- HTTP services: build on `HttpApiBuilder` + `Layer`; reuse helpers from `packages/server-utils`. Keep schemas/types in shared packages.
- Prefer Effect `Array` helpers with `pipe` over native array methods (`filter`, `map`, etc.). Use `Array.isNonEmptyArray` for emptiness checks.
- Define custom errors by extending `Schema.TaggedError` (for example `class MyError extends Schema.TaggedError<MyError>(...)`) instead of extending `Error`, to keep error handling consistent across the codebase.

## packages roles

- apps/-\*service - backend services
- apps/mobile - Expo mobile app
- apps/vexl-website - the vexl.it marketing site (Next.js); non-developers change it through the `updating-website` skill
- apps/vexl-foundation - the vexl.foundation site (Next.js); non-developers change it through the `updating-website` skill
- apps/freedomstore - the freedomstore.io site (Next.js); non-developers change it through the `updating-website` skill
- packages/server-utils - shared utilities for backend services
- packages/ui - shared UI components and themes for mobile app
- packages/domain - shared domain logic, types, schemas, and similar for both backend and mobile app
- packages/cryptography - shared cryptography utilities for both backend and mobile app
- packages/website-utils - shared code of the websites (apps/vexl-website, apps/vexl-foundation, apps/freedomstore): copy format and rendering, dev copy editor, CSP headers, setup and screenshot scripts
- packages/generic-utils - shared generic utilities for both backend and mobile app - should not depend on any of the other vexl packages
- packages/localization - shared localization utilities, types, and similar for both backend and mobile app
- packages/geocoding-db - standalone geocoding database used by location-service: schema, queries, and migrations. Lives on its own Postgres instance (`GEOCODING_DB_*` env, never the shared `DB_URL`) so geocoding never shares resources with vexl user data. Details in packages/geocoding-db/README.md.
- packages/resources-utils - shared utilities for handling offers, chat, and other "resources" operations
- packages/rest-api - effect-ts based rest api definitions and client for both backend and mobile app
- tooling/\* - shared tooling for the repo (esling, prettier, etc...)
- tooling/location-db-updater - standalone OSM dataset refresh pipeline and dev seeder for the geocoding database. Builds the `ghcr.io/vexl-it/geocoding-refresh` Docker image. The dataset refresh (`pnpm refresh:geocoding`) is run manually from an operator's machine — never add server-side cron/updater infrastructure. Details in tooling/location-db-updater/README.md.

## Mobile changelog

For user-visible mobile changes, use the `changelog` skill to update
`apps/mobile/CHANGELOG.md` under Unreleased in the same PR. Skip internal
changes. Use `prepare-release` to check the commit history for omissions and
draft bilingual release notes before triggering a mobile release.

## Mobile app versioning

The mobile app uses CalVer (since 26.8.0). Both values live in apps/mobile/app.config.ts:

- `VERSION`: `YY.M.PATCH` with unpadded month (e.g. `26.8.0`). Always use this exact format — parts of the codebase compare versions as strings, so a padded/unpadded mix would read as two different versions.
- `VERSION_CODE`: `YYMMPPPBB` — zero-padded month, 3-digit `PATCH` mirroring `VERSION`, and a 2-digit upload counter (e.g. `260800100` and `260800101` are two TestFlight/store uploads of `26.8.1`). Reset the counter to `00` when `VERSION` changes; bump it for every upload where `VERSION` stays the same.

Both values must only ever increase: stores reject decreases, and clients gate features with `>=` version comparisons (`VersionString` brand).

## Backend metrics

All backend metrics are documented in docs/backend_stats.md. When you add, remove, or change a metric or its attributes, update that doc as part of the same change.

## Backend error reporting

Backend errors are reported to Sentry via a shared logger hook — see docs/backend_sentry.md. Logging at error/fatal level IS the reporting API: use it only for unexpected errors that someone should look at; log expected or user-caused failures at warning or below. Never log tokens, keys, hashes, phone numbers, redis keys/values, or payloads — not even at error level.

## Verification

IMPORTANT -- Verification steps (do this to verify your code changes. Not all bugs / errors will be caught by CI, but the most obvious ones will):

1. Run `pnpm turbo:typecheck` in the affected workspace. Read the output and fix all errors.
2. Run `pnpm turbo:format`. If it fails, run `pnpm turbo:format:fix` first, then re-run.
3. Run `pnpm turbo:lint`. Fix any errors.
4. Do NOT consider your work done until all three pass cleanly.
