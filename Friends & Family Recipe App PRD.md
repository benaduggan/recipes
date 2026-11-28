# Product Requirements Document (PRD): Friends & Family Recipe App

**Version:** 1.1  
**Target Scale:** \~10 trusted users (friends & family)  
**Deployment Model:** Single Docker container behind Caddy reverse proxy (auth handled externally)

---

## 1\. Vision & Design Philosophy

Build a warm, fast, clutter-free recipe book and cooking companion for a small group of \~10 trusted people. Inspired by the tactile, editorial feel of the Corn Casserole recipe card (warm cream/butter/espresso palette, serif display typography, clean interactive checklists), the app prioritizes **actually cooking from your phone or tablet in the kitchen** over social-media bloat.

Because the app sits behind a Caddy auth plugin for a trusted group, there is **no internal login system, no roles, and no permissions friction**. Anyone can browse freely, and anyone can add, edit, comment on, and improve any recipe—just like a shared family binder, upgraded with smart scaling, weight/volume switching, high-altitude adjustments, photo logs, and an AI sous-chef.

---

## 2\. Technical Architecture

Keep the architecture intentionally simple: one repo, one runtime, one Docker container, one mounted data volume.

* **Framework:** **TanStack Start** (Full-stack TypeScript built on Vite \+ TanStack Router \+ TanStack Query \+ Tailwind CSS).  
  * Type-safe file-based routing and loaders.  
  * Server Functions (`createServerFn`) for CRUD, search, and revision restoration.  
  * Standard server API routes for streaming AI responses, photo uploads, and serving `/uploads` / `/share` media.  
  * Compiles to a lightweight Node.js production server inside Docker.  
* **Database:** **SQLite** (via `better-sqlite3` \+ **Drizzle ORM**), running in WAL (Write-Ahead Logging) mode for fast concurrent reads/writes.  
* **Search:** SQLite **FTS5** (Full-Text Search) virtual table indexed on recipe title, description, ingredients, steps, and tags.  
* **File Storage:** Local filesystem on a mounted Docker volume (`/data/uploads`), with server-side image processing via **`sharp`** (auto-orient from EXIF, resize to max 1600px WebP \+ 400px thumbnail) so large phone photos stay fast and lightweight.  
* **AI Layer:** **Vercel AI SDK** (`ai`) configured with **OpenRouter** (`@openrouter/ai-sdk-provider`) targeting **`gpt-6-luna`** for both streaming chat and structured JSON extraction (vision \+ text).  
* **Authentication & Lazy Self-Identification:**  
  * **Access Control:** Handled entirely by Caddy (e.g., `caddy-security` / Basic Auth / Authelia) for all routes *except* the explicitly locked-down public share route (see Section 3.8).  
  * **Lazy Identification:** No prompt on first visit. Browsing, searching, cooking, and using AI chat require zero sign-in friction. The first time a user **creates a recipe, saves an edit, or posts a comment**, the form prompts for a display name (e.g., *"Alex"*) and saves it in `localStorage`. All future actions automatically pre-fill that name (with a small link to change it if needed).  
* **PWA (Progressive Web App):** Includes `manifest.json`, custom app icons, Apple touch icons, and theme color (`#FAF5EB`) so everyone can "Add to Home Screen" on iOS/Android for a native-app feel.  
* **Deployment:** Single `Dockerfile` \+ `docker-compose.yml` mounting a single persistent host volume (`/data`) containing:  
  * `/data/recipes.db` (SQLite database)  
  * `/data/uploads/` (processed images)  
  * `/data/backups/` (automated daily SQLite snapshots)

---

## 3\. Core Features & Functional Requirements

### 3.1 Recipe Viewing & Interactive Cooking UX

