# Development Guide

## Prerequisites

- **Node.js 22+** (or [Nix](https://nixos.org/) with flakes enabled via the included [`flake.nix`](../flake.nix))

---

## Local Setup

```bash
git clone https://github.com/benaduggan/recipes.git
cd recipes
cp .env.example .env

# Option A: standard Node 22
npm install

# Option B: Nix devShell
nix develop -c npm install
```

Start the dev server at **http://localhost:3000**:

```bash
npm run dev
```

### Seeding Sample Recipes

To populate 4 sample recipes (Corn Casserole, Overnight French Toast, Paprikas, and Lisa's Macaroni and Cheese) into your local `./data/recipes.db`:

```bash
npm run seed
```

You can also click **Load 4 Family Sample Recipes** from the empty Home screen.

---

## Commands

| Script | Description |
| :--- | :--- |
| `npm run dev` | Start TanStack Start + Vite dev server on port `3000` |
| `npm run build` | Production build (client + SSR + Nitro `node-server` in `.output/`) |
| `npm start` | Run the compiled production server (`node .output/server/index.mjs`) |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm test` | Run the Vitest unit & integration test suite |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run seed` | Seed the 4 sample recipes into `DATA_DIR/recipes.db` |

---

## Project Structure

```text
├── .github/workflows/
│   ├── ci.yml                 # Build, typecheck, and Vitest on PRs & main
│   └── docker.yml             # Verify, build/push GHCR image, auto-tag CalVer release
├── deploy/
│   └── Caddyfile.example      # Reference Caddy config with public-share isolation
├── docs/                      # Deployment, configuration, and development docs
├── public/                    # PWA manifest, robots.txt, SVG favicon, PNG app icons
├── src/
│   ├── lib/                   # Pure shared domain logic
│   │   ├── scaling.ts         # Arbitrary scaling, vulgar fractions, pluralization
│   │   ├── density.ts         # 85+ staple pantry density table & 3-tier weight converter
│   │   ├── ingredient-parser.ts # Quick-add line parser
│   │   ├── plain-text.ts      # Scaled/altitude-aware Copy Recipe formatter
│   │   ├── identity.ts        # localStorage fallback identity helper
│   │   ├── chat-storage.ts    # Page-segmented Ask Chef thread persistence
│   │   └── types.ts           # Shared TypeScript interfaces & Zod schemas
│   ├── server/                # Server-only code (SQLite, media, backups, AI)
│   │   ├── db/                # Drizzle schema, WAL/FTS5 bootstrap, sample seeds
│   │   ├── recipes.ts         # CRUD, revisions, soft-delete, comments, share tokens
│   │   ├── media.ts           # sharp WebP processing & safe path resolution
│   │   ├── backup.ts          # Weekly VACUUM INTO scheduler & retention pruning
│   │   ├── identity.ts        # Reverse-proxy header identity extraction
│   │   ├── url-fetcher.ts     # SSRF-guarded JSON-LD + Readability URL extractor
│   │   ├── ai.ts              # OpenRouter + Vercel AI SDK streaming & extraction
│   │   └── fns.ts             # TanStack Start createServerFn endpoints
│   ├── components/            # Editorial UI components (viewer, editor, chat, lightbox)
│   └── routes/                # File-based TanStack Start pages & API routes
│       ├── _app/              # Authenticated app pages (home, recipes, trash, settings)
│       ├── share/$token.tsx   # Strictly isolated public share page
│       └── api/               # /api/health, /api/ai/chat, /api/uploads, /api/share-media
└── tests/                     # Vitest unit & SQLite/sharp integration tests
```

---

## CI/CD & Automated Releases

- **Pull Requests:** Both `.github/workflows/ci.yml` and `.github/workflows/docker.yml` run `npm run build`, `npm run typecheck`, `npm test`, and a dry-run Docker build.
- **Pushes to `main`:** Once verification passes, `.github/workflows/docker.yml` computes the next CalVer tag (`YYYY-MM-DD.<n>`), pushes `ghcr.io/benaduggan/recipes:<tag>` (plus `:sha-<commit>` and `:latest`), and creates a matching Git tag and GitHub Release.
