# Azure Landcast

Tools for people who manage Azure with Terraform. A static Hugo site, published on Cloudflare Workers.

Every tool belongs to one moment of that work: import, write, upgrade or destroy. If an idea is only
about Azure or only about Terraform, it does not belong here.

Everything starts by choosing a resource: the search (`chooser.html`, `assets/chooser.ts`) opens
`/azurerm/<name>/`, where each moment is a gate. The tools in `/tools/` are for many resources at once.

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
Domains are set in `routes` in `wrangler.jsonc`, not in the dashboard.

## Adding a tool

1. `content/tools/<id>/index.md` with `title`, `description`, `tool: <id>` and `stage` (`import`, `write`, `upgrade` or `destroy`, or `state` for the state reader, which serves the four).
   Its card in Departures comes from `pass`: what you have (`from`), what you get (`to`), `text` and `action`.
   `newest_versions: true` fills `from` and `to` with the last two azurerm versions.
2. `assets/tools/<id>/main.ts`, mounted on `#tool`.
3. Logic in `logic.ts` and tests in `logic.test.ts`.

The catalog updates itself. Tools that do not exist yet go in `planned`, in `content/tools/_index.md`. Use the CSS color variables so both themes work.
The CSP (`static/_headers`) blocks every network request from the pages; if a tool
needs to load its own data, change `connect-src 'none'` to `'self'`.

## azurerm data

`data/azurerm` records, for every azurerm resource since 4.0.0, which properties replace the
resource when they change, and in which version that changed. It is read from the provider docs.

```bash
npm run data:azurerm   # adds the versions we do not have yet
```

`.github/workflows/azurerm-data.yml` runs it every day and opens a pull request to `dev`.
It stops without touching the data when the numbers look wrong; after checking why,
`npm run data:azurerm -- --force` applies the version anyway.

- `effect`: `replace`, `conditional` (depends on the values) or `update` (no replacement documented).
- `confirmed`: the provider changelog reports the change. If `false`, it may only be a docs fix.
- `importId`: the example ID in the Import section of the docs.
- `index.json` also has the release date of each version, for the arrivals board.
- `log`: the changelog lines about the resource. HashiCorp completes them after each release,
  so every run reads the newest changelog again.
- `guides/`: what the official upgrade guide of each major version says about each resource.

`npm run site` turns that data into `assets/azurerm` (not committed): the comparison in
`/tools/azurerm-changes/` and one page per resource in `/azurerm/`. `npm run dev` and both
builds run it. `scripts/azurerm/corrections.json` lists known errors in the provider docs.

In `assets/tools/azurerm-changes`, `advice.ts` decides what each change means for the reader,
`code.ts` marks Terraform code, and `views.ts` draws the parts that every page shares: the line of releases, the list of changes
and the marks (full, half or hollow), always with the same meaning. What the reader chooses is kept after the `#` (`assets/lib/address.ts`), so every link can be shared. `main.ts` is the comparison of every
resource and `page.ts` the page of one.

`assets/tools/state-reader` reads a Terraform state. `logic.ts` drops the secret values while it reads, so the
rest of the tool cannot show them, and a test checks it. `npm run site` writes its data to `assets/azurerm/state.json`.
