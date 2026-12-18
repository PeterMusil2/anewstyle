# ANEW STYLE

A Bun workspace for the bilingual Astro website, the Czech and English store,
and the shared component library.

## Develop locally

Use Node 24.15.0 and Bun 1.4.3.

```sh
bun install --frozen-lockfile
bun run dev:all
```

| Workspace | Local address | Responsibilities |
| --- | --- | --- |
| `apps/web` | `localhost:4321` | Static Astro website, Decap at `/admin/` and Pages Functions |
| `apps/eshop` | `127.0.0.1:4323` | Czech storefront, English at `/en/` and React checkout |
| `apps/design-system` | `localhost:6006` | Storybook 11, theme and accessibility examples |

`bun run dev:all` starts all three apps with one command.
For individual apps, use `bun run dev`, `bun run shop:dev` or `bun run storybook`.
Start the Decap proxy separately with `bun run cms:local` if you need to edit
content. It writes paths relative to the repository root.
Editor-owned JSON lives in `packages/content`. Brand tokens and button styles
are shared with the existing site. Pricing and AR device handling live in
`packages/pricing` and `packages/ar`.

## Verify

```sh
bun run test
bun run typecheck
bun run build
bun run shop:preview
```

The build produces minified, hashed storefront assets in `apps/eshop/dist`.
Checkout fields and the 3D viewer load on demand. The default storefront is a
review build with sample catalogue data, in-memory reservations and simulated
orders. The sample 3D model illustrates AR placement using the existing web
asset. Store-specific 3D assets and legal document translations are release
checks.

## Test the recovered Worker

Keep the deployed Worker reference outside this public repository. The test
suite expects three local files in a private reference directory.

| File | Contents |
| --- | --- |
| `index.mjs` | Deployed Worker JavaScript |
| `schema.sql` | D1 schema including views, indexes and triggers |
| `catalogue-seed.json` | Catalogue and freight tables with cleared reservation state |

Run the suite against a fresh loopback Worker and local D1. The test runner
uses sandbox payments, creates an isolated database, and tears it down after
the tests. No mail credentials are supplied.

```sh
SHOP_WORKER_REFERENCE=/absolute/path/to/private/reference bun run shop:test:worker
```

For browser verification with a local sandbox Worker running on port 8789,
start `SHOP_LOCAL_WORKER=1 bun run shop:dev`. That mode uses the Worker API
via a loopback proxy. Production builds default to the review experience.

Generate a catalogue price update with `bun run shop:price-sql`. The output is
one atomic SQL statement for base panels and sets. Apply it in the local
environment and rerun the Worker tests before using it as a release step.
Existing order and shipping data are outside the statement's scope.

Cloudflare settings and release order are in [DEPLOY.md](DEPLOY.md).
