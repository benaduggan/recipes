# Recipes

[![CI](https://github.com/benaduggan/recipes/actions/workflows/ci.yml/badge.svg)](https://github.com/benaduggan/recipes/actions/workflows/ci.yml)
[![Docker Release](https://github.com/benaduggan/recipes/actions/workflows/docker.yml/badge.svg)](https://github.com/benaduggan/recipes/actions/workflows/docker.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-E8B84B.svg)](./LICENSE)

A warm, fast, self-hosted recipe book and kitchen companion designed for small trusted groups.

Built around **actually cooking from your phone or tablet in the kitchen**—with zero social-media bloat, one Docker container, one mounted `/data` directory, and SQLite under the hood.

---

## Highlights

- **Kitchen-First Recipe Cards:** Tactile cream/butter/espresso editorial layout (`Fraunces` + `Inter`), mobile-first tap targets, `sessionStorage`-persisted ingredient & step checklists, and one-tap **Copy Recipe** plain text.
- **Arbitrary Batch Scaling:** `0.5×`–`3×` presets, custom multipliers, and a **Target Servings** stepper with kitchen-friendly fractions (`⅛`, `¼`, `⅓`, `½`, `⅔`, `¾`), ranges, and automatic unit/noun pluralization.
- **Weight vs. Volume Switching:** Toggle `Volume`, `Weight (g)`, or `oz` using a 3-tier strategy—explicit per-ingredient `weight_grams`, direct mass conversions, and a built-in **85+ staple pantry density table** (with `~` indicators for estimates and clean passthrough for count items like eggs or cans).
- **High-Altitude Mode:** Optional per-recipe elevation overrides (adjusted oven temp, cook time, inline ingredient deltas, and tips) toggled off by default and configurable for your home elevation in `/settings`.
- **Open Wiki Editing with Safety Net:** No internal login friction—sits behind your reverse proxy auth (`Caddy`, `Authelia`, `Authentik`, `OAuth2 Proxy`, or Basic Auth), automatically records full pre-edit JSON snapshots with diff & one-click restore, and soft-deletes into Trash.
- **Instant Full-Text Search & Tags:** SQLite **FTS5** search across titles, ingredients, steps, and tags with multi-tag filtering and sorting.
- **Cooking Notes & Photo Log:** Chronological *"I Made This"* comments with up to 4 auto-resized WebP photos per note (`sharp` EXIF auto-orient + 1600px/400px thumbnails), full-screen lightbox, and one-click hero promotion.
- **AI Sous-Chef & Recipe Import (Optional):** Built-in **Ask Chef** drawer aware of your live batch multiplier, unit toggle, altitude mode, and family notes (with page-segmented `localStorage` threads), plus **Import with AI** from URLs (JSON-LD + Readability), pasted text, or cookbook/handwritten photos.
- **Locked-Down Public Share Links (`/share/:token`):** Opt-in, revocable read-only cards with zero navigation, zero comments, zero AI, `noindex`, and strictly scoped `/api/share-media/:token/:photoId`.
- **Automated Weekly SQLite Backups & PWA:** Online `VACUUM INTO` snapshots every Sunday at 3:00 AM (retains last 12) plus manual trigger in `/settings`, and full "Add to Home Screen" PWA support.

---

## Quick Start (Docker)

### Docker Compose (Recommended)

```bash
curl -O https://raw.githubusercontent.com/benaduggan/recipes/main/docker-compose.yml
mkdir -p ./data
docker compose up -d
```

Open **http://localhost:3000** — 4 starter recipes are pre-loaded on first start so you can immediately try scaling, weight/volume switching, checklists, and high-altitude mode.

### Docker Run

```bash
docker run -d \
  --name recipes \
  --restart unless-stopped \
  -p 3000:3000 \
  -v ./data:/data \
  -e TZ=America/Denver \
  -e OPENROUTER_API_KEY= \
  ghcr.io/benaduggan/recipes:latest
```

> **Pinning releases:** Every push to `main` automatically publishes a CalVer image tag (`YYYY-MM-DD.<n>`, e.g. `ghcr.io/benaduggan/recipes:2026-11-28.1`) alongside `:latest` and `:sha-<commit>`. Pinning a specific date tag is recommended for reproducible deployments.

---

## Configuration

All configuration is passed via environment variables (copy [`.env.example`](./.env.example) for local runs):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP port the server listens on |
| `HOST` | `0.0.0.0` | Network interface bind address |
| `DATA_DIR` | `/data` (Docker) / `./data` (dev) | Persistent directory for `recipes.db`, `uploads/`, and `backups/` |
| `TZ` | `America/Denver` | Timezone used for automated Sunday 3:00 AM SQLite backups |
| `PUBLIC_BASE_URL` | *(optional)* | External URL (e.g. `https://recipes.example.com`) |
| `DEFAULT_ALTITUDE_FT` | `5300` | Initial high-altitude reference elevation in feet (editable in `/settings`) |
| `OPENROUTER_API_KEY` | *(optional)* | Enables **Ask Chef**, **Import with AI**, **Estimate Weights**, and **Suggest High-Altitude**. App works cleanly without it. |
| `AI_MODEL` | `openai/gpt-6-luna` | OpenRouter model ID used for chat and structured extraction |
| `OPENROUTER_BASE_URL` | *(optional)* | Override API base URL (e.g. to point at a self-hosted LiteLLM proxy) |

See **[docs/configuration.md](./docs/configuration.md)** for reverse-proxy identity headers, AI/LiteLLM setup, and backup/restore instructions.

---

## Authentication & Public Share Links

Recipes delegates access control to your reverse proxy (Caddy, Authelia, Authentik, OAuth2 Proxy, or Basic Auth):

- **Authoritative Proxy Identity:** If your proxy forwards user identity headers (`X-Token-User-Name`, `X-Token-User-Email`, `Remote-Name`, or `X-Forwarded-User`), the server automatically tags recipes, edits, uploads, and comments with that verified name (read-only in the UI).
- **Local / Headerless Fallback:** When no auth headers are present (such as local dev or simple shared Basic Auth), users are lazily prompted for a display name on their first write action and remembered in `localStorage`.
- **Isolated Public Sharing (`/share/:token`):** You can allow unauthenticated `GET`/`HEAD` requests to `/share/*`, `/api/share-media/*`, and static assets (`/assets/*`, `/icons/*`, `/manifest.json`, `/favicon.svg`) while keeping every private route, server function, upload, and AI endpoint locked behind auth.

See **[docs/deployment.md](./docs/deployment.md)** and **[`deploy/Caddyfile.example`](./deploy/Caddyfile.example)** for a complete reverse-proxy setup.

---

## Documentation

- **[Deployment Guide](./docs/deployment.md)** — Docker, Docker Compose, Caddy reverse proxy & public-share isolation, persistent volumes, and health checks.
- **[Configuration Reference](./docs/configuration.md)** — Environment variables, proxy auth headers, OpenRouter / LiteLLM AI setup, high-altitude defaults, and SQLite backup/restore.
- **[Brand & Naming Guide](./docs/branding.md)** — Naming, tone, typography, color tokens, and iconography conventions.
- **[Development Guide](./docs/development.md)** — Local setup (Node 22 or Nix), starter sample recipes, project layout, tests, and automated CalVer releases.

---

## Tech Stack

- **Full-Stack Framework:** [TanStack Start](https://tanstack.com/start) (React 19, Vite, TanStack Router, TanStack Query, Nitro `node-server`, Tailwind CSS v4)
- **Database & Search:** SQLite (`better-sqlite3` in WAL mode) + [Drizzle ORM](https://orm.drizzle.team/) + FTS5
- **Media:** [`sharp`](https://sharp.pixelplumbing.com/) (EXIF auto-orient + WebP resizing & thumbnails)
- **AI (Optional):** [Vercel AI SDK](https://sdk.vercel.ai/) + [`@openrouter/ai-sdk-provider`](https://www.npmjs.com/package/@openrouter/ai-sdk-provider)

---

## Feedback & Issues

Have an idea, found a bug, or want to request a change? Please [open an issue on GitHub](https://github.com/benaduggan/recipes/issues).

---

## License

Released under the [MIT License](./LICENSE).
