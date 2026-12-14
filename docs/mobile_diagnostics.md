# Mobile diagnostics

## What users control

A crash can prompt on the next launch. Handled errors from `reportError` prompt only when enabled in settings, at most once per app process. This preference starts off and is independent of usage statistics. Neither setting authorizes uploads.

For each report, the user can choose **Preview report**, **Send to Vexl** or **Don’t send**. The full-screen preview has a Details tab with labeled fields and numbered stack frames, and a JSON tab with the exact report. The export icon in the top bar opens the system share sheet with that JSON file. The recipient can keep that copy independently. Export alone leaves the Vexl decision open. Android keeps the file in app cache until the next report export, logout or cache eviction, so recipients can read it after the chooser closes. A failed submission stays on screen for manual retry or discard.

The [wire schema](../packages/rest-api/src/services/metrics/diagnostics.ts) allows app version, platform, optional OS version and model, and up to 20 frames. Handled reports may include a signed-in user's calling code. Calling codes can cover multiple countries. JS includes severity and, when available, a bundle ID. Binary and bundle IDs identify shared release artifacts. Reports exclude account, installation and session IDs, exact event times, messages, arbitrary extras, URLs and logs.

Treat reports and downloads as sensitive. Rare model, OS, calling code and stack combinations can distinguish people. The relay sees the sender's IP and traffic timing. The gateway sees the relay and decrypted report. Operators must keep those roles independent, avoid request body and client IP logging, and review the privacy notice and retention practices before rollout.

## Capture and delivery

- Fatal JS positions are saved locally. On iOS, PLCrashReporter keeps a raw local crash file until the next launch, when the app reads and purges it. Only image UUIDs and relative offsets cross into JS. Android saves JVM class, method and line in app-private storage. On Android 12 and newer, the app also reads available OS native crash records for the crashed thread.
- Crash capture is best effort. Early startup failures, hangs, memory kills and missing OS reports may leave no stack. A pending JS crash wins over its native termination. A reduced crash waits in local storage until the prompt mounts. Native reports use app and device metadata from the recovery launch.
- Approved uploads use the signed relay configuration and OHTTP with a 4096-byte padded plaintext. There is no direct fallback or user authentication. The gateway accepts encrypted reports on `POST /diagnostics/ohttp`. Existing relays have a fixed `/analytics/ohttp` upstream, so that endpoint also dispatches reports by their decrypted schema. The server rejects unexpected fields.
- When an approved submission fails or no relay is available, the app requests the public signed relay configuration from GitHub without credentials. GitHub sees the IP and request time even with usage statistics off. Only a higher signed revision is used, in memory. The user must tap **Try again** to resubmit. Local development skips this refresh.
- Deploy metrics-service migration 0005 and the gateway before mobile. Issue a new native build for both platforms. Check relay configuration in each environment. Identical reports received on the same UTC day share a row with an occurrence count. Retries can increase counts. The daily analytics expiry worker keeps the latest 30 UTC days. Apply appropriate limits to backups and downloaded copies too.
- Grant the diagnostics section only to authorized backoffice admins and ensure the metrics reader can select from `diagnostic_reports`. Frequent and recent views group up to 100 stacks by platform and version. Filter by day range, exact version, platform or report kind. Download all ignores filters. Both JSON downloads stream every matching daily row and count, including unresolved frames.

## Resolving stacks

Configure a private S3-compatible prefix in EAS and the OTA workflow using `DIAGNOSTICS_BUCKET_URL`, `DIAGNOSTICS_REGION`, `DIAGNOSTICS_ACCESS_KEY` and `DIAGNOSTICS_SECRET_KEY`. Use HTTPS, write-only release credentials and separate restricted reader access. Source maps can include application source. Keep symbols out of public release assets. Without a bucket URL the upload step skips and backoffice can still show raw frames.

1. Verify the release archive contains the composed Hermes map for each bundle, plus iOS dSYMs or Android shared objects for native builds. Retain artifacts for supported builds and their reporting window.
2. On a trusted Mac with Node 24, Xcode and the Android NDK LLVM tools on PATH, unpack trusted archives into separate subdirectories of one private directory. Use a database role with SELECT and permission to update only the locations column. Set `DIAGNOSTICS_DATABASE_URL` in the operator environment.
3. Run `node apps/metrics-service/scripts/symbolicate.mjs /path/to/private-directory` from the checkout after syncing symbols and periodically as reports arrive. This is an operator job. It writes matched locations back to the metrics database. Subsequent runs retry unmatched offsets and preserve resolved frames. JVM frames are shown as captured. Stripped third-party libraries may lack line information.
