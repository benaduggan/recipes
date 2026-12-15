import { z } from 'zod'

export const ALLERGEN_KEYS = [
  'peanuts',
  'tree-nuts',
  'dairy',
  'eggs',
  'wheat',
  'gluten',
  'soy',
  'fish',
  'shellfish',
  'sesame',
  'chicken',
] as const

export type AllergenKey = (typeof ALLERGEN_KEYS)[number]

export const AllergenKeySchema = z.enum(ALLERGEN_KEYS)

export interface AllergenDefinition {
  key: AllergenKey
  label: string
  shortLabel: string
}

export const ALLERGEN_DEFINITIONS: ReadonlyArray<AllergenDefinition> = [
  { key: 'peanuts', label: 'Peanuts', shortLabel: 'Peanuts' },
  { key: 'tree-nuts', label: 'Tree Nuts', shortLabel: 'Tree Nuts' },
  { key: 'dairy', label: 'Dairy', shortLabel: 'Dairy' },
  { key: 'eggs', label: 'Eggs', shortLabel: 'Eggs' },
  { key: 'wheat', label: 'Wheat', shortLabel: 'Wheat' },
  { key: 'gluten', label: 'Gluten', shortLabel: 'Gluten' },
  { key: 'soy', label: 'Soy', shortLabel: 'Soy' },
  { key: 'fish', label: 'Fish', shortLabel: 'Fish' },
  { key: 'shellfish', label: 'Shellfish', shortLabel: 'Shellfish' },
  { key: 'sesame', label: 'Sesame', shortLabel: 'Sesame' },
  { key: 'chicken', label: 'Chicken / Poultry', shortLabel: 'Chicken' },
]

const ALLERGEN_BY_KEY = new Map<AllergenKey, AllergenDefinition>(
  ALLERGEN_DEFINITIONS.map((d) => [d.key, d]),
)

const ALLERGEN_ORDER = new Map<AllergenKey, number>(
  ALLERGEN_KEYS.map((key, idx) => [key, idx]),
)

const ALLERGEN_ALIASES: Record<string, AllergenKey> = {
  peanut: 'peanuts',
  peanuts: 'peanuts',
  'tree nut': 'tree-nuts',
  'tree nuts': 'tree-nuts',
  'tree-nut': 'tree-nuts',
  'tree-nuts': 'tree-nuts',
  treenut: 'tree-nuts',
  treenuts: 'tree-nuts',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  egg: 'eggs',
  eggs: 'eggs',
  wheat: 'wheat',
  gluten: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  fish: 'fish',
  shellfish: 'shellfish',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
  sesame: 'sesame',
  chicken: 'chicken',
  poultry: 'chicken',
  'chicken / poultry': 'chicken',
  'chicken/poultry': 'chicken',
}

export function getAllergenLabel(key: AllergenKey): string {
  return ALLERGEN_BY_KEY.get(key)?.label ?? key
}

export function getAllergenShortLabel(key: AllergenKey): string {
  return ALLERGEN_BY_KEY.get(key)?.shortLabel ?? key
}

export function normalizeAllergens(raw: unknown): AllergenKey[] {
  let items: unknown[] = []
  if (Array.isArray(raw)) {
    items = raw
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) items = parsed
      } catch {
        return []
      }
    } else {
      items = trimmed.split(',')
    }
  } else {
    return []
  }

  const seen = new Set<AllergenKey>()
  for (const item of items) {
    if (typeof item !== 'string') continue
    const clean = item.trim().toLowerCase().replace(/_/g, '-')
    if (!clean) continue
    const mapped = ALLERGEN_ALIASES[clean] ?? (ALLERGEN_BY_KEY.has(clean as AllergenKey) ? (clean as AllergenKey) : undefined)
    if (mapped) seen.add(mapped)
  }

  return Array.from(seen).sort(
    (a, b) => (ALLERGEN_ORDER.get(a) ?? 999) - (ALLERGEN_ORDER.get(b) ?? 999),
  )
}

