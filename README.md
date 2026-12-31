# Azure Landcast

Tools for Azure and Terraform. A static Hugo site, published on Cloudflare Workers.

## Development

Requirements: Hugo 0.146 or later and Node 24.

```bash
npm ci
npm run dev      # http://localhost:1313
npm run build    # type check, tests and site in public/
npm run preview  # serves public/ the way Cloudflare will (headers included)
```

## Environments

| | Test | Production |
|---|---|---|
| Site | dev.azurelandcast.com | azurelandcast.com |
| Branch | `dev` | `main` |
| Worker | `azurelandcast-dev` | `azurelandcast` |
| Build command | `npm run build:dev` | `npm run build` |
| Deploy command | `npx wrangler deploy --env dev` | `npx wrangler deploy --env=""` |
| Build variable `HUGO_VERSION` | `0.172.1` | `0.172.1` |

1. Work on `dev` and push: the change goes live on the test site.
2. Check it on dev.azurelandcast.com.
3. Open a PR from `dev` to `main`. Merging it (merge commit, not squash) publishes to production.

The test site shows a visible banner and sends `noindex` to keep it out of search engines.
Domains: once the zone is active in Cloudflare, set `routes` in `wrangler.jsonc`.

## Adding a tool

1. `content/tools/<id>/index.md` with `title`, `description` and `tool: <id>`.
2. `assets/tools/<id>/main.ts`, mounted on `#tool`.
3. Logic in `logic.ts` and tests in `logic.test.ts`.

The catalog updates itself. Use the CSS color variables so both themes work.
The CSP (`static/_headers`) blocks every network request from the pages; if a tool
needs to load its own data, change `connect-src 'none'` to `'self'`.
