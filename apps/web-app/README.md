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

Set `USER_API_INTERNAL_URL` on the Next.js server to the user service's
in-cluster HTTP origin on port 8080. For deletion starts only, the server sends
the single visitor IP from Cloudflare's `CF-Connecting-IP` header to that
service. The user service uses it for the rolling per-IP limit (100 starts per
24 hours by default) and sends it to Prelude for fraud prevention. Visitors
sharing a public IP still share that allowance.

Only enable this route behind trusted ingress that supplies the Cloudflare
header and on a trusted cluster network. The internal request contains the
phone number, Turnstile token and visitor IP. The web app rejects missing or
invalid visitor addresses and does not follow redirects. Code submission and
other API calls keep their existing routes.

If the setting is absent, the web app uses the public API without forwarding
the header. This preserves local development and allows rollback, but visitors
can share the web server's allowance. Check **Start account deletion** in
Backoffice under **Insights → Rate limits** after rollout.
