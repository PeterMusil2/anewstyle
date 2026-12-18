# Deployment — Cloudflare Pages

The site is a static Astro build deployed to **Cloudflare Pages**. Every push to
`master` triggers a build and Cloudflare serves the website workspace’s `dist/`. The
custom domain `anewstyle.cz` points at the Pages project.

- **Repository:** `PeterMusil2/anewstyle`
- **Root directory:** `apps/web`
- **Build command:** `(cd ../.. && bun install --frozen-lockfile) && bun run build`
- **Build variables:** `SKIP_DEPENDENCY_INSTALL=1`, `BUN_VERSION=1.4.3`, `NODE_VERSION=24.15.0`
- **Include watch paths:** `apps/web/*`, `packages/content/*`, `packages/tokens/*`, `packages/ui/*`, `package.json`, `bun.lock`
- **Build output directory:** `dist` (also declared in `apps/web/wrangler.toml`)
- **Production branch:** `master`
- **Build secrets:** none. `CLOUDINARY_URL` is a runtime secret of the
  `/api/cloudinary` Pages Function (CMS video and product uploads).

## Move the existing Pages project

Use a preview to verify the workspace build and the Pages Functions under
`apps/web/functions/`, including GitHub OAuth, signed Cloudinary uploads,
contact and `/mcp`. Confirm that a gallery photo is visible before publication
with an editor session against a private repository. Schedule the production
root change alongside the merge, after recording the current Pages configuration
and deployment so both can be restored. Keep the existing domain and bindings.

Required runtime variable names for the contact endpoint are `RESEND_API_KEY`,
`CONTACT_TO`, `CONTACT_FROM`, `CONTACT_SHEETS_WEB_APP_URL` and
`CONTACT_SHEETS_SHARED_SECRET` according to the enabled integrations.

## One-time Cloudflare setup

1. Sign in at <https://dash.cloudflare.com> → **Workers & Pages** → **Create** →
   **Pages** → **Connect to Git**.
2. Authorize GitHub and select the `PeterMusil2/anewstyle` repository.
3. Configure the build:
   - **Production branch:** `master`
   - **Framework preset:** `Astro` (or `None` — the settings below win either way)
   - **Root directory:** `apps/web`
- **Build command:** `(cd ../.. && bun install --frozen-lockfile) && bun run build`
- **Build variables:** `SKIP_DEPENDENCY_INSTALL=1`, `BUN_VERSION=1.4.3`, `NODE_VERSION=24.15.0`
- **Include watch paths:** `apps/web/*`, `packages/content/*`, `packages/tokens/*`, `packages/ui/*`, `package.json`, `bun.lock`
   - **Build output directory:** `dist`
4. Add environment variables (Settings → Environment variables), for the
   **Production** environment:
   - `CLOUDINARY_URL` = `cloudinary://<API_KEY>:<API_SECRET>@<CLOUD_NAME>`
     — click **Encrypt** so it's stored as a secret. Only the CMS upload
     function uses it (gallery videos, product files).
5. **Save and Deploy.** The first build runs immediately.

## Custom domain (anewstyle.cz)

Once a build succeeds on the `*.pages.dev` URL:

1. Pages project → **Custom domains** → **Set up a custom domain** → add
   `anewstyle.cz` (and `www.anewstyle.cz` if used).
2. Update DNS to the records Cloudflare shows. If the domain's DNS is already on
   Cloudflare this is automatic; otherwise point the records as instructed.
3. Remove the old GitHub Pages A/AAAA records once Cloudflare is serving.

`astro.config.mjs` sets `site: "https://anewstyle.cz/"`, which drives the sitemap
and canonical URLs — it needs no change for Cloudflare.

## Getting `CLOUDINARY_URL`

`CLOUDINARY_URL` bundles the cloud name, API key and API secret in one string:

```
cloudinary://<API_KEY>:<API_SECRET>@<CLOUD_NAME>
```

To find it:

1. Sign in at <https://console.cloudinary.com>.
2. **Programmable Media → Dashboard**. The **Product Environment Credentials**
   panel lists `Cloud name`, `API Key` and `API Secret` (click to reveal the
   secret). Many dashboards show the ready-made `CLOUDINARY_URL=...` line — copy
   the part after `=`.
   - Alternatively: **Settings (gear) → API Keys** → reveal the secret and
     assemble the string yourself.
3. This is the **same account** the `AnewStyle/Gallery` folder lives in, so it is
   the same `CLOUDINARY_URL` used by the brand-design site.

