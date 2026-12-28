# Vexl mobile app

**Work in progress**

This repository contains code for the Vexl mobile app. The app is built using React Native and Expo.

## How to run the app

1. Clone the repository
2. Setup expo environment on your computer [See this guide](https://docs.expo.dev/get-started/installation/).
3. Build and install developer build on your phone or emulator [See this guide](https://docs.expo.dev/development/create-development-builds).
4. Launch the app on your phone or emulator.
5. Run `pnpm install` to install dependencies.
6. Run `pnpm --filter @vexl-next/mobile-app start` to start the development server.
7. Open the app and select your computer as a host to download the js bundle from.

## Staging builds

Follow the [mobile release guide](../../docs/mobile-releases.md) to build a
staging APK or submit to the staging stores from `main`. CI no longer publishes
preview bundles for pull requests or pushes to `main`. If a staging app is still
following an old preview channel, choose **Clear preview** on the debug screen.

## E2E Testing

This app uses Maestro framework for UI testing, to install the tool follow [this guide](https://maestro.mobile.dev/getting-started/installing-maestro) and then just run `pnpm --filter @vexl-next/mobile-app start` and in new terminal window `pnpm --filter @vexl-next/mobile-app e2e-test`