interface IngredientDetectionRule {
  allergen: AllergenKey
  /** Phrase-level exclusions stripped before checking positive patterns */
  stripBeforeMatch?: RegExp[]
  patterns: RegExp[]
}

const WHEAT_PATTERNS: RegExp[] = [
  /\bwheat\b/,
  /\bwhole[- ]wheat\b/,
  /\ball[- ]purpose flour\b/,
  /\bap flour\b/,
  /\bbread flour\b/,
  /\bcake flour\b/,
  /\bpastry flour\b/,
  /\bself[- ]rising flour\b/,
  /\bunbleached flour\b/,
  /\bwhite flour\b/,
  /\bflour\b/,
  /\bsemolina\b/,
  /\bdurum\b/,
  /\bfarina\b/,
  /\bcouscous\b/,
  /\bbulgur\b/,
  /\bkamut\b/,
  /\beinkorn\b/,
  /\bgraham cracker/,
  /\bpanko\b/,
  /\bbreadcrumb/,
  /\bbread crumb/,
  /\bpasta\b/,
  /\bspaghetti\b/,
  /\bfettuccine\b/,
  /\bmacaroni\b/,
  /\bpenne\b/,
  /\brigatoni\b/,
  /\blinguine\b/,
  /\blasagna\b/,
  /\bnoodle/,
  /\bcrackers?\b/,
  /\bcrouton/,
  /\bpie crust\b/,
  /\bpuff pastry\b/,
  /\bphyllo\b/,
  /\bfilo\b/,
  /\bbrioche\b/,
  /\bcroissant/,
  /\bbaguette\b/,
  /\bsourdough\b/,
  /\bpita\b/,
  /\bnaan\b/,
  /\btortilla\b/,
  /\bflour tortilla/,
  /\bjiffy\b/,
  /\bcornbread mix\b/,
  /\bbiscuit mix\b/,
  /\bbaking mix\b/,
  /\bsoy sauce\b/,
  /\bteriyaki\b/,
  /\bhoisin\b/,
  /\borzo\b/,
]

const WHEAT_STRIP: RegExp[] = [
  /\balmond flour\b/g,
  /\bcoconut flour\b/g,
  /\brice flour\b/g,
  /\bglutinous rice flour\b/g,
  /\bsweet rice flour\b/g,
  /\boat flour\b/g,
  /\bcorn flour\b/g,
  /\bcornflour\b/g,
  /\bchickpea flour\b/g,
  /\bgarbanzo flour\b/g,
  /\bbesan\b/g,
  /\btapioca flour\b/g,
  /\bcassava flour\b/g,
  /\bpotato flour\b/g,
  /\bsorghum flour\b/g,
  /\bmillet flour\b/g,
  /\bteff flour\b/g,
  /\bquinoa flour\b/g,
  /\bbuckwheat(?: flour)?\b/g,
  /\bgluten[- ]free(?:\s+all[- ]purpose)?(?:\s+1[- ]to[- ]1)?(?:\s+baking)?\s+flour\b/g,
  /\bgluten[- ]free\b/g,
  /\bgf flour\b/g,
  /\brice noodles?\b/g,
  /\bglass noodles?\b/g,
  /\bvermicelli rice\b/g,
  /\bsoba\b/g,
  /\bcorn tortillas?\b/g,
  /\btamari\b/g,
]

