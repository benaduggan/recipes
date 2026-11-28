import { createRecipe, listRecipes } from '../recipes'
import { SAMPLE_RECIPES } from './seed'

async function main() {
  const existingTitles = new Set(listRecipes({}).map((r) => r.title))
  let createdCount = 0
  for (const recipe of SAMPLE_RECIPES) {
    if (existingTitles.has(recipe.title)) {
      console.log(`Skipping existing sample recipe: ${recipe.title}`)
      continue
    }
    const created = createRecipe(recipe)
    console.log(`Seeded sample recipe: ${created.title} (${created.id})`)
    createdCount += 1
  }
  console.log(`Done. Seeded ${createdCount} sample recipe(s).`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
