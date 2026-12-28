# Mobile releases

For staging store uploads, run **[Release] Build and submit staging** on
`main` and select `android`, `ios` or `all`. It runs EAS Build with the
`staging` profile and automatic submission, without a release PR, version
bump or standalone APK. Store uploads need an unused build number.

Run **[Release] Prepare mobile** on `main` for releases. It also offers
`staging-apk` for a standalone APK and `staging-only` for both staging store
submissions plus the APK.

## Writing release notes

Use `$changelog` in a feature PR. Add English bullets to
[Unreleased](../apps/mobile/CHANGELOG.md). Leave out changes that people
using Vexl will not notice. Keep each entry on one line.

```md
## [Unreleased]

- Paste a club invitation into one field.
- [Android] Fixed missing notifications.
- [iOS] Fixed Face ID after a restart.
```

Ask your local agent to use `$prepare-release`. It checks commits and
patches since the last published mobile tag against Unreleased, including
changes in shared packages. It shows omissions and reverts separately,
consolidates the confirmed changes and translates the result. For promotion
the audit ends at the tested commit, even if `main` has advanced. The agent
sets `source_sha` to the audited commit so the workflow rejects a stale draft.
The agent dispatches Prepare immediately after drafting the notes. Review
the English and Czech previews in the release PR. Each selected platform
shows the exact release notes sent to the store.
Production PRs also identify the English text reused for Zapstore and
FreedomStore and show the full GitHub release entry. No AI service or
model credentials are used in Actions.

For manual preparation use the same inputs. `notes` and `notes_cs` are
English and Czech bullet lists with matching platform prefixes in the same
order. Shared bullets appear on both platforms. Each platform gets 1–500
Unicode characters per language after removing prefixes and unrelated
bullets, including line breaks. TestFlight shows the iOS release notes to
all groups with that build. Use only public information.

For an optional local preview of manual inputs, run
`node .github/scripts/mobile/changelog.mjs preview inputs.json`.
For example, the following inputs prepare a production release.

```json
{
  "mode": "next",
  "platform": "both",
  "notes": "- Paste a club invitation into one field.\n- [Android] Fixed missing notifications.",
  "notes_cs": "- Pozvánku do klubu můžete vložit do jednoho pole.\n- [Android] Opravili jsme chybějící oznámení."
}
```

An authorized operator can dispatch with
`gh workflow run mobile-prepare.yaml --ref main --json < inputs.json`.
The bot commits the final release entry with version, UTC preparation date
and build number. The small `.github/mobile-release.json` file identifies
that entry and triggers publication. Ordinary Unreleased edits never trigger
publishing. CI checks the syntax and protects existing history.

| Destination                                  | Copy                                                 |
| -------------------------------------------- | ---------------------------------------------------- |
| Google Play internal beta and public rollout | Android bullets in English and Czech                 |
| TestFlight                                   | iOS bullets in English and Czech                     |
| GitHub                                       | Full bilingual Markdown entry for the approved build |
| Zapstore                                     | English Android bullets                              |
| FreedomStore                                 | English iOS bullets                                  |

## Beta and promotion

Choose `beta-next` for a new version or `beta-rebuild` for another upload of
the current version. Select `android`, `ios` or `both`, enter release notes
and use `czchampions` for the CZ champions TestFlight group on iOS.
The repository records the alias, group ID and notes publicly.
Keep tester names, contact details and confidential notes out of the PR.

1. Prepare opens a PR with the version and `.github/mobile-beta.json`. Check
   the platforms and group ID. Two authorized humans must approve the final
   revision, including for internal testing. No staging uploads run here.
2. **[Release] Publish approved mobile beta** verifies the merged PR before
   using production credentials. The selected builds use the real app and
   production backend. Android goes only to Play internal testing. The workflow
   assigns iOS builds to the selected TestFlight group. Anyone with the CZ
   champions public link can join that group. Vexl devs may also receive
   builds automatically through Apple. External testers may have to
   wait for Apple beta review. There is no APK, GitHub release, Zapstore,
   notarization or FreedomStore submission.
3. After testing a successful `both` beta, choose `promote`, enter its exact
   nine-digit `beta_code` and production notes, leave retries at zero and the
   group blank. The PR shows the original beta commit. It requires two fresh
   approvals. Beta runs leave Unreleased intact. Promotion removes only
   entries present at the tested commit and keeps newer entries pending.
   If a tested bullet changed, reconcile it before retrying. The production
   workflow checks that the approved marker and finalized notes still match
   even if unrelated changes landed on `main` during review. It rechecks the
   successful beta run, builds the standalone APK from
   that commit and tags it. Enabled store jobs reuse the exact Play and Apple
   builds without another upload. Check the production switches below before
   promoting.

Only the latest beta matching the current app version and build number can
be promoted. A single-platform beta is for testing only. To promote after
one, run and test a new `both` beta first. Wait for store processing and
confirm delivery to testers before promotion.

## Direct production release

Choose `next` (next patch or first version of the new UTC
month) or `rebuild` (same version, next upload number). Enter both localized
bullet lists. Leave retries at zero
unless a previous attempt consumed the proposed build number.

