# Deployment Guide

Recipes is packaged as a single non-root Node.js 22 Docker container (`ghcr.io/benaduggan/recipes`) with one persistent `/data` mount.

---

## 1. Persistent Data Directory (`/data`)

Mount a host directory or container volume to `/data`. Inside `/data`, the app automatically creates and manages:

```text
/data
├── recipes.db         # SQLite database (WAL mode)
├── recipes.db-wal     # Write-ahead log
├── recipes.db-shm     # Shared memory index
├── uploads/           # sharp-processed WebP photos & 400px thumbnails
└── backups/           # Weekly atomic SQLite snapshots (last 12 retained)
```

### Container User & Permissions

The container runs as non-root user **`node` (`uid=1000`, `gid=1000`)** by default.

- If using a host bind mount (e.g. `./data:/data`), make sure the host directory is writable by UID `1000` (or pass `--user <uid>:<gid>` matching your host user):
  ```bash
  mkdir -p ./data/uploads ./data/backups
  chown -R 1000:1000 ./data
  ```
- Using a host bind mount makes it easy to include `/data/backups` and `/data/uploads` in your existing offsite backup or sync tool (Syncthing, Restic, Borg, etc.).

---

## 2. Running with Docker Compose

```yaml
services:
  recipes:
    image: ghcr.io/benaduggan/recipes:2026-11-28.1 # or :latest
    container_name: recipes
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      NODE_ENV: production
      HOST: 0.0.0.0
      PORT: 3000
      DATA_DIR: /data
      TZ: America/Denver
      PUBLIC_BASE_URL: https://recipes.example.com
      DEFAULT_ALTITUDE_FT: 5300
      OPENROUTER_API_KEY: ${OPENROUTER_API_KEY:-}
      AI_MODEL: openai/gpt-6-luna
    volumes:
      - ./data:/data
```

Start the service:

```bash
docker compose up -d
```

Verify liveness via the built-in health endpoint:

```bash
curl http://localhost:3000/api/health
# {"status":"ok","timestamp":"..."}
```

---

## 3. Reverse Proxy & External Authentication (Caddy)

Recipes intentionally avoids building an internal user/password system. Instead, place it behind a reverse proxy that handles authentication for your group (e.g. **Caddy + `caddy-security`**, **Authelia**, **Authentik**, **OAuth2 Proxy**, or **Caddy `basic_auth`**).

### Defense-in-Depth Public Share Links

Every recipe automatically comes with a ready-to-share `/share/<24-char-token>` URL (which can be rotated anytime from the **Share** modal). To let recipients outside your auth group view *only* that shared card without exposing anything else:

1. Allow **only `GET` and `HEAD`** requests without auth for:
   - `/share/*` — read-only recipe card (SSR-rendered, `noindex`, zero navigation, zero comments, zero AI, and zero client `/_serverFn/*` calls)
   - `/api/share-media/*` — serves **only** hero/gallery photos belonging to the active recipe matching `:token` (or the parent recipe's hero photo when sharing a remix; comment photos and other recipes' photos return `404`)
   - `/assets/*`, `/icons/*`, `/manifest.json`, `/favicon.svg`, `/robots.txt` — static frontend bundles & icons
2. Keep **everything else** (`/`, `/recipes/*`, `/trash`, `/settings`, `/_serverFn/*`, `/api/ai/*`, `/api/uploads/*`, and all `POST` requests) strictly behind your auth policy.

Shared links can include cooking defaults in the query string (batch multiplier, measurement mode, and high-altitude mode). Shared links start with a fresh checklist, and the viewer can check items as they cook. Signed-in viewers are automatically redirected to the corresponding private recipe or remix with those defaults preserved: immediately during SSR if the proxy injects identity headers on `/share/*`, or client-side via a lightweight `/api/auth-status` check when `/share/*` bypasses proxy authentication (as in the example below). Guests stay on the read-only public card, and the Share modal's public preview (`?preview=true`) bypasses this redirect.

See [`deploy/Caddyfile.example`](../deploy/Caddyfile.example) for a complete, ready-to-adapt Caddy configuration:

```caddyfile
recipes.example.com {
	encode zstd gzip

	@public_share {
		method GET HEAD
		path /share/* /api/share-media/* /assets/* /icons/* /manifest.json /favicon.svg /robots.txt
	}

	handle @public_share {
		reverse_proxy 127.0.0.1:3000
	}

	handle {
		authorize with recipes_auth
		reverse_proxy 127.0.0.1:3000
	}
}
```

---

## 4. Upgrading

If you pin a CalVer release tag (e.g. `2026-11-28.1`), update the tag in your compose/container config and recreate the container:

```bash
docker compose pull
docker compose up -d
```

SQLite schema initialization is idempotent on startup, and your data lives safely in `/data`.
