# Vexl PoW benchmark

Compare the cost of a candidate verification challenge on physical phones.
The standalone app runs offline alongside Vexl. No accounts, phone numbers,
backend requests or automatic uploads. It needs a native build because Expo Go
doesn't contain the worker.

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
2. Run **Quick run** (10 seconds) three times, allowing the phone to cool
   between runs. Keep the app in front. Stop or background it to discard a run.
3. Choose **Share results** after each run to save JSON through the system share
   sheet. It includes the model, OS version, build mode, benchmark version,
   throughput, proof counts and timings. Starting another run replaces the result.
4. Optionally run **Stress test** (60 seconds) and compare the two halves.
   A slowdown alone cannot establish thermal throttling. For memory, energy
   and temperature measurements, capture a separate Instruments or Android
   Studio profiling session with an idle baseline.
5. On a reference computer, run `pnpm reference` with Node 24. Record CPU and
   runtime alongside the JSON. This single-worker comparison also times 10,000
   checks of one known proof (`verifyUs` is the mean in microseconds). It excludes
   networking and storage. It cannot establish the cost for optimized hardware.

## What the numbers mean

Each run starts at challenge zero. One worker hashes 24 zero bytes followed
by two unsigned big-endian 32-bit integers (challenge and nonce) with SHA-256.
The nonce starts at zero for each challenge. A digest with 18 leading zero bits
completes a proof. CommonCrypto (iOS) and MessageDigest (Android) process up to
8,192 trials per call. The app checks a known answer before timing and verifies
every completed proof independently in JavaScript. The same synthetic inputs
make runs repeatable. These fixtures are unsuitable for live verification.

Throughput includes bridge and verification overhead and counts the final
unfinished search. A run can exceed its timer by one batch. Median and p95
cover completed proofs only. Small samples and the unfinished search can skew
them. The 24-bit mean is an estimate of `2^24 / hashesPerSecond` at steady
speed. Actual solve times vary. The 60-second run repeats the 18-bit workload
and doesn't set a login timeout or guarantee a one-minute proof.

Run `pnpm test` for the verifier, accounting, cancellation and reporting tests.
