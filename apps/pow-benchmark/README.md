# Vexl PoW benchmark

Compare Vexl SHA-256 and ALTCHA v2 on physical phones.
The standalone app runs offline alongside Vexl. No accounts, phone numbers,
backend requests or automatic uploads. It needs a native build because Expo Go
doesn't contain the worker or the native Web Crypto implementation.

## Install

From the repository root, run `pnpm install --frozen-lockfile`, then
`cd apps/pow-benchmark`. Use release builds for every measurement.

- **Android 7+** with the Android SDK and JDK installed, run `pnpm android` for
  a connected phone. To build one sideloadable APK for multiple phones, run
  the commands below. The generated Expo project signs this local test build
  with its debug key. No Play Store or Google account is required.
- **iOS 16.4+** on a Mac with Xcode and CocoaPods, connect the iPhone, enable
  Developer Mode and run `pnpm ios`. Select the phone and development team.
  If signing needs setup, open `ios/VexlPoW.xcworkspace` after prebuild,
  select the VexlPoW target and configure automatic signing with your team.
  Use an available bundle identifier in `app.json` if necessary and regenerate.
  Each physical iPhone needs provisioning.

```sh
pnpm exec expo prebuild --platform android --no-install
(cd android && NODE_ENV=production ./gradlew :app:assembleRelease)
# android/app/build/outputs/apk/release/app-release.apk
```

## Compare runs

1. Start with a cool, unplugged phone and battery saver off. Check that the
   header shows Release and the expected device. Use simulators only to test the UI.
2. Select **Vexl SHA-256** or **ALTCHA v2** and run **Quick run** (10 seconds)
   three times, allowing the phone to cool between runs. Repeat for the other
   mode under the same conditions. Keep the app in front. Stop or background
   it to discard a run.
3. Choose **Share results** after each run to save JSON through the system share
   sheet. It includes the model, OS version, build mode, benchmark version,
   throughput, proof counts and timings. Each mode retains its own latest
   result in memory until you rerun it or close the app.
4. Optionally run **Stress test** (60 seconds) and compare the two halves.
   A slowdown alone cannot establish thermal throttling. For memory, energy
   and temperature measurements, capture a separate Instruments or Android
   Studio profiling session with an idle baseline.
5. On a reference computer, run `pnpm reference` with Node 24. Record CPU and
   runtime alongside the two JSON lines. Each includes the mean time in
   microseconds (`verifyUs`) to recheck one known proof, over 10,000 SHA-256
   checks or 100 ALTCHA checks. This excludes signing, networking and storage.

## What the numbers mean

Compare **solve times** and **verified proofs in the same time window**.
The two presets have different difficulty and work per attempt. A hash and a
PBKDF2 derivation are different units. Neither the rates nor the solve times
establish equal resistance to abuse.

Both modes use one worker, start at challenge zero and restart the counter
at zero for each proof. Before timing, the app checks a known answer.
It rechecks every completed proof and counts attempts on the last unfinished
challenge. Timing includes verification and app overhead. A run can exceed
its timer by one batch. Median and p95 cover completed proofs only. Small
samples and unfinished searches can skew them. The 60-second run repeats
the selected workload. It doesn't set a login timeout.

### Vexl SHA-256

`sha256-18-v1` hashes 24 zero bytes followed by the challenge and nonce as
big-endian uint32 values. A digest with 18 leading zero bits completes a proof.
CommonCrypto (iOS) and MessageDigest (Android) process up to 8,192 trials per
call. JavaScript independently verifies the winning nonce. Rates are hashes/s.
The 24-bit projection is `2^24 / hashesPerSecond` at steady speed.

### ALTCHA v2

`altcha-v2-pbkdf2-sha256-5000-00` uses the official
[ALTCHA solver](https://github.com/altcha-org/altcha-lib) and its Web Crypto
PBKDF2/SHA-256 adapter, backed by React Native Quick Crypto on phones. This
[configurable preset](https://altcha.org/docs/integration/proof-of-work-captcha/)
uses 5,000 iterations per attempt, a 32-byte key and a one-byte zero prefix
(`00`, 256 attempts on average). The app checks progress every eight attempts
and re-derives each winning key to check the prefix. Rates are attempts/s.

For reproducibility the nonce is the challenge index encoded in 16 big-endian
bytes, the salt is 16 bytes of `01`, and the counter is a big-endian uint32.
These unsigned, synthetic fixtures are only for offline comparison. The app
never contacts ALTCHA or a verification service. This measures client work
without the browser widget, challenge issuance or server signature checks.

Run `pnpm test` for the verifier, accounting, cancellation and reporting tests.