* **Visual Identity:** Warm editorial recipe card layout (Fraunces \+ Inter typography, cream/butter/espresso theme, mobile-first).  
* **Metadata Strip:** Displays Oven Temp (if applicable), Prep/Bake Time, Pan/Cookware Size, and Base Yield (**"Serves X"**).  
* **Arbitrary Batch Scaling:**  
  * Quick-select presets (`0.5×`, `1×`, `1.5×`, `2×`, `3×`) plus a custom multiplier input **or** a **"Target Servings"** stepper (e.g., recipe serves 6 \-\> user enters 10 \-\> scales by `1.67×`).  
  * **Smart Formatting:** Converts awkward decimals into kitchen-friendly fractions (e.g., `0.333` \-\> `⅓`, `0.5` \-\> `½`, `1.25` \-\> `1¼`) and handles pluralization (`1 egg` vs `2 eggs`).  
  * **Pan & Timing Hints:** Optional per-recipe notes for scaled batches (e.g., *"2× batch fits a 9×13" pan, bake \~55–65 min"*).  
* **Weight vs. Volume Toggle:**  
  * Clean toggle pill on the recipe card: **`Volume`** vs **`Weight (g)`** (with optional oz display).  
  * **How Density Works:** Because 1 cup of flour ($\approx 120\text{ g}$) weighs differently than 1 cup of sugar ($\approx 200\text{ g}$) or butter ($\approx 227\text{ g}$), weight conversion uses a 3-tier strategy:  
    1. **Explicit `weight_grams`** stored on the ingredient row (highest accuracy, editable by users and auto-populated during AI ingestion).  
    2. **Built-in Pantry Density Table** covering \~80 common staples (flours, sugars, butter, sour cream, milk, oils, oats, cornmeal, etc.) as an automatic fallback when `weight_grams` is empty.  
    3. **Graceful Passthrough:** Count-based or non-convertible items (e.g., `1 egg`, `1 (15 oz) can creamed corn`, `pinch of salt`) stay cleanly as-is rather than showing awkward numbers. Estimated weights show a subtle `~` indicator (e.g., `~57 g`).  
* **Interactive Checklists:**  
  * Tap ingredients to cross them off (with a `checked / total` counter and a "Reset checks" button).  
  * Tap instruction steps to mark them done.  
  * Checklist state persists in `sessionStorage` so accidental refreshes don't wipe progress mid-cook.  
* **Copy Recipe:** One-tap copy of the *currently scaled* (and high-altitude / weight-toggled, if active) recipe as clean plain text for texting or grocery lists.

### 3.2 High-Altitude Adjustments

Designed for cooking and baking at elevation (configurable default elevation in app settings, e.g., **5,300 ft** for the Denver/Front Range area):

* **Per-Recipe High-Altitude Toggle:** Prominent pill toggle on the recipe card (`Standard` vs. `High Altitude (5,300 ft)`).  
* **Structured Adjustments:** Each recipe stores optional high-altitude overrides:  
  * **Adjusted Temp & Bake Time** (e.g., \+15–25°F, shorter bake time).  
  * **Ingredient Deltas** (e.g., *"Decrease baking powder by ⅛ tsp per tsp"*, *"Add 2 tbsp liquid"*), displayed inline next to affected ingredients when High Altitude mode is active.  
  * **Altitude Notes:** Freeform tips (e.g., *"Check 5–8 minutes early; don't overbeat eggs"*).  
* **AI-Assisted Generation:** One-click **"Suggest High-Altitude Adjustments"** button in the recipe editor uses `gpt-6-luna` to populate recommended adjustments based on the recipe's ingredients and baking method.

### 3.3 Recipe Creation, Editing & Revision History

* **Open Wiki Model:** Any user can create a new recipe or click **Edit** on any existing recipe.  
* **Structured Ingredient Editor:** Ingredients are stored as structured rows (`quantity`, `unit`, `weight_grams`, `name`, `prep_note`, `badge`, `section_header`, `altitude_note`) so batch scaling and weight conversion work reliably.  
  * Supports quick-add parsing (typing `4 tbsp butter, melted` auto-splits fields) and drag-to-reorder.  
  * Optional **"Estimate Weights"** AI button in the editor to fill in `weight_grams` for all volume-based ingredients.  
* **Structured Steps Editor:** Ordered list of steps, with optional section headers (e.g., *"For the Sauce"*, *"Assembly"*).  
* **Photos:**  
  * Upload a **Hero Photo** and optional **Gallery Photos** directly from camera roll or desktop.  
  * Ability to promote a great comment photo to the recipe's hero photo.  
* **Tags:** Autocomplete multi-select tags (e.g., `vegetarian`, `weeknight`, `baking`, `holiday`, `side-dish`). Users can create new tags on the fly.  
* **Revision History & Soft Delete (Core Safety Net):**  
  * Before every recipe update, the server writes the full prior recipe state (metadata, ingredients, steps, tags) as a JSON snapshot into `recipe_revisions` with `edited_by` and timestamp.  
  * A **"History"** link on each recipe shows past versions with a clean diff/summary and a one-click **"Restore this version"** button (which itself creates a new snapshot so nothing is ever lost).  
  * Deleting a recipe sets `deleted_at` (soft delete) and moves it to a "Trash / Recently Deleted" view where it can be restored.

### 3.4 Discovery: Home, Search & Tags

* **Home Feed:** Clean grid of recipe cards showing hero photo (or a warm typographic fallback card if no photo yet), title, serves count, total time, and tags.  
* **Instant Search:** Full-text search bar (SQLite FTS5) matching titles, ingredients (e.g., `"jiffy"`, `"sour cream"`), tags, and notes.  
* **Tag Filtering:** Clickable tag chips with multi-tag filtering and sort options (`Recently Added`, `Recently Cooked / Commented`, `Alphabetical`).

### 3.5 Comments & "I Made This" Photo Log

* **Chronological Feed** at the bottom of each recipe card.  
* **Fields:** Self-identified author name (prompted lazily on first post, remembered in `localStorage`), timestamp, comment body (e.g., tweaks tried, how it turned out), and **optional photo uploads** (1–4 photos per comment).  
* **Edit/Delete:** Anyone can edit or remove comments.  
* **Lightbox:** Clicking any photo in the recipe or comments opens a full-screen lightbox viewer.

### 3.6 AI Kitchen Assistant (Page-Aware & Persistent)

* **Always-Available Drawer:** Floating "Ask Chef" button on authenticated app pages (side drawer on desktop, bottom sheet on mobile).  
* **Automatic Live Page Context:** Every request injects the **current page state** into the system prompt:  
  * **On a Recipe Page:** Full recipe title, base servings, **currently selected batch multiplier**, **Weight vs. Volume mode**, **High Altitude toggle state**, all scaled ingredients, instructions, altitude notes, and recent comments.  
  * **On the Home/Search Page:** Compact index of recipe titles, tags, and key ingredients in the library (for queries like *"What can I make with sour cream and corn?"*).  
* **Page-Segmented Persistent History:**  
  * Chat threads are saved in `localStorage` **segmented by scope key**: `chat:recipe:<recipeId>` for each recipe, and `chat:home` for the home/search page.  
  * Refreshing the page or switching tabs preserves your conversation for that recipe without bleeding context from other recipes.  
  * Each thread caps at the most recent \~40 messages to keep storage and token usage tidy, with a prominent **"New Chat / Clear"** button in the drawer header.  
  * **Context-Change Markers:** If you change the batch size (`1×` \-\> `2×`) or toggle High Altitude mode mid-conversation, a subtle inline pill appears in the thread (e.g., *"Context updated: 2× Batch · High Altitude"*) and the live system prompt updates automatically so follow-up answers stay accurate.  
* **Model & Streaming:** Vercel AI SDK `streamText` via OpenRouter using **`gpt-6-luna`**, with quick-prompt chips (e.g., *"Substitutions"*, *"High-altitude check"*, *"Pan size swap"*).

### 3.7 AI Recipe Ingestion

A dedicated **"Import with AI"** flow accessible from the "+ New Recipe" menu:

* **Three Input Modes:**  
  1. **Paste Text:** Raw text copied from a blog, text message, or email.  
  2. **Paste URL:** Server fetches the page, extracts JSON-LD `Recipe` schema or strips boilerplate via `@mozilla/readability`, and passes clean content to the AI.  
  3. **Upload Photo(s):** Photo of a cookbook page, handwritten index card, or screenshot (uses `gpt-6-luna` vision).  
* **Structured Extraction:** Uses Vercel AI SDK `generateObject` with a strict **Zod schema** to extract:  
  * Title, description, serves count, temp, pan size, prep/cook times.  
  * Parsed structured ingredients (`quantity`, `unit`, `weight_grams`, `name`, `note`).  
  * Clean, concise steps.  
  * Suggested tags (preferring existing tags from the database).  
  * Optional high-altitude adjustments if baking is detected.  
* **Human-in-the-Loop Review:** Opens directly in the standard **Recipe Editor** as an unsaved draft so the user can verify quantities, tweak wording, and save.

### 3.8 Locked-Down Public Share Links (`/share/:token`)

Allows texting a single clean recipe card to someone *outside* the 10-person group without opening up the rest of the app:

* **Opt-In & Revocable:** Recipes are private by default (`share_token` is `NULL`). Clicking **"Share Public Link"** generates a cryptographically random token (e.g., 24-char URL-safe random string) and provides a one-click copy URL (`/share/<token>`). Users can revoke or regenerate the token at any time.  
* **Strictly Read-Only & Isolated UI:**  
  * Uses a dedicated minimal layout (`__share`) with **zero navigation**, no links back to Home, no search bar, no edit button, no comments, and **no AI chatbot**.  
  * Includes only the interactive cooking tools: batch scaler, weight/volume toggle, high-altitude toggle, interactive checklists, and Copy Recipe button.  
* **Defense-in-Depth Locking (Caddy \+ App):**  
  * **Caddy Config:** Only bypasses auth for `GET` requests matching `/share/*`, `/api/share-media/*`, and `/assets/*` (JS/CSS bundles). Every other route (`/`, `/recipes/*`, `/api/ai/*`, `/api/*`) remains strictly behind the Caddy auth plugin.  
  * **Scoped Media Route (`/api/share-media/:token/:photoId`):** Public share pages only serve the recipe's hero/gallery photos *if* the `photoId` belongs to the recipe matching that valid `share_token` (comment photos and other recipes' photos return `404`).  
  * **No Index:** Share pages include `<meta name="robots" content="noindex, nofollow" />`.

