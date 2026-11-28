# Family Table — Friends & Family Recipe Book

A warm, fast, clutter-free recipe book and cooking companion designed for ~10 trusted friends and family. Built with **TanStack Start**, **Tailwind CSS**, **Drizzle ORM + SQLite (WAL + FTS5)**, **`sharp`**, and **Vercel AI SDK + OpenRouter (`gpt-6-luna`)**, packaged as a single self-hosted Docker container behind Caddy.

## Features

- **Editorial Kitchen UX:** Fraunces + Inter warm cream/butter/espresso recipe cards, mobile-first tap targets, persistent `sessionStorage` checklists for ingredients & steps.
- **Arbitrary Batch Scaling:** `0.5×`–`3×` presets, custom multiplier, and Target Servings stepper with kitchen-friendly vulgar fractions (`⅓`, `½`, `1¼`) and smart unit/noun pluralization.
- **Weight vs. Volume Toggle:** 3-tier conversion using explicit `weight_grams`, direct mass units, and an 85+ staple built-in pantry density table (with `~` estimated indicators and graceful passthrough for count items).
- **High-Altitude Mode:** Configurable elevation (default 5,300 ft), per-recipe temp/time/ingredient overrides, and one-click AI high-altitude suggestions.
- **Open Wiki Editing & Safety Net:** Authoritative identity from Caddy `google_auth` claim headers (`X-Token-User-Name` / `X-Token-User-Email`) with automatic `localStorage` fallback for local dev, automatic JSON snapshots before every edit, revision diff & one-click restore, and soft-delete Trash.
- **FTS5 Search & Tags:** Instant full-text search across titles, ingredients, steps, and tags with multi-tag filtering and sorting.
- **Comments & "I Made This" Photo Log:** Chronological notes with 1–4 `sharp`-processed WebP photos, lightbox viewer, and one-click hero promotion.
- **Page-Aware Ask Chef Drawer:** Floating AI assistant synced to your live recipe multiplier, unit mode, altitude toggle, and family notes (or the entire recipe index on Home), with page-segmented `localStorage` threads and context-change markers.
- **AI Recipe Ingestion:** Import from URL (JSON-LD + `@mozilla/readability`), pasted text, or cookbook/handwritten photos into a human-in-the-loop draft editor.
- **Locked-Down Public Share Links (`/share/:token`):** Revocable read-only cards with zero navigation, zero comments, zero AI, `noindex`, and strictly scoped `/api/share-media/:token/:photoId`.
- **Automated Weekly SQLite Backups:** Atomic online `VACUUM INTO` snapshots every Sunday at 3:00 AM (retains last 12) plus manual trigger in `/settings`.
- **PWA Support:** Manifest, custom icons, Apple touch icon, and `#FAF5EB` theme color.

## Local Development

With Nix:
```bash
nix develop
npm install
npm run dev
```

Or with Node.js 22 directly:
```bash
cp .env.example .env
npm install
npm run dev
```

Optional: seed the sample Sweet Corn Casserole recipe:
```bash
npm run seed
```

Run checks:
```bash
npm run typecheck
npm test
npm run build
```

## Docker & NixOS Deployment

Build & run locally:
```bash
docker compose up --build
```

Ready-to-paste deployment files for your Nix monorepo are in [`deploy/`](./deploy):
- `deploy/home-server.nix.snippet` — Podman OCI container + agenix secret config for `home-server` (port `3110`)
- `deploy/digdugdev-caddy.nix.snippet` — `recipes.digdug.dev` reverse proxy + `google_auth` + `/share/*` bypass for `digdugdev`
- `deploy/Caddyfile.example` — Generic standalone Caddyfile reference

GitHub Actions workflows in `.github/workflows/`:
- `ci.yml` — Typecheck, Vitest suite, and production build on PRs & pushes to `main`
- `docker.yml` — Builds and publishes `ghcr.io/<owner>/<repo>` images on pushes to `main` and `v*.*.*` tags
