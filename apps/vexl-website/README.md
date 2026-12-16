# Vexl website

The vexl.it marketing site, ported 1:1 from Webflow to Next.js. The markup,
class names, copy and images are the live Webflow site's. The styling is
Webflow's exported CSS (`src/styles/webflow.css`), vendored as is.

## Run

Blog posts, community events and the legal documents come from
content-service, so the site needs `CONTENT_SERVICE_URL` at runtime. The build
doesn't call it. The site calls
content-service's internal server, which needs no Cloudflare headers or admin
token.

Against the local stack (`tooling/dev`):

```sh
pnpm dev:backend --only content-service   # internal server on http://localhost:3018
CONTENT_SERVICE_URL=http://localhost:3018 pnpm --filter vexl-website dev
```

Against the production content-service (no backend needed). The internal
server isn't reachable from outside the cluster, so this uses the public API,
which serves the same endpoints at the same paths:

```sh
pnpm --filter vexl-website dev:prod-data
```

On a new machine or cloud environment,
`packages/website-utils/scripts/setup.sh vexl-website` installs only the
website's part of the monorepo and the browser the `screenshots` script uses.

```sh
pnpm --filter vexl-website build   # no content-service needed
CONTENT_SERVICE_URL=... pnpm --filter vexl-website start
pnpm --filter vexl-website test    # copy files, post HTML sanitizer, legal Markdown
```

The Docker image (`apps/vexl-website/Dockerfile`) runs the standalone Next.js
server on port 3000. In the cluster, set
`CONTENT_SERVICE_URL=http://content.vexl.svc.cluster.local:3002`, content-service's
internal port. The public port 3000 rate-limits by the `cf-connecting-ip` header,
which in-cluster requests don't have.

## Careers

