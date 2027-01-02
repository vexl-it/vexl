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

## Internal backend connections

The image checks both server settings before starting Next.js. Set
`USER_API_INTERNAL_URL` and `CONTACT_API_INTERNAL_URL` to the corresponding
Kubernetes HTTP service origins on port 8080. Deploy the web app configuration
in each environment before rolling out this image. Missing, empty or public
destinations stop startup. The web app never falls back to public APIs or
follows backend redirects. For local development, use a trusted connection to
the internal services and supply both settings to the server.

All user and contact requests use the single visitor address from
`CF-Connecting-IP` for rate limiting. The web app requires trusted Cloudflare
ingress and trusted internal networking. It rejects missing or invalid visitor
addresses before calling either service. The user service also sends the
address to Prelude for fraud prevention when starting deletion verification.

Turnstile protection for SMS initiation uses:

- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in `web-app`
- `TURNSTILE_SECRET_KEY` in `user-service`
- optional `TURNSTILE_EXPECTED_HOSTNAME` in `user-service` for hostname pinning

## Account deletion rate limit

The default limit is 100 deletion starts per IP per rolling 24 hours.
Visitors sharing a public IP still share that allowance. Watch **Start account
deletion** in Backoffice under **Insights → Rate limits** after rollout.
