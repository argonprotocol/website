# Argon website

DigitalOcean App Platform serves the static files published to the
`deployed-production` branch. The workflow in
`.github/workflows/hourly-deploy.yml` currently runs every 15 minutes. It refreshes
network data and Substack updates, builds the site, and publishes `dist-production`
through `build/deploy.mjs`. The live DigitalOcean app specification is managed
outside this repository.

## Scheduled production workflow

Each run refreshes network data once, refreshes Substack once, builds all public
pages once, then publishes the completed build. The commands run in this order:

```sh
yarn update-data:local
yarn update-data:substack
yarn predeploy:production
yarn publish:production
```

`publish:production` only publishes the existing `dist-production` directory.
Run it after a successful production build. The workflow stops before publishing
if a data command or the build fails.

The Substack generator first requests the RSS feed and full archive directly.
If that refresh fails, it requests the publication's feed through rss2json and
merges the latest posts into the saved archive. It sanitizes the article HTML,
keeps posts outside rss2json's latest-10-post response, and preserves saved tags
when the RSS feed omits them. A shorter RSS preview does not replace a saved
full article. Older posts still need a successful direct archive refresh to
receive edits. If both sources fail, the saved feed stays unchanged.

The fallback uses the public rss2json endpoint and does not need an API key.
The manually triggered `substack-diagnostics.yml` workflow can test either direct
Substack requests or rss2json access from a GitHub-hosted runner.

The workflow caches downloaded Yarn packages for both repositories, keyed by
their lockfiles and Yarn settings. It still installs dependencies and generates
the Apps runtime client on every run. A cache miss downloads the required
packages normally. Full builds keep documentation calculators and shared assets
consistent with the latest network snapshot.

For manual use, `yarn deploy:production` and `yarn deploy:staging` refresh network
data and Substack updates, then build and publish the site. Each command uses
its corresponding build settings and deployment branch. The workflow uses the
separate commands above so each data refresh runs only once.

## Generated page HTML

Every production and staging build renders the existing Vue public pages into
`<path>/index.html`. The route list comes from `src/routes.ts`, the active docs
table of contents, and `public/data/updates.json`. No separate landing pages or
manual article list are needed. Missing article content, duplicate routes, and
unsafe article IDs fail the build.

The initial HTML includes each page's heading, copy, styles, title, description,
and canonical tag. Vue hydrates it to enable navigation, calculators, charts, and
the explainer's existing animations. Network statistics and articles start from
the data included in that build. Browser requests refresh them when available;
failed requests leave the bundled content readable. Download links and other
external services still need their normal requests.

When `fetchSubstackUpdates.ts` adds an article before the build, the build creates
its full HTML, metadata, and article links automatically. Publishing those files
makes the new URL available without a DigitalOcean rule change or API token.
Article canonical tags continue to point to their original Substack URLs.
Removed articles disappear from the next build and deployment.

## URL and indexing policy

Internal links and self-referencing canonical tags use URLs without a trailing
slash, except the homepage. Static directory indexes serve both slash forms.
For example, `/docs/system-design` and `/docs/system-design/` serve the same HTML
with canonical `https://argon.network/docs/system-design`. A canonical tag tells
search engines which URL to prefer; it does not redirect visitors or guarantee
which URL a search engine will select. Existing docs overview aliases identify
their primary document as canonical.

The explainer has its own fixed host rules: `/why-its-better` returns its generated
HTML, and `/why-its-better/` returns HTTP 301 to that canonical URL. Its title is
`The Better Stablecoin | Argon`. The legacy `/secret-plan` URL, with either slash
form, redirects to `/launch-plan`.

`/trade` remains a client-rendered page with `noindex, nofollow` in its initial
HTML. Unknown URLs return HTTP 404 with a generated, noindex `404.html` page.
Do not set `catchall_document: index.html`, which would return 200 for unknown URLs.

Private `/invite/:inviteEnvelope` URLs are not a finite public page list and
cannot be prerendered. They retain their client-rendered invite interface and
noindex status, but direct visits still receive HTTP 404 under this static-host
policy. Giving arbitrary invite URLs HTTP 200 would require a separate hosting
rule or an edge/server handler. This change does not add one.

## DigitalOcean configuration for deployment review

`.do/website.proposed.yaml` is a complete proposed specification based on the
saved production app specification inspected in the control panel on November 20,
2026. The app is
named `website`; its existing static component is named `website-staging` and
pulls the `deployed-production` branch. The proposal preserves those names,
domains, and other settings. It changes only:

- Four exact ingress rules ahead of the existing `/` rule: the explainer rewrite
  and redirect, and both legacy launch-plan redirects.
- The static site's `error_document` from `index.html` to the generated `404.html`.

`.do/site-ingress.json` contains the same four rules for the local verifier.
Neither file updates DigitalOcean when committed. At deployment, export the live
specification again, compare it with the proposal, and review any intervening
changes before applying it. Publish the generated files before changing the error
document. No Node service, global fallback, or CI update of DigitalOcean is needed.

DigitalOcean documents these fields in its
[app specification reference](https://docs.digitalocean.com/products/app-platform/reference/app-spec/#ingress)
and [rewrite and redirect guide](https://docs.digitalocean.com/products/app-platform/how-to/url-rewrites/).

## Verify the production build

Run `yarn build:production`, then `yarn verify:production`.
The verifier serves the output locally using the proposed exact ingress rules
and static directory indexes. It checks every generated route and both slash
forms, initial HTML and full article bodies without JavaScript, metadata,
local styles and images, fixed redirects, unknown-URL 404s, and `/trade/` noindex.
It does not deploy or prove the live DigitalOcean settings have changed.

For browser checks, run `yarn preview:production` and open the printed URL.
Follow the homepage's explainer link, refresh it, and check its animations.
Check docs, calculator controls, article navigation, and page metadata as well.
Use `yarn preview:production dist-production --fail-data` to return 503 for data
requests and verify that bundled content stays readable. Globe data will also
fail in this mode.

After deployment, repeat HTTP checks against `https://argon.network`, inspect
the explainer's canonical URL in Google Search Console, and request indexing.