`/careers` and `/cs/careers` list public openings from [Vexl’s Ashby board](https://jobs.ashbyhq.com/vexl).
The website includes all departments and needs no credentials to read listings.
Each listed role has a detail page at `/careers/<title>-<first eight characters of id>`.
The UI is localized. Titles, locations, and descriptions use the language
published in Ashby.

The server caches successful responses for ten minutes, including an empty
board. Failed requests time out after five seconds and retry on the next visit.
Publishing or closing a role in Ashby needs no website rebuild.

### On-page applications

Set `ASHBY_API_KEY` **only on the server** with `jobsRead` and
`candidatesWrite`. For forms with file fields, also set `ASHBY_UPLOAD_ORIGIN`
to the exact HTTPS origin (no path or trailing slash) of the URL returned
by [file.createFileUploadHandle](https://developers.ashbyhq.com/reference/filecreatefileuploadhandle)
for the ApplicationForm context. Verify that storage accepts browser uploads
from vexl.it. Only job detail pages allow connections to that origin.

The site reads questions from `jobPosting.info`. For missing credentials,
unsupported questions, conditional forms, additional surveys, or missing
upload configuration, the job links to Ashby’s hosted form instead.

Server actions recheck the listing and form before forwarding answers to
`applicationForm.submit`. The website never persists answers or logs Ashby
payloads. For a PDF, DOC, or DOCX up to 10 MB, the server exchanges file
metadata for a signed upload. The browser sends the file directly to storage
and the application includes only the handle.

Before enabling on-page applications in production, review the applicant
privacy notice and request logging. Answers and file metadata pass through
Cloudflare and the Vexl server. The applicant’s browser connects directly to
Ashby’s storage for uploads.

The form has no built-in rate limiter or CAPTCHA. Keep the production key
unset until you verify that the deployed rate limits cover both server
actions (`prepareUpload` and `submitApplication`) and job detail lookups.
In staging, confirm that excess requests are rejected before reaching Ashby.
Test the full flow with a dedicated test posting and synthetic candidate
data, including a résumé.

## Languages

English is served at the root (`/faq`) and Czech under `/cs` (`/cs/faq`). The
rewrites in `next.config.js` map both onto `app/(group)/[locale]`.

The page copy lives in `content/copy/<locale>/<page>.json` (see
[Editing copy](#editing-copy)). The Czech text comes from the live site, which
Weglot translated.

## How it fits together

- **Body classes.** Webflow styles some pages through the `<body>` class, so
  each route group is its own root layout: `(default)` has no class,
  `(white-bg)` is the download pages, `(body-light)` is blog posts.
  `app/layout.tsx` only exists so unknown URLs get `app/not-found.tsx`.
- **Shared pieces.** `src/components/` holds the navbar, language dropdown,
  footer, the `global-styles` embed some pages include, and the smooth anchor
  scrolling webflow.js used to do.
- **Pages.** `app/**/page.tsx` are server components. Page sections live in
  `src/views/<page>/`. The few interactive parts are small client components:
  the mobile menu, the FAQ accordion, the homepage's line reveal (GSAP +
  SplitType) and physics cards (matter.js).
- **Links** are plain `<a>` tags, so every navigation is a full page load like
  on Webflow.
- **404.** Every unknown URL lands on `app/not-found.tsx`. It switches to Czech
  in the browser under `/cs`. Next sends a JS-only shell when a request-time
  page calls `notFound()`, so `proxy.ts` rewrites unknown post slugs and page
  numbers to an unmatched URL before they reach their route.
- **Content Security Policy.** `proxy.ts` runs on every request and sends the
  two policies from `packages/website-utils/src/securityHeaders.ts`. One carries
  a fresh nonce, which Next puts on its inline scripts, so every page renders
  per request. The other only allows scripts from our origin, because Next puts
  the nonce on external `<Script>`s too. Scripts, images, frames and connections
  to any other origin are blocked, so a new third-party embed needs an entry
  there. Fathom analytics (`FathomAnalytics.tsx` in `packages/website-utils`) is
  the one already allowed.

## Content

- **Blog posts and events** come from content-service's
  `/content/website/blog-posts` and `/content/website/events` endpoints
  (`src/content/contentService.ts`), edited in the backoffice. Both the
  internal server (`Website` group, no admin token) and the public API serve
  them. Responses are
  cached in memory for a minute. Posts are listed newest first by
  `publishedAt`, and a post is on the Czech site when it has Czech content.
  Events starting today or later (Prague time) are upcoming.
- **Post bodies** are HTML. `src/content/sanitizePostHtml.ts` parses them and
  keeps only an allowlist of tags and attributes before they are rendered,
  because anyone with an editor token can store any HTML.
- `content/copy/<locale>/<page>.json`: every text on the pages, the FAQ
  included.
- **Legal documents** (terms of use, privacy policy, child safety policy) come
  from content-service's `/content/legal-documents?locale=en` endpoint, edited
  in the backoffice and shared with the app. The site shows them in English
  only, because the English documents are the binding ones: `/terms` and
  `/privacy-policy` have no Czech version, `/cs/terms` and `/cs/privacy-policy`
  redirect to them, `/terms-privacy` (opened by released apps) links to every
  document, and their headings and meta live in
  `src/views/legal/legalPages.ts` instead of the copy files. They are
  Markdown, rendered per request
  through `src/content/renderMarkdown.ts` and the same sanitizer as post
  bodies. A new line inside a paragraph is a line break, as in the app.
- `public/wf/`: every image, font and PDF from the Webflow CDN. Post and event
  images are on `https://resources.vexl.it`.
- `public/wf/brand/`: the brand manual's (`/brand`) logos, fonts, photos and
  downloads. The manual's colors mirror `packages/ui`'s tokens: when those
  change, update `src/views/brand/Colors.tsx` and the files in
  `public/wf/brand/colors`.

The old Webflow pagination URLs (`/blog?27a9a69d_page=2`,
`/community?534aadfb_page=2`) redirect to `/blog/page/2` and
`/community/page/2`.

## Editing copy

Every text on the site comes from `content/copy/<locale>/<page>.json`: one file
per page and language, plus `shared.json` for the navbar and footer. Keys are
stable names such as `hero.headline`, and English and Czech always have the
same keys. A value may use `**bold**`, `*italic*`, `[text](https://…)` (also
`mailto:` and `/path` links) and new lines, nothing else.

To change copy:

1. Start the site with `pnpm --filter vexl-website dev:prod-data`, then open <http://localhost:3000>.
2. Click **Edit copy** in the bottom-right corner. Editable text gets an
   outline when you hover it. Alt-click uses the page as usual, e.g. to open an
   FAQ answer.
3. Click a text. The panel shows its key with the English and Czech value side
   by side, whichever language you are viewing. Change both and click **Save
   all languages**. The page reloads with the change.
4. Page titles and descriptions aren't on the page: open **Edits** and pick
   them under **Page meta**. The same list shows unsaved edits and everything
   you saved in this tab.
5. Check what changed with `git diff apps/vexl-website/content/copy`, then
   commit and open a PR. Without git, ask an agent to open it: the
   `updating-website` skill takes it from there.

The editor and its save action only exist under `next dev`; `next build`
leaves them out. Adding or removing keys, and the page structure around the
copy, is a code change.