1. Prepare opens a draft PR with the notes and staging run link. It marks
   the PR ready after both staging submissions and the APK upload succeed.
   If staging fails, close the draft and prepare a fresh candidate. Test
   the staging build linked from the PR before approving. Publication
   requires the staging APK artifact for the exact approved commit.
2. Two release team members approve that exact revision. Auto-merge uses
   rebase. If the merged tree differs from staging, publishing stops. Prepare
   a fresh candidate instead of editing the release branch.
3. **[Release] Publish approved mobile release** verifies the merged PR, then
   builds the production AAB, IPA and APK from the merge SHA. EAS submits to
   Play internal and App Store Connect. Once all three jobs succeed, GitHub
   publishes the signed APK and Zapstore verifies and publishes the same file.
   Optional jobs promote to Play production, distribute via TestFlight and
   submit for Apple notarization. Store review can take longer than the run.
4. **[Release] Sync notarized mobile release** checks the newest release every
   four hours or on dispatch. It rechecks approvals, waits for Apple and
   AltStore processing, uploads the package and opens a FreedomStore PR.
   Compare the carried-forward permissions with the actual iOS build before
   merging. Verify the published version at https://source.freedomstore.io/.
   Finish this step before starting the next release.

## Before enabling beta or production

Leave `MOBILE_RELEASES_ENABLED` unset until the controls below are verified.
This switch blocks auto-merge and both beta and production jobs.
Preparation can still upload staging builds and open PRs.

