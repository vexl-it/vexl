# Publishing the mobile APK

The approved mobile release publishes the signed production APK on GitHub, then
passes the same artifact to Zapstore. Both jobs check the Android signing
certificate, package name, version and build number. The tag
`v<VERSION>_<VERSION_CODE>` must point to the build commit, and the release
notes must match the bilingual entry in `apps/mobile/CHANGELOG.md` for that
build. After this check, Zapstore receives only the English Android bullets.

## One-time setup

- GitHub and Zapstore both use the SHA-256 certificate fingerprint pinned in
  [apk.sh](../.github/scripts/mobile/apk.sh). Check it with
  `apksigner verify --print-certs <trusted-standalone.apk>`. Google Play may
  use a different signing key for its installs. When rotating the certificate,
  update the pin and the [public fingerprints](../README.md#apk-signature-verification)
  together in a PR approved by two release reviewers.
- Restrict `mobile-production` and `zapstore-publishing` to `main`. Protect
  release tags and enable immutable releases. Keep release approval rules
  enforced on the release PR. GitHub only requires one of an environment's
  listed reviewers to approve.
- Store `NSEC` only in `zapstore-publishing`. Use the Vexl publisher's
  `nsec1...` or 64-character hex private key. This signs the Zapstore listing
  and release events. The Android signature stays intact.

## Recovery

Re-run failed jobs on the approved run. The GitHub job can resume an empty
draft, finish a draft with the verified APK or accept an identical published
release. It stops on conflicting tags, notes or assets. Investigate any
mismatch before retrying.

The Zapstore job verifies the published asset digest against the local APK
and checks the pinned publisher binary before signing. It uses
`apps/mobile/zapstore.yaml` for metadata and explicitly supplies the approved
APK and notes, even if a newer GitHub release exists.
