# Web app

The purpose of this website is to allow user to remove their account from the web as per [Google Play Store requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en). Deleting account using this website won't delete user's offers, since they are not connected to the phone number. The keys to remove the offers are stored only at user's device and there is no other way how to authorize author of the offer...

This website can be accessed on https://app.vexl.it.

## How to run

```sh
pnpm install
pnpm --filter web-app dev
```

## How to build

```sh
pnpm --filter web-app build
```

`BE_ENV` is resolved at runtime by the Next.js server and defaults to `stage` unless `BE_ENV=prod` is set.

Turnstile protection for SMS initiation uses:

- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in `web-app`
- `TURNSTILE_SECRET_KEY` in `user-service`
- optional `TURNSTILE_EXPECTED_HOSTNAME` in `user-service` for hostname pinning

## Account deletion rate limit

The Next.js server requests verification on behalf of visitors. Visitors using
the same outgoing server IP can share one allowance of 100 starts per rolling
24 hours at the default `RATE_LIMIT_PER_IP_MULTIPLIER`. Once it is exhausted,
other visitors using that address must wait before starting verification.
Already-issued codes have a separate limit.

Before rollout, check the deployed multiplier and web deletion volume. Monitor
**Start account deletion** in Backoffice under **Insights → Rate limits** for
near-limit requests and blocks. A peak here can represent many visitors.