const DETECTION_RULES: IngredientDetectionRule[] = [
  {
    allergen: 'peanuts',
    patterns: [/\bpeanuts?\b/, /\bpeanut butter\b/, /\bpeanut oil\b/, /\bpb2\b/, /\bgroundnuts?\b/],
  },
  {
    allergen: 'tree-nuts',
    stripBeforeMatch: [/\bnutmeg\b/g, /\bbutternut\b/g, /\bdough?nuts?\b/g, /\bcoconut\b/g],
    patterns: [
      /\balmonds?\b/,
      /\bwalnuts?\b/,
      /\bpecans?\b/,
      /\bcashews?\b/,
      /\bpistachios?\b/,
      /\bhazelnuts?\b/,
      /\bfilberts?\b/,
      /\bmacadamias?\b/,
      /\bbrazil nuts?\b/,
      /\bpine nuts?\b/,
      /\bpignoli\b/,
      /\bchestnuts?\b/,
      /\bmarzipan\b/,
      /\bpraline\b/,
      /\bnutella\b/,
      /\bfrangelico\b/,
      /\bamaretto\b/,
      /\borgeat\b/,
      /\bmixed nuts\b/,
      /\btree nuts?\b/,
    ],
  },
  {
    allergen: 'dairy',
    stripBeforeMatch: [
      /\bpeanut butter\b/g,
      /\balmond butter\b/g,
      /\bcashew butter\b/g,
      /\bsunflower(?: seed)? butter\b/g,
      /\bapple butter\b/g,
      /\bpumpkin butter\b/g,
      /\bcocoa butter\b/g,
      /\bshea butter\b/g,
      /\bbutter beans?\b/g,
      /\bbutternut\b/g,
      /\bcoconut milk\b/g,
      /\bcoconut cream\b/g,
      /\balmond milk\b/g,
      /\boat milk\b/g,
      /\bsoy milk\b/g,
      /\bsoymilk\b/g,
      /\brice milk\b/g,
      /\bcashew milk\b/g,
      /\bhemp milk\b/g,
      /\bvegan butter\b/g,
      /\bplant[- ]based butter\b/g,
      /\bplant butter\b/g,
      /\bdairy[- ]free\b/g,
      /\bvegan cheese\b/g,
      /\bcream of tartar\b/g,
      /\bcreamed corn\b/g,
      /\bcreamed honey\b/g,
      /\bice cream maker\b/g,
    ],
    patterns: [
      /\bmilk\b/,
      /\bwhole milk\b/,
      /\bskim milk\b/,
      /\bbuttermilk\b/,
      /\bevaporated milk\b/,
      /\bcondensed milk\b/,
      /\bbutter\b/,
      /\bghee\b/,
      /\bheavy cream\b/,
      /\bwhipping cream\b/,
      /\bdouble cream\b/,
      /\bsour cream\b/,
      /\bhalf[- ]and[- ]half\b/,
      /\bcream cheese\b/,
      /\bcream\b/,
      /\bcr[eè]me fra[iî]che\b/,
      /\bmascarpone\b/,
      /\bricotta\b/,
      /\bmozzarella\b/,
      /\bparmesan\b/,
      /\bparmigiano\b/,
      /\bpecorino\b/,
      /\bcheddar\b/,
      /\bgruy[eè]re\b/,
      /\bbrie\b/,
      /\bfeta\b/,
      /\bgorgonzola\b/,
      /\bgoat cheese\b/,
      /\bch[eè]vre\b/,
      /\bprovolone\b/,
      /\bswiss cheese\b/,
      /\bmonterey jack\b/,
      /\bqueso\b/,
      /\bpaneer\b/,
      /\bcheese\b/,
      /\byogurt\b/,
      /\byoghurt\b/,
      /\bkefir\b/,
      /\bice cream\b/,
      /\bwhey\b/,
      /\bcasein\b/,
      /\bcustard\b/,
    ],
  },
  {
    allergen: 'eggs',
    stripBeforeMatch: [
      /\beggplant\b/g,
      /\bflax eggs?\b/g,
      /\bchia eggs?\b/g,
      /\begg[- ]free\b/g,
      /\bvegan mayo(?:nnaise)?\b/g,
      /\begg replacer\b/g,
    ],
    patterns: [
      /\beggs?\b/,
      /\begg yolks?\b/,
      /\begg whites?\b/,
      /\bmayonnaise\b/,
      /\bmayo\b/,
      /\baioli\b/,
      /\bmeringue\b/,
      /\bhollandaise\b/,
      /\beggnog\b/,
    ],
  },
  {
    allergen: 'wheat',
    stripBeforeMatch: WHEAT_STRIP,
    patterns: WHEAT_PATTERNS,
  },
  {
    allergen: 'gluten',
    stripBeforeMatch: WHEAT_STRIP,
    patterns: [
      ...WHEAT_PATTERNS,
      /\bgluten\b/,
      /\bbarley\b/,
      /\bpearl barley\b/,
      /\brye\b/,
      /\bmalt(?:ed)?\b/,
      /\bmalt vinegar\b/,
      /\bbeer\b/,
      /\bale\b/,
      /\bstout\b/,
      /\blager\b/,
      /\bfarro\b/,
      /\bspelt\b/,
      /\btriticale\b/,
      /\bseitan\b/,
      /\bbrewer'?s yeast\b/,
    ],
  },
  {
    allergen: 'soy',
    stripBeforeMatch: [/\bsoy[- ]free\b/g],
    patterns: [
      /\bsoy sauce\b/,
      /\bsoy\b/,
      /\bsoya\b/,
      /\bsoybeans?\b/,
      /\btamari\b/,
      /\btofu\b/,
      /\btempeh\b/,
      /\bedamame\b/,
      /\bmiso\b/,
      /\bhoisin\b/,
      /\bteriyaki\b/,
      /\bshoyu\b/,
      /\bsoy lecithin\b/,
      /\bsoy milk\b/,
      /\bsoymilk\b/,
    ],
  },
  {
    allergen: 'fish',
    stripBeforeMatch: [/\bgoldfish crackers\b/g, /\bvegan worcestershire\b/g, /\bfish[- ]free\b/g],
    patterns: [
      /\bsalmon\b/,
      /\btuna\b/,
      /\bcod\b/,
      /\bhalibut\b/,
      /\btrout\b/,
      /\btilapia\b/,
      /\bmahi\b/,
      /\bsnapper\b/,
      /\bsea bass\b/,
      /\bbranzino\b/,
      /\bsardines?\b/,
      /\bmackerel\b/,
      /\bhaddock\b/,
      /\bpollock\b/,
      /\bcatfish\b/,
      /\bflounder\b/,
      /\bsole\b/,
      /\banchov(?:y|ies)\b/,
      /\bfish sauce\b/,
      /\bworcestershire\b/,
      /\bdashi\b/,
      /\bbonito\b/,
      /\bkatsuobushi\b/,
      /\bfish fillets?\b/,
      /\bwhite fish\b/,
    ],
  },
  {
    allergen: 'shellfish',
    stripBeforeMatch: [/\bshellfish[- ]free\b/g, /\bvegan oyster sauce\b/g],
    patterns: [
      /\bshrimp\b/,
      /\bprawns?\b/,
      /\bcrab\b/,
      /\blobster\b/,
      /\bscallops?\b/,
      /\bclams?\b/,
      /\bmussels?\b/,
      /\boysters?\b/,
      /\boyster sauce\b/,
      /\bcrawfish\b/,
      /\bcrayfish\b/,
      /\blangoustine\b/,
      /\bcalamari\b/,
      /\bsquid\b/,
      /\boctopus\b/,
    ],
  },
  {
    allergen: 'sesame',
    patterns: [
      /\bsesame\b/,
      /\bsesame oil\b/,
      /\bsesame seeds?\b/,
      /\btahini\b/,
      /\bhalva\b/,
      /\bhalvah\b/,
      /\bgomasio\b/,
      /\bza'?atar\b/,
    ],
  },
  {
    allergen: 'chicken',
    stripBeforeMatch: [/\bchicken of the woods\b/g, /\bvegetarian chicken\b/g, /\bvegan chicken\b/g],
    patterns: [
      /\bchicken\b/,
      /\bchicken broth\b/,
      /\bchicken stock\b/,
      /\bchicken bouillon\b/,
      /\brotisserie chicken\b/,
      /\bpoultry\b/,
      /\bturkey\b/,
      /\bduck\b/,
      /\bcornish hen\b/,
      /\bschmaltz\b/,
    ],
  },
]

