# The Graduation Archive

*A chapter to remember. A lifetime of memories.*

**Live site: [graduation.dungnguyen.workers.dev](https://graduation.dungnguyen.workers.dev)**

A public photo archive for graduation memories. Anyone can browse the albums and share their own photos, and shared photos appear right away. The owner manages albums and photos in a password-protected area (`/admin`).

## Stack (free tier)

| Part | Service | Free allowance |
| --- | --- | --- |
| Website + API | Cloudflare Workers, React Router v8 (server-rendered) | 100,000 requests/day |
| Database (albums, captions) | Cloudflare D1 (SQLite) | 5 GB, 5M reads/day |
| Photo files | Cloudflare R2 | 10 GB storage, free downloads |
| Styling | Tailwind CSS v4, photo-first components | — |

Uploads stop at `STORAGE_LIMIT_MB` (9,500 MB by default, set in `wrangler.jsonc`), so the archive cannot grow past the R2 free tier.

## How uploads work

1. The browser resizes each photo to a display image (longest side at most 2560 px) and a thumbnail (at most 800 px), as WebP, or JPEG where the browser cannot write WebP. Re-encoding drops all EXIF data, including GPS location.
2. The server checks the bytes are really WebP or JPEG, reads the true size, and **removes EXIF/XMP blocks again**, in case someone posts a file directly to the API.
3. A SHA-256 fingerprint of the original file blocks duplicate uploads.
4. Limits for visitors: photos per hour per IP address (60 by default) and photos per day for everyone together (1,000 by default). The owner changes both in **Owner's desk → Settings**; until then the `GUEST_UPLOADS_PER_HOUR` and `GUEST_UPLOADS_PER_DAY` values in `wrangler.jsonc` apply. The owner has no limit.
5. Visitor uploads are always published. Only the owner can save drafts. Draft images return 404 to everyone except the owner.
6. Optional spam check (off by default): see [Spam check](#spam-check-optional).

## Run it locally

Requires [Bun](https://bun.sh) 1.4+ and Node 22+ (Wrangler and Vite run on Node; Bun installs packages and runs the scripts).

```bash
bun install
cp .dev.vars.example .dev.vars      # then edit: set OWNER_PASSWORD and a long SESSION_SECRET
bun run setup:local                 # creates the local database + 5 starter albums + sample placeholder photos
bun run dev                         # http://localhost:5173
```

The local database and photo storage are simulated on your computer (in `.wrangler/`), so no Cloudflare account is needed. The sample photos are labelled "Sample photo · replace me" and exist **only** locally.

## Tests

| Command | What it checks |
| --- | --- |
| `bun run typecheck` | TypeScript types |
| `bun run test` | Vitest: unit tests in Node (metadata removal, formatting, file rules, upload limits), then the photo-preparing code in Chromium, Firefox and WebKit (JPEG, PNG, rotated iPhone photos, HEIC, large photos) |
| `bun run test:e2e` | Playwright: a visitor uploads JPEG, PNG and HEIC photos through the site on desktop Chrome, Firefox and Safari, an iPhone 15 and a Pixel 7, and the photos appear in the album |
| `bun run build` | Production build |

Use `bun run test`, not `bun test`: `bun test` starts Bun's own test runner instead of Vitest.

The browser tests need the browsers once: `bun run browsers:install`. On Linux, WebKit also needs system libraries: `sudo bunx playwright install-deps webkit`.

The end-to-end tests start their own dev server on port 5273 with an empty database in `.wrangler/e2e`, so they never touch your local preview data. Test photos live in `tests/fixtures/`.

The GitHub Actions workflow in `.github/workflows/ci.yml` runs all of these on every push and pull request.

## Deploy to Cloudflare (free)

You need a free Cloudflare account. Run all commands in this folder.

```bash
bunx wrangler login

# 1. Create the database. Copy the printed database_id into wrangler.jsonc (d1_databases → database_id).
bunx wrangler d1 create graduation-archive

# 2. Create the photo bucket. (The first time, Cloudflare may ask you to enable R2 in the dashboard.)
bunx wrangler r2 bucket create graduation-archive-photos

# 3. Set the two secrets (you are prompted for each value).
bunx wrangler secret put OWNER_PASSWORD
bunx wrangler secret put SESSION_SECRET       # e.g. the output of: openssl rand -base64 48

# 4. Create the tables and the 5 starter albums in the real database.
bun run db:migrate:remote

# 5. Build and deploy.
bun run deploy
```

The site is then live at `https://graduation.<your-subdomain>.workers.dev` (the Worker `name` in `wrangler.jsonc`, then your account's workers.dev subdomain). To use your own domain, add it under Workers → your worker → Settings → Domains & Routes.

Never run `bun run db:seed:local` with `--remote`: the sample photos are only for local previews.

### Automatic deploys (CI/CD with GitHub Actions)

`.github/workflows/ci.yml` does two things:

- **CI**: every pull request into `main`, and every push to `main`, runs the type check, the unit and browser tests, the end-to-end upload tests, and the build. Branch protection on `main` requires this `check` to pass before a pull request can be merged.
- **CD**: every push to `main` (including a merged pull request) applies new database migrations, deploys with `bun run deploy`, and confirms the live site answers. Pull requests never deploy.

It needs two repository secrets (GitHub → Settings → Secrets and variables → Actions):

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with **Workers Scripts: Edit** and **D1: Edit**
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account id

GitHub Actions is free for public repositories.

Optional local check: `bun run hooks:install` adds a git pre-push hook that runs the type check and unit tests before a push to `main` (skip once with `SKIP_CHECKS=1 git push`).

## Spam check (optional)

Cloudflare Turnstile is a free "are you a person?" widget. When it is on, a visitor completes it once after choosing photos, and can then upload for 2 hours. The owner never sees it. It is off until both keys are set.

1. In the Cloudflare dashboard, open **Turnstile → Add widget**. Add your site's hostname (for example `graduation.<your-subdomain>.workers.dev`) and choose **Managed** mode.
2. Paste the **Site Key** into `wrangler.jsonc` → `vars` → `TURNSTILE_SITE_KEY`.
3. Save the **Secret Key** as a secret: `bunx wrangler secret put TURNSTILE_SECRET_KEY`
4. Deploy again: `bun run deploy`

To turn it off, set `TURNSTILE_SITE_KEY` back to `""` and deploy.

To try it locally, add Cloudflare's test keys to `.dev.vars`: `TURNSTILE_SITE_KEY=1x00000000000000000000AA` with `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA` (always passes) or `2x0000000000000000000000000000000AA` (always fails).

## Personalise

- University, year, date, and tagline: `app/config/site.ts`
- Starter albums: edit them in `/admin` after deploying, or change `migrations/0002_starter_albums.sql` before the first deploy.
- Colours and fonts: the `@theme` block at the top of `app/app.css`
- Sharing preview image: `public/og-image.png` (1200 × 630)

## Project layout

```
app/
  config/site.ts           editable site details
  components/              UI: SiteHeader, PhotoHero, AlbumCard/AlbumGrid, PhotoCard,
                           PhotoGallery, PhotoLightbox, FavoriteButton, UploadDropzone, Uploader, …
  lib/                     browser + shared code: types, favorites (localStorage), image resizing
  server/                  server-only adapters
    db.server.ts           every SQL query (D1)
    storage.server.ts      photo files (R2)
    auth.server.ts         owner login, signed session cookie, rate-limited
    human-check.server.ts  optional Turnstile spam check and the 2-hour upload pass
    uploads.server.ts      upload rules and limits
    image-file.server.ts   WebP/JPEG validation and metadata removal
  routes/                  pages and endpoints (see app/routes.ts)
migrations/                database schema + starter albums
scripts/seed-local.sql     local-only placeholder photos
```

## Notes and limits

- Favorites are saved in each visitor's browser (localStorage). They do not sync between devices.
- HEIC photos (the iPhone camera's default format) upload from every browser. When the browser cannot open HEIC itself, the page downloads a HEIC converter (libheif, about 3 MB) for that upload only.
- Visitors can upload without signing in, as requested, so spam is possible. The rate limits cap it, the owner can delete any photo in `/admin`, and you can turn on the [spam check](#spam-check-optional).