Private [diagnostic symbol uploads](mobile_diagnostics.md#resolving-stacks)
are optional for betas and production. Leave `DIAGNOSTICS_BUCKET_URL` unset
to skip uploads. Crash reports from these builds may lack source locations.

- Fix the foreground service declaration for the staging app in Play Console.
  Confirm the staging profiles have the EAS variables they need. Both staging
  and production currently select the Expo production environment.
- Require two approvals from the release team on `main` for changes to
  `.github/mobile-release.json`, `.github/mobile-beta.json`, release workflows,
  actions, scripts and signing configuration. Require passing checks, dismiss stale approvals, disallow
  force pushes and bypasses, and exclude automation from the team. Protect the
  release branch namespace against changes by other writers. Allow the
  preparation App to create its branches and enable auto-merge.
- Require branches to be up to date before merging to `main`. Beta, direct
  production and OTA build from the merged revision and refuse to publish if
  its tree differs from the approved one. If a bot PR falls behind, close it
  and prepare a fresh candidate instead of pushing to the bot branch. This
  branch rule also applies to promotions even though they use a pinned commit.
- Keep the `mobile-release-reviewers` team and the protected
  [reviewer list](../.github/scripts/mobile/reviewers.json) in sync. Use the
  numeric GitHub user ID from `gh api users/LOGIN --jq .id`. Change the list
  in a separate PR requiring two team approvals. Beta, production, sync and
  emergency OTA check the current list on `main` each time they authorize a
  release, including reruns. Two distinct listed users must approve the final
  PR revision. Renaming a GitHub account does not change its ID.
- Verify the [pinned APK signing certificate](zapstore.md) against a trusted
  standalone production APK before publishing.
- Restrict each release environment below to the `main` branch, disable admin
  bypass, and store privileged credentials only in the environment that uses
  them. Restrict release tag creation to the publisher App, block tag changes
  and enable immutable releases. Limit direct publishing privileges across
  GitHub, Expo, Apple, Google and AWS.
- Keep staging credentials in `mobile-staging-build` only. Restrict the Google
  account to testing on `it.vexl.nextstaging` and verify the Expo token cannot
  sign, submit or update production. The separate `mobile-staging` environment
  authenticates the preparation App through OIDC.

| GitHub environment     | Variables                    | Secrets                                               |
| ---------------------- | ---------------------------- | ----------------------------------------------------- |
| `mobile-staging`       |                              | None                                                  |
| `mobile-staging-build` |                              | `EXPO_TOKEN`, `GOOGLE_SERVICE_ACCOUNT`                  |
| `mobile-production`    |                              | `EXPO_PRODUCTION_TOKEN`                               |
| `zapstore-publishing`  |                              | `NSEC`                                                |
| `mobile-play-internal` |                              | `PLAY_INTERNAL_SERVICE_ACCOUNT` (testing tracks only) |
| `mobile-play`          |                              | `PLAY_PUBLISH_SERVICE_ACCOUNT` (service account JSON) |
| `mobile-apple`         |                              | `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY_B64`  |
| `mobile-freedomstore`  | `FREEDOMSTORE_APP_CLIENT_ID` | `FREEDOMSTORE_APP_PRIVATE_KEY`                        |

Check the EAS production submission credentials separately. Limit its Google
account to testing tracks.

## GitHub App authentication

Install both private Vexl Apps only on `vexl-it/vexl`. Each workflow uses the
App's public client ID and exchanges a GitHub Actions OIDC token for a
short-lived installation token. No Vexl App private keys or client ID variables
are needed. Only the jobs that open or finalize PRs and publish the GitHub
release have `id-token: write`. Staging builds run separately on the exact
candidate commit for direct releases.

For each App, configure a [workload federation policy](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/creating-a-workload-federation-policy-for-a-github-app)
for `vexl-it/vexl` on `main`. Select only the listed event and require the
matching environment.

| App                                                                | Repository write permissions | Workflow                                | Event               | Environment         |
| ------------------------------------------------------------------ | ---------------------------- | --------------------------------------- | ------------------- | ------------------- |
| [vexl-mobile-prepare](https://github.com/apps/vexl-mobile-prepare) | Contents, pull requests      | `.github/workflows/mobile-prepare.yaml` | `workflow_dispatch` | `mobile-staging`    |
| [vexl-mobile-publish](https://github.com/apps/vexl-mobile-publish) | Contents                     | `.github/workflows/mobile-publish.yaml` | `push`              | `mobile-production` |

If the policy editor only offers `sub`, the current repository subject format
is `repo:vexl-it/vexl:environment:<environment>`. Verify the saved conditions
before enabling releases. Protect the trusted workflows, actions and scripts.
The release checks pin the preparation bot's GitHub user ID and login.
If the App is replaced, update these checks and the workflow client ID together.

## FreedomStore catalog

1. Register a private GitHub App under `freedomstore`, disable webhooks and
   grant Contents and Pull requests read and write access. Install only on
   `freedomstore/freedomstore`. Review the catalog PR before merging.
2. In `vexl-it/vexl`, restrict `mobile-freedomstore` to the `main` branch,
   disable administrator bypass and save the App client ID as an environment
   variable and its PEM private key as an environment secret (names above).
   The lookup job checks approvals and uses `mobile-apple` for notarization
   status. Only the catalog job can request AWS credentials via OIDC.
3. Confirm deployment of [the iOS upload role](https://github.com/vexl-it/infrastructure/pull/1820).
   The workflow assumes `github_actions_ios_releases` for writes to
   `s3://vexl-releases/ios/` in `eu-west-1`. Verify the served manifest
   against the approved package and review the catalog permissions against
   the previous build. Keep the FreedomStore switch off during setup.

## Beta setup

- Set the **repository** variable `TESTFLIGHT_GROUP_ID` to the UUID of
  **Public link on website** for production. Set `MOBILE_BETA_GROUPS` to
  `{"czchampions":"41b9871b-96be-478a-a555-3827ca0585bf"}`. Keep the production
  group out of this map. Remove environment overrides. Changing the selected
  mapping after preparation invalidates that candidate.
- Configure the `mobile-apple` credentials even when production distribution
  is off. Keep EAS iOS submission groups empty. Before upload and assignment,
  [the Apple script](../.github/scripts/mobile/apple.sh) checks group IDs.
  Only CZ champions can be a beta target with a public link. Only the internal
  Vexl devs group can receive all builds via [automatic distribution](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
  alongside the selected group. Recreating either group requires updating
  its ID in the script through a reviewed PR.
- Android-only beta needs no Apple credentials. Configure the internal
  testing list in Play Console. Add a testing-only service account JSON
  to `mobile-play-internal` for localized notes on the exact internal build.
  Enable English and Czech in Play Console and App Store Connect and verify
  the locale IDs (`en-US`, Play `cs-CZ`, Apple `cs`) during rehearsal.
  Keep the EAS submission account limited
  to testing tracks. The separate Play production account is never used
  for beta.

## Optional production distribution jobs

Enable each repository variable with the string `true` after testing the
integration. With all three off, production stops at internal Play, App Store
Connect, GitHub and Zapstore.

- `MOBILE_PLAY_ENABLED` promotes the exact internal version to a **full
  production rollout**. Keep it off for manual or phased rollouts. Check Play
  Console for pending unrelated changes and managed publishing holds.
- `MOBILE_APPLE_ENABLED` requires the existing external TestFlight group, beta
  metadata, compliance answers and AltStore marketplace setup. Verify the
  App Store Connect key can submit for beta review and notarization.
- `MOBILE_FREEDOMSTORE_ENABLED` assumes AltStore marketplace notifications,
  a ZIP package with the original manifest, signature and IPA assets, and an
  S3 origin serving `https://releases.vexl.it/ios/<package-id>/`. Verify those
  assumptions with a notarized build. Scope AWS OIDC trust to
  `repo:vexl-it/vexl:environment:mobile-freedomstore` and restrict writes to
  the iOS prefix. Require catalog validation and review in the other repo.

## Recovery

Re-run failed publication jobs only. Check EAS and the stores before retrying
an upload. If a number was consumed, prepare a rebuild or increment retries
on an unmerged candidate. Never replace a published APK or move its tag.
If a catalog push succeeded but PR creation failed, open the PR from the
existing `release/vexl-<code>` branch. Check the catalog deployment after merge
because unrelated app URLs can fail the downstream check.

Emergency OTA stays separate. The production dispatch requires a merged
`release/ota-*` PR at the tip of `main` with the same two approvals, a reason
and confirmation. Use environment-specific `EXPO_OTA_TOKEN` credentials in
`ota-staging` and `ota-production`. Keep production OTA disabled until a
separate signing path has been verified. This workflow does not provision
the private key that also signs the analytics relay configuration.