> ⚠️ The API secret grants write access to the media library. Keep it out of the
> repo — it lives only in the Cloudflare Pages env var (encrypted) and, for local
> builds, in a git-ignored `.env` (see `.env.example`).

## Local build

```bash
bun run build        # admin:build → images → typecheck → astro build
bun run preview      # serve dist/ locally
```

The build needs no secrets: gallery photos are files in `public/media/`, and
gallery videos are plain Cloudinary delivery URLs stored in the CMS data.

## Decap CMS (`/admin/`)

The CMS edits products, the price list and the FAQ and commits to this
repository (editorial workflow: every change is a pull request, so Cloudflare
builds a preview before it is published).

GitHub sign-in needs a small OAuth server – it runs as Cloudflare Pages
Functions in `functions/api/auth.ts` and `functions/api/callback.ts`.

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
   - Homepage URL: `https://anewstyle.cz`
   - Authorization callback URL: `https://anewstyle.cz/api/callback`
2. Copy the **Client ID** and generate a **Client secret**.
3. Cloudflare Pages project → **Settings → Variables and Secrets**
   (Production):
   - `GITHUB_CLIENT_ID` = client ID
   - `GITHUB_CLIENT_SECRET` = client secret (**Encrypt**)
4. Redeploy. Editors with write access to `PeterMusil2/anewstyle` can now sign
   in at `https://anewstyle.cz/admin/`.

Local editing without GitHub: run `bun run dev` and `bun run cms:local` side by
side and open `http://localhost:4321/admin/` – changes are written straight to
the working copy.

## Agent endpoints

Nothing to configure – they deploy with the site:

- `/llms.txt` – Markdown summary (prices, FAQ, contact) for LLMs.
- `/agent/site.json` – the same facts as JSON (cs + en).
- `/mcp` – read-only MCP server (Cloudflare Pages Function). Test:
  `curl -s https://anewstyle.cz/mcp -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`

## Gallery media from the CMS

**CMS → Galerie** lists the whole gallery (`packages/content/src/gallery-cms.json`).
Editors need only their CMS (GitHub) login.

- **Photos and 360° panoramas live in this repository.** The upload dialog
  (`public/admin/media-upload.js`) bakes the ANEW STYLE watermark into the
  full-size image, encodes AVIF widths in the browser (photos 400–1800 px,
  panoramas 800/2048/4096 px, never upscaled) and commits them to
  `public/media/<images|360>/` through the GitHub API in one `[skip ci]`
  commit. The gallery entry stores only the base path; the site reads widths
  and sizes from the files. Rules: `src/lib/image-pipeline.ts`.
- **Videos stay on Cloudinary** (cloud `lukaschylik`): `/api/cloudinary` signs
  the upload for editors with push access, the file goes straight to
  `AnewStyle/<Gallery|Bonus>/videos`.
- Saving the gallery goes through the editorial workflow like any other edit;
  the photo files are already on `master` and go live with the publish.
- Bulk import without the CMS:
  `bun scripts/image-set.ts <file-or-url> /media/images/<name> [photo|360]`.
  Watermark artwork: `public/images/logos/watermark.svg` →
  `bun scripts/watermark.ts` re-renders `public/admin/watermark.png`.
- Product photos and 3D files picked in the CMS still go to Cloudinary
  (`AnewStyle/Products/…`); the site accepts both Cloudinary URLs and the
  older file names in `public/`.

## Store and Storybook release

The current test store and the prepared production Worker keep their existing
domains and databases. Use a separate staging Worker and D1 binding for the
monorepo. The current Worker caches only shared catalogue responses for 45
seconds and overlays cart availability per request. Preserve this behavior
and validate quotes against D1 at checkout.

1. Reconcile the original shop source with the recovered version and move
   it into version control after the repository visibility has changed.
   Keep the server entry point and migrations outside the store's static
   asset directory and disable public source maps.
2. Run the Worker integration suite against fresh local D1 and review the
   Czech and English checkout, legal content and AR on real devices.
3. Build the store static assets and use them as the new Worker's asset
   directory. Configure its new D1 binding, versioned migrations, runtime
   payment variables and Cloudflare Access for the administrative routes.
4. Verify the staging domain's cache headers and gzip/Brotli negotiation.
   Publish Storybook from `apps/design-system/dist` in a separate Pages project
   with watch paths for `apps/design-system/*`, `packages/tokens/*` and
   `packages/ui/*`.
5. After approval, switch the store domain and update the centralized store
   link on the website. Keep the prior deployment and domain assignment
   available for rollback.