export interface DetectedAllergenMatch {
  allergen: AllergenKey
  matchedIngredients: string[]
}

export function suggestAllergensFromIngredients(
  ingredients: Array<{ name: string; note?: string | null }>,
): DetectedAllergenMatch[] {
  const hits = new Map<AllergenKey, Set<string>>()

  for (const ing of ingredients) {
    const rawName = ing.name?.trim()
    if (!rawName) continue
    const combined = [rawName, ing.note?.trim() ?? ''].filter(Boolean).join(' ').toLowerCase()

    for (const rule of DETECTION_RULES) {
      let cleaned = combined
      if (rule.stripBeforeMatch) {
        for (const strip of rule.stripBeforeMatch) {
          cleaned = cleaned.replace(strip, ' ')
        }
      }
      const matched = rule.patterns.some((pat) => pat.test(cleaned))
      if (matched) {
        const set = hits.get(rule.allergen) ?? new Set<string>()
        set.add(rawName)
        hits.set(rule.allergen, set)
      }
    }
  }

  const results: DetectedAllergenMatch[] = []
  for (const key of ALLERGEN_KEYS) {
    const matchedSet = hits.get(key)
    if (matchedSet && matchedSet.size > 0) {
      results.push({
        allergen: key,
        matchedIngredients: Array.from(matchedSet),
      })
    }
  }
  return results
}

