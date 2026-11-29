# Configuration Reference

## Environment Variables

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `PORT` | No | `3000` | Port the Node server listens on inside the container. |
| `HOST` | No | `0.0.0.0` | Host interface to bind. |
| `DATA_DIR` | No | `./data` (`/data` in Docker) | Root directory for `recipes.db`, `uploads/`, and `backups/`. |
| `TZ` | No | `America/Denver` | Timezone for the weekly Sunday 3:00 AM SQLite backup job. |
| `PUBLIC_BASE_URL` | No | *(empty)* | Public URL of your instance (e.g. `https://recipes.example.com`), sent as `HTTP-Referer` to OpenRouter. |
| `DEFAULT_ALTITUDE_FT` | No | `5300` | Initial high-altitude reference elevation (feet) seeded into SQLite `app_settings` on first boot. Editable anytime in `/settings`. |
| `OPENROUTER_API_KEY` | No | *(empty)* | OpenRouter API key. If unset, all non-AI features run normally and AI UI displays a setup hint. |
| `AI_MODEL` | No | `openai/gpt-6-luna` | Model slug passed to OpenRouter for Sue (AI sous-chef, tool calling, remix proposals, and auto chat titles), recipe ingestion (text & vision), weight estimation, and altitude suggestions. |
| `OPENROUTER_BASE_URL` | No | *(OpenRouter default)* | Optional OpenAI/OpenRouter-compatible base URL (for example, a self-hosted LiteLLM proxy). |

---

## Runtime Settings (`/settings`)

Kitchen Settings surfaces runtime preferences and maintenance tools without restarting the container:

- **Your Identity:** Displays your verified reverse-proxy identity (read-only) or lets you set/update your browser `localStorage` display name in headerless/local mode.
- **High-Altitude Settings (persisted in SQLite `app_settings`):**
  - **Default High-Altitude Elevation (ft):** Displayed on the High Altitude toggle pill and passed to AI altitude suggestions.
  - **Enable High-Altitude Mode by Default:** **Off by default** (`false`). When off, every food recipe card opens in Standard mode and users can flip to High Altitude per recipe. (Drink recipes always keep High-Altitude mode hidden.)
- **AI Status:** Shows whether `OPENROUTER_API_KEY` is configured and which `AI_MODEL` is active.
- **Feedback & Requests (`app_feedback` table):** Inbox for recipe requests, feature ideas, bug reports, and UX notes logged by Sue via its `submit_feedback` tool—supports toggling Open / Resolved or deleting items.
- **Recently Deleted:** Quick link to `/trash` with a live count badge for soft-deleted recipes and remixes.
- **SQLite Backups:** Lists retained weekly snapshots and lets you trigger an immediate online backup.

---

## Reverse-Proxy Identity Headers

When deployed behind an auth-injecting proxy (`caddy-security`, Authelia, Authentik, OAuth2 Proxy, etc.), Recipes automatically reads these request headers in priority order:

1. `X-Token-User-Name` (`caddy-security` `inject headers with claims`)
2. `Remote-Name` (Authelia)
3. `X-Forwarded-User` (OAuth2 Proxy / generic forward auth)
4. Fallback: local part of `X-Token-User-Email` or `Remote-Email`

When any of these headers is present:
- The server **authoritatively enforces** that name on recipe creation, edits, revision restores, comments, and photo uploads.
- The UI displays the signed-in name read-only (no display-name prompt or edit controls).

When no auth headers are present (local development or shared Basic Auth), the app falls back to lazy `localStorage` self-identification on the user's first write action.

---

## Backups & Restoring SQLite

### Automated Weekly Backups
- Every **Sunday at 3:00 AM** (in `TZ`), the server executes SQLite's online `VACUUM INTO` to write a consistent, atomic snapshot to `<DATA_DIR>/backups/recipes-YYYY-MM-DD.db`.
- The **12 most recent** backup files are kept automatically; older snapshots are pruned.
- You can also trigger an immediate snapshot anytime from **`/settings` → Backup Now**.

### Restoring from a Snapshot

1. Stop the container.
2. Back up or remove the current `/data/recipes.db`, `/data/recipes.db-wal`, and `/data/recipes.db-shm`.
3. Copy your chosen snapshot into place:
   ```bash
   cp /data/backups/recipes-2026-11-29.db /data/recipes.db
   ```
4. Start the container.
