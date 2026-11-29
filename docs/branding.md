# Brand & Naming Guide

## Name & Voice

- **App Name:** **Recipes**
  - Used consistently in the navigation header, `<title>`, PWA manifest (`name` / `short_name`), and documentation.
  - Keep copy warm, concise, and practical—written for someone actively cooking in the kitchen rather than reading a marketing page.
- **Home Prompts (Type-Aware):**
  - All: `"What are we making today?"`
  - Food: `"What are we cooking up today?"`
  - Drinks: `"What are we pouring tonight?"`
- **Terminology:**
  - Prefer plain kitchen words (*Recipes*, *Ingredients*, *Instructions*, *Notes & Variations*, *Kitchen Notes*, *Remix*, *Convert*, *Ask Sue*, *Trash*).
  - Avoid ambiguous abbreviations like `ALT`—use the **Mountain icon** with an `"Altitude adjustment"` tooltip for high-altitude indicators.

---

## Visual Identity

### Palette
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--color-cream` | `#FAF5EB` | Page background & PWA `theme_color` |
| `--color-cream-deep` | `#F2E8D5` | Subtle chips, pill tracks, photo placeholders |
| `--color-paper` | `#FFFDF8` | Elevated editorial recipe card surfaces |
| `--color-border-warm` | `#E6DAC6` | Card hairlines and input borders |
| `--color-espresso` | `#2B1D14` | Primary ink, active toggles, primary headings |
| `--color-espresso-soft` | `#5C4738` | Body copy and secondary labels |
| `--color-espresso-muted` | `#8A7260` | Metadata, timestamps, helper copy |
| `--color-butter` | `#E8B84B` | Bookmark accent, hero badges, warm highlights |
| `--color-rust` | `#B8502C` | Primary action buttons, active links, hover accents |
| `--color-sage` | `#4B6B4F` | Checked ingredients, completed steps, backup/share badges |
| `--color-alpine` | `#3B5B78` | High-altitude mode pills, callouts, and mountain badges |
| `--color-plum` | `#6D466B` | Remix badges/banners and feature feedback pills |

### Typography
- **Display & Headings:** `Fraunces` (optical serif) for recipe titles, section headings, and step numbers.
- **UI & Body:** `Inter` (clean sans-serif) for ingredient amounts, checklists, controls, and notes.

### Iconography
- Minimal line icons via `lucide-react`.
- **App Icon:** Espresso rounded square with cream open recipe card and butter ribbon bookmark (`public/favicon.svg`, `public/icons/`, `src/components/BrandIcon.tsx`).
- **Domain Icons:** `UtensilsCrossed` (Food), `Martini` (Drinks), `GitFork` (Remixes), `Scale` (Quick Converter), `ChefHat` (Ask Sue), and `Mountain` (`"Altitude adjustment"` hover tooltip and `aria-label`).