export interface AllergenSwapGuide {
  allergen: AllergenKey
  label: string
  hiddenSources: string[]
  swaps: Array<{
    role: string
    options: string
    notes: string
  }>
}

export const ALLERGEN_SWAP_GUIDES: Record<AllergenKey, AllergenSwapGuide> = {
  peanuts: {
    allergen: 'peanuts',
    label: 'Peanuts',
    hiddenSources: [
      'Satay/pad thai sauces, chili crisp, mole, mixed nuts, unrefined peanut oil, vegan cheese/meat bases',
    ],
    swaps: [
      {
        role: 'Peanut butter (sauces, cookies, dressings)',
        options: '1:1 sunflower seed butter (SunButter), tahini (if sesame is safe), or toasted pumpkin seed butter',
        notes: 'SunButter can react with baking soda to turn green on cooling — harmless, or add 1 tsp lemon juice to prevent it.',
      },
      {
        role: 'Chopped peanut crunch / garnish',
        options: '1:1 toasted pepitas (pumpkin seeds), sunflower seeds, or crispy roasted chickpeas',
        notes: 'Toast lightly in a dry skillet with a pinch of salt for roasted aroma.',
      },
      {
        role: 'Peanut cooking oil',
        options: '1:1 avocado oil, canola oil, or refined grapeseed oil',
        notes: 'All offer high smoke points and neutral flavor for stir-frying or deep-frying.',
      },
    ],
  },
  'tree-nuts': {
    allergen: 'tree-nuts',
    label: 'Tree Nuts',
    hiddenSources: [
      'Pesto (pine nuts/walnuts), marzipan/almond paste, amaretto/orgeat, nut milks, mole, granola, praline',
    ],
    swaps: [
      {
        role: 'Chopped walnuts/pecans/almonds in baking & salads',
        options: '1:1 toasted pepitas, sunflower seeds, roasted chickpeas, or rolled oats (for crumble toppings)',
        notes: 'Keep total mix-in volume the same so batter structure stays balanced.',
      },
      {
        role: 'Almond flour',
        options: 'Sunflower seed flour (1:1 by weight) or oat flour / AP flour (check gluten needs)',
        notes: 'Coconut flour is NOT 1:1 with almond flour — it absorbs 3-4x more liquid.',
      },
      {
        role: 'Pine nuts in pesto',
        options: '1:1 toasted pepitas or sunflower seeds',
        notes: 'Blend with basil, garlic, olive oil, and parmesan (or nutritional yeast if dairy-free).',
      },
      {
        role: 'Almond milk / cashew cream',
        options: '1:1 oat milk, soy milk, or coconut cream (for richness)',
        notes: 'Choose unsweetened plain varieties for savory dishes.',
      },
    ],
  },
  dairy: {
    allergen: 'dairy',
    label: 'Dairy',
    hiddenSources: [
      'Butter-basted pans, milk chocolate, whey/casein protein, ghee, ranch/caesar dressings, brioche/naan, boxed baking mixes (check lard/milk powder)',
    ],
    swaps: [
      {
        role: 'Butter in baking (creaming, cakes, cookies)',
        options: '1:1 plant-based stick butter (Miyoko’s, Country Crock Plant Butter, Earth Balance sticks) or refined coconut oil (solid)',
        notes: 'Use stick-style vegan butter (not tub spread) so water/fat ratio matches ~80% butterfat.',
      },
      {
        role: 'Butter in sautéing / finishing',
        options: '3/4 quantity olive oil or avocado oil + a pinch of salt',
        notes: 'Olive oil has no water (butter is ~16–18% water), so slightly less oil coats the pan cleanly.',
      },
      {
        role: 'Milk / buttermilk in batters & sauces',
        options: '1:1 unsweetened soy milk or oat milk; for buttermilk add 1 tbsp lemon juice or vinegar per 1 cup and rest 5 min',
        notes: 'Soy milk has the closest protein content to dairy milk for browning and tenderness.',
      },
      {
        role: 'Heavy cream / sour cream',
        options: '1:1 full-fat canned coconut cream (chilled solid part for whipping) or blended silken tofu / vegan sour cream',
        notes: 'In savory soups/curries, cashew cream (if tree nuts are safe) or oat cream avoids coconut flavor.',
      },
      {
        role: 'Cheese (savory umami / melting)',
        options: 'Nutritional yeast + pinch of miso/salt for parmesan vibe; dairy-free shreds for melting',
        notes: 'Dairy-free cheeses melt best covered with steam or tossed into hot pasta.',
      },
    ],
  },
  eggs: {
    allergen: 'eggs',
    label: 'Eggs',
    hiddenSources: [
      'Fresh egg pasta, brioche/challah, mayonnaise/aioli, caesar dressing, tempura/breading, meringue, some cocktail foams (egg white)',
    ],
    swaps: [
      {
        role: 'Binder in cookies, brownies, quick breads, muffins (1–2 eggs)',
        options: 'Per egg: 1 tbsp ground flaxseed + 3 tbsp warm water (rest 5 min) OR 1/4 cup unsweetened applesauce / mashed banana',
        notes: 'Flax eggs give chew and structure; applesauce adds moisture without nuttiness. Add +1/4 tsp baking powder per swapped egg if lift matters.',
      },
      {
        role: 'Leavener / light sponge / meringue / cocktail foam',
        options: 'Per egg: 3 tbsp aquafaba (chickpea brine) whipped for foam/meringue, or 2 tbsp aquafaba as binder; in cocktails, 0.5–0.75 fl oz aquafaba or fee foam',
        notes: 'Aquafaba whips to stiff peaks with a pinch of cream of tartar.',
      },
      {
        role: 'Binder in savory patties, meatballs, casseroles',
        options: 'Per egg: 2 tbsp cornstarch/potato starch + 2 tbsp water, or 1/4 cup blended silken tofu',
        notes: 'Great for corn casserole, veggie burgers, and crab-style cakes.',
      },
      {
        role: 'Egg wash for glossy crust',
        options: 'Maple/milk/soy milk brush or aquafaba + pinch of sugar',
        notes: 'Soy milk + a touch of maple or oil browns pastries nicely.',
      },
    ],
  },
  wheat: {
    allergen: 'wheat',
    label: 'Wheat',
    hiddenSources: [
      'Regular soy sauce, teriyaki, hoisin, roux-thickened gravies/soups, panko, couscous, seitan, malt, some spice blends & boxed mixes',
    ],
    swaps: [
      {
        role: 'All-purpose flour in baking (cakes, cookies, quick breads)',
        options: '1:1 gluten-free baking blend containing xanthan gum (e.g. King Arthur Measure for Measure, Bob’s Red Mill 1-to-1)',
        notes: 'Rest GF batters 15–20 min before baking so starches hydrate and avoid grittiness.',
      },
      {
        role: 'Thickener for sauces, gravies, stews',
        options: '1/2 the amount of cornstarch, arrowroot, or tapioca starch mixed into a cold-water slurry',
        notes: '1 tbsp cornstarch thickens like ~2 tbsp AP flour.',
      },
      {
        role: 'Pasta / noodles / tortillas / breading',
        options: 'Brown rice or corn/quinoa pasta, 100% rice noodles, corn tortillas, GF panko or crushed cornflakes',
        notes: 'For soy sauce in Asian dishes, use certified wheat-free tamari (soy) or coconut aminos (soy-free).',
      },
    ],
  },
  gluten: {
    allergen: 'gluten',
    label: 'Gluten',
    hiddenSources: [
      'Wheat, barley, rye, regular soy sauce, malt vinegar/extract, beer/stout in batters/braises, bouillon cubes, non-certified oats (cross-contact)',
    ],
    swaps: [
      {
        role: 'All-purpose flour in baking',
        options: '1:1 certified gluten-free flour blend with xanthan gum (oat/rice/potato/tapioca blend)',
        notes: 'For yeast breads, dedicated GF bread recipes work much better than simple 1:1 swaps.',
      },
      {
        role: 'Soy sauce / beer / malt',
        options: 'Certified gluten-free tamari or coconut aminos for soy sauce; GF cider, wine, or broth instead of beer; apple cider vinegar instead of malt vinegar',
        notes: 'Always verify "Certified Gluten-Free" for celiac sensitivity, including oats.',
      },
      {
        role: 'Thickeners & breading',
        options: 'Cornstarch/potato starch slurry (1/2 flour amount); crushed tortilla chips, almond meal, or GF panko',
        notes: 'Keep cooking surfaces, toasters, and fryer oil separate to avoid cross-contact.',
      },
    ],
  },
  soy: {
    allergen: 'soy',
    label: 'Soy',
    hiddenSources: [
      'Soy sauce, tamari, miso, tofu, tempeh, hoisin, teriyaki, vegetable oil (often soybean oil), vegan butter/mayo, chocolate (soy lecithin)',
    ],
    swaps: [
      {
        role: 'Soy sauce / tamari',
        options: '1:1 coconut aminos (slightly sweeter, lower sodium — add a pinch of salt) or Maggi-free mushroom/anchovy umami blend',
        notes: 'Reduce added sugar slightly if using coconut aminos.',
      },
      {
        role: 'Miso paste',
        options: 'Chickpea miso (soy-free) or 1 tsp tahini + pinch nutritional yeast + salt',
        notes: 'Chickpea miso gives nearly identical fermented depth without soy.',
      },
      {
        role: 'Tofu / edamame',
        options: 'Chickpea/fava tofu (Burmese tofu), halloumi/paneer (if dairy OK), or lima/fava beans',
        notes: 'Press and sear chickpea tofu just like firm soy tofu.',
      },
    ],
  },
  fish: {
    allergen: 'fish',
    label: 'Fish',
    hiddenSources: [
      'Worcestershire sauce (anchovies), Caesar dressing, fish sauce, dashi/bonito flakes, Thai curry pastes (shrimp/fish), kimchi (often has fish/shrimp sauce)',
    ],
    swaps: [
      {
        role: 'Fish sauce / anchovies / Worcestershire',
        options: 'Vegan Worcestershire, soy sauce/tamari + splash of rice vinegar + pinch of mushroom powder or kelp/nori',
        notes: 'Minced capers + caper brine replicate anchovy salinity in Caesar or puttanesca.',
      },
      {
        role: 'Dashi / bonito stock',
        options: 'Kombu (kelp) + dried shiitake mushroom dashi',
        notes: 'Steep kombu and shiitakes in hot water 20 min for clean savory umami.',
      },
      {
        role: 'Fish fillets',
        options: 'Hearts of palm, banana blossom, extra-firm tofu wrapped in nori, or roasted cauliflower steaks',
        notes: 'Season with lemon, dill, Old Bay, or capers to preserve bright coastal flavors.',
      },
    ],
  },
  shellfish: {
    allergen: 'shellfish',
    label: 'Shellfish',
    hiddenSources: [
      'Oyster sauce, shrimp paste (curry pastes, pad thai), seafood stock, bouillabaisse/paella bases, glucosamine',
    ],
    swaps: [
      {
        role: 'Oyster sauce',
        options: '1:1 vegetarian mushroom stir-fry sauce (labeled oyster-free) or hoisin + splash of soy sauce',
        notes: 'Vegetarian mushroom sauce has the exact glossy viscosity and umami.',
      },
      {
        role: 'Shrimp / scallops in stir-fries, pasta, or tacos',
        options: 'Scored king oyster mushroom medallions (scallop texture), hearts of palm, or firm tofu/chickpeas',
        notes: 'Sear king oyster mushroom rounds hard in butter/oil until golden on both sides.',
      },
    ],
  },
  sesame: {
    allergen: 'sesame',
    label: 'Sesame',
    hiddenSources: [
      'Tahini, hummus, baba ganoush, za’atar, everything bagel seasoning, furikake, halvah, burger buns, chili crisp',
    ],
    swaps: [
      {
        role: 'Toasted sesame oil (finishing aroma)',
        options: 'Lightly toasted pumpkin seed oil, perilla oil, or olive oil + pinch of toasted cumin/nuts (if safe)',
        notes: 'Pumpkin seed oil brings a similar nutty roasted finish.',
      },
      {
        role: 'Tahini in hummus or dressings',
        options: '1:1 sunflower seed butter, cashew butter (if nuts safe), or Greek yogurt/olive oil',
        notes: 'Unsweetened sunflower seed butter gives the closest creamy, earthy body.',
      },
      {
        role: 'Sesame seed garnish',
        options: 'Toasted poppy seeds, hemp hearts, chia seeds, or crushed pepitas',
        notes: 'Keep crunchy visual contrast without sesame.',
      },
    ],
  },
  chicken: {
    allergen: 'chicken',
    label: 'Chicken / Poultry',
    hiddenSources: [
      'Chicken broth/stock/bouillon (even in soups, risottos, gravies, stuffings), schmaltz, poultry seasoning gravy mixes, turkey bacon/sausage',
    ],
    swaps: [
      {
        role: 'Chicken broth / stock / bouillon',
        options: '1:1 rich vegetable broth, mushroom broth, or vegetable bouillon ("No-Chicken" vegan bouillon paste)',
        notes: 'Better Than Bouillon Roasted Vegetable or No-Chicken Base gives savory body for soups & casseroles.',
      },
      {
        role: 'Shredded or diced chicken in soups, curries, tacos, pot pie',
        options: 'White beans/chickpeas, firm tofu (torn & roasted), young green jackfruit (shredded), or king oyster / maitake mushrooms',
        notes: 'For hearty meaty chew, tear extra-firm tofu or shred king oyster mushrooms and roast at 425°F with olive oil and spices before simmering.',
      },
      {
        role: 'Ground chicken / turkey',
        options: 'Lentils + finely chopped walnuts/mushrooms, crumbled tempeh, or plant-based ground',
        notes: 'Season generously with garlic, onion, smoked paprika, sage, or thyme.',
      },
    ],
  },
}

export function lookupAllergenSwaps(input: {
  allergens?: AllergenKey[]
  ingredients?: Array<{ name: string; note?: string | null }>
  context?: 'baking' | 'savory' | 'drink' | 'general'
}) {
  const detected = input.ingredients ? suggestAllergensFromIngredients(input.ingredients) : []
  const targetAllergens =
    input.allergens && input.allergens.length > 0
      ? normalizeAllergens(input.allergens)
      : detected.map((d) => d.allergen)

  return {
    context: input.context ?? 'general',
    detectedFromIngredients: detected,
    guides: targetAllergens.map((key) => ALLERGEN_SWAP_GUIDES[key]),
    safetyReminder:
      'Always check packaged ingredient labels (e.g. broths, sauces, baking mixes, chocolate, spice blends) and watch for shared-equipment cross-contamination for severe allergies or celiac disease.',
  }
}