### 3.9 Automated SQLite Backups

* Built-in scheduled backup job inside the Node server (runs daily at 3:00 AM, plus an optional manual **"Backup Now"** button in a tiny `/settings` page).  
* Uses SQLite's online backup API (`VACUUM INTO '/data/backups/recipes-YYYY-MM-DD.db'`) so backups are atomic and safe while the app is running.  
* Automatic retention: keeps the last **14 daily backups** and prunes older files.

---

## 4\. Database Schema (SQLite \+ Drizzle ORM)

```sql
-- Core Recipes
CREATE TABLE recipes (
  id TEXT PRIMARY KEY,              -- nanoid / url-friendly slug
  share_token TEXT UNIQUE,          -- nullable; set only when public share is enabled
  title TEXT NOT NULL,
  description TEXT,
  servings REAL NOT NULL DEFAULT 4, -- base "Serves X"
  servings_unit TEXT DEFAULT 'servings',
  prep_time_min INTEGER,
  cook_time_min INTEGER,
  oven_temp_f INTEGER,
  pan_size TEXT,
  altitude_enabled INTEGER DEFAULT 0,
  altitude_temp_f INTEGER,
  altitude_cook_time_note TEXT,
  altitude_notes TEXT,
  hero_photo_id TEXT,
  source_url TEXT,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME               -- soft delete for safety
);

-- Structured Ingredients (for accurate arbitrary scaling & weight/volume toggle)
CREATE TABLE ingredients (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL,
  section_header TEXT,              -- optional grouping
  quantity REAL,                    -- nullable for "to taste"
  quantity_max REAL,                -- optional range (e.g., 1-2 cups)
  unit TEXT,                        -- e.g., "cup", "tbsp", "can", "box"
  weight_grams REAL,                -- optional base 1x weight in grams for Weight toggle
  weight_is_estimated INTEGER DEFAULT 0,
  name TEXT NOT NULL,
  note TEXT,                        -- e.g., "drained", "melted"
  badge TEXT,                       -- e.g., "Vegetarian variant for lard-free"
  altitude_note TEXT                -- inline override shown in High Altitude mode
);

-- Instructions
CREATE TABLE steps (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL,
  section_header TEXT,
  body TEXT NOT NULL
);

-- Tags
CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE recipe_tags (
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (recipe_id, tag_id)
);

-- Photos (shared table for recipe galleries & comment attachments)
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,          -- relative path in /data/uploads
  thumb_path TEXT NOT NULL,
  caption TEXT,
  uploaded_by TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Comments
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Revision History Snapshots (safety net for open editing)
CREATE TABLE recipe_revisions (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  snapshot_json TEXT NOT NULL,      -- full JSON of recipe before edit
  edited_by TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 5\. Suggested Build Phases

* **Phase 1 — Foundation, Core Recipe Book & Docker**  
  * TanStack Start \+ Tailwind CSS \+ Drizzle ORM \+ SQLite (WAL mode \+ FTS5) \+ `Dockerfile`.  
  * Recipe viewer with interactive checklists, "Serves X", arbitrary batch scaling, **Weight vs. Volume** toggle (with built-in density lookup), and Copy Recipe button.  
  * Recipe CRUD editor with lazy self-identification, tag management, FTS5 search, and local photo uploads (`sharp` WebP processing).  
  * Revision history snapshots, soft-delete trash/restore, and automated daily SQLite backups.  
* **Phase 2 — High Altitude, Comments & Public Share**  
  * High-altitude fields, toggle UI, and inline ingredient adjustments.  
  * Comment section with photo attachments and lightbox.  
  * Locked-down `/share/:token` read-only route \+ scoped `/api/share-media/:token/:photoId` \+ example `Caddyfile` snippet.  
  * PWA manifest and mobile home-screen icons.  
* **Phase 3 — AI Ingestion & Page-Aware Sous-Chef**  
  * AI Recipe Ingestion (paste text, URL fetch, photo upload \-\> `gpt-6-luna` via OpenRouter \+ Vercel AI SDK \-\> structured draft editor with auto-estimated gram weights & high-altitude suggestions).  
  * Page-aware streaming AI chat drawer (`gpt-6-luna`) with `localStorage` page-segmented history, context-change markers, and Clear/New Chat controls.