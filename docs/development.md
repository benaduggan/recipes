# Development Guide

## Prerequisites

- **Node.js 22+** (or [Nix](https://nixos.org/) via [`flake.nix`](../flake.nix) / [`default.nix`](../default.nix) + `direnv`)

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

### Starter Sample Recipes

Five starter recipes (*Corn Casserole*, *Overnight French Toast*, *Paprikas*, *Aunt Lisa's Mac and Cheese*, and *Pomegranate Whiskey Sour*) are automatically seeded once on a fresh database. You can also run the CLI seed command manually anytime:

```bash
npm run seed
```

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
| `npm run seed` | Seed the 5 sample recipes into `DATA_DIR/recipes.db` |

---

## Project Structure

```text
├── .github/workflows/
│   ├── ci.yml                 # Build, typecheck, and Vitest on PRs & main
│   └── docker.yml             # Verify, build/push GHCR image, auto-tag CalVer release
├── deploy/
│   └── Caddyfile.example      # Reference Caddy config with public-share isolation
├── docs/                      # Deployment, configuration, branding, and development docs
├── public/                    # PWA manifest, robots.txt, SVG favicon, PNG app icons
├── src/
│   ├── lib/                   # Pure shared domain logic
│   │   ├── scaling.ts         # Arbitrary scaling, vulgar fractions, pluralization
│   │   ├── density.ts         # 100+ staple pantry density table & 3-tier weight/drink converter
│   │   ├── converter.ts       # Volume, weight, pantry density & oven temp converter logic
│   │   ├── ingredient-parser.ts # Quick-add ingredient line parser
│   │   ├── editor-lists.ts    # Sortable ingredient/step list hydration & serialization
│   │   ├── remix-diff.ts      # Original vs. remix ingredient/step/metadata diffing
│   │   ├── plain-text.ts      # Scaled/altitude/drink-aware Copy Recipe formatter
│   │   ├── identity.ts        # localStorage fallback identity helper
│   │   ├── uploads.ts         # Shared client photo upload helper
│   │   ├── chat-storage.ts    # Multi-thread Sue chat history & live context builder
│   │   └── types.ts           # Shared TypeScript interfaces & Zod schemas
│   ├── server/                # Server-only code (SQLite, media, backups, AI)
│   │   ├── db/                # Drizzle schema, WAL/FTS5 bootstrap, 5 sample seeds
│   │   ├── recipes.ts         # CRUD, remixes, revisions, soft-delete, comments, feedback, share tokens
│   │   ├── media.ts           # sharp WebP processing & safe path resolution
│   │   ├── backup.ts          # Weekly VACUUM INTO scheduler & retention pruning
│   │   ├── identity.ts        # Reverse-proxy header identity extraction
│   │   ├── url-fetcher.ts     # SSRF-guarded JSON-LD + Readability URL extractor
│   │   ├── ai.ts              # OpenRouter + Vercel AI SDK streaming, Sue tools, extraction & chat titles
│   │   └── fns.ts             # TanStack Start createServerFn endpoints
│   ├── components/            # Editorial UI components
│   │   ├── ai-elements/       # Streamdown conversation, message, reasoning & tool call cards
│   │   ├── ui/                # Radix Popover & Collapsible primitives
│   │   ├── SueDrawer.tsx      # Tool-calling Sue assistant + multi-thread History drawer
│   │   ├── MeasurementConverter.tsx # Quick Measurement Converter drawer
│   │   ├── RecipeCardView.tsx # Food/drink card viewer, scaling, checklists, remix banner
│   │   ├── RecipeEditor.tsx   # Editor shell with AI weight/altitude helpers
│   │   ├── SortableIngredientList.tsx # @dnd-kit sortable ingredients & section headers
│   │   ├── SortableStepList.tsx       # @dnd-kit sortable instruction steps
│   │   ├── IngredientsPeekPopover.tsx # Home card ingredient peek popover
│   │   ├── TagsPeekPopover.tsx        # Home card overflow tag popover
│   │   └── ...                # LayoutShell, CommentsSection, ShareModal, Lightbox, BrandIcon
│   └── routes/                # File-based TanStack Start pages & API routes
│       ├── _app/              # Authenticated app pages (home, recipes, remix, history, import, trash, settings)
│       ├── share/$token.tsx   # Strictly isolated public share page
│       └── api/               # /api/health, /api/ai/chat, /api/uploads, /api/share-media
└── tests/                     # Vitest unit & SQLite/sharp integration tests
```

---

## CI/CD & Automated Releases

- **Pull Requests:** Both `.github/workflows/ci.yml` and `.github/workflows/docker.yml` run `npm run build`, `npm run typecheck`, `npm test`, and a dry-run Docker build.
- **Pushes to `main`:** Once verification passes, `.github/workflows/docker.yml` computes the next CalVer tag (`YYYY-MM-DD.<n>`), pushes `ghcr.io/benaduggan/recipes:<tag>` (plus `:sha-<commit>` and `:latest`), and creates a matching Git tag and GitHub Release.
