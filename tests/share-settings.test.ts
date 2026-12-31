import { describe, expect, it } from 'vitest'
import { parseSearchWith } from '@tanstack/react-router'
import {
  buildPrivateRecipePathFromShare,
  buildSharePath,
  CookingSearchSchema,
  resolveCookingDefaults,
} from '@/lib/share-settings'

describe('shared recipe cooking defaults', () => {
  const parseSearch = parseSearchWith(JSON.parse)

  it('round trips cooking defaults using the router search parser without checklist progress', () => {
    const defaults = { multiplier: 1.5, measureMode: 'grams', highAltitude: false } as const
    const state = { ...defaults, checkedIngredients: ['ingredient'], checkedSteps: ['step'] }
    const url = new URL(buildSharePath('test-token', state), 'https://recipes.example.com')
    const parsed = CookingSearchSchema.parse(parseSearch(url.search))
    expect(parsed).toEqual(defaults)
    expect([...url.searchParams.keys()]).toEqual(['multiplier', 'measureMode', 'highAltitude'])
    expect(resolveCookingDefaults('food', parsed, true)).toEqual(defaults)
    expect(new URL(buildSharePath('test-token', state, true), url).searchParams.get('preview')).toBe('true')
  })

  it('handles legacy links, invalid settings, and drink-specific units', () => {
    expect(resolveCookingDefaults('food', CookingSearchSchema.parse({}))).toEqual({
      multiplier: 1, measureMode: 'volume', highAltitude: false,
    })
    expect(resolveCookingDefaults('food', CookingSearchSchema.parse({
      multiplier: 99, measureMode: 'unknown', highAltitude: 'invalid',
    }), true)).toEqual({ multiplier: 1, measureMode: 'volume', highAltitude: true })
    expect(resolveCookingDefaults('drink', { multiplier: 2, measureMode: 'ounces', highAltitude: true }))
      .toEqual({ multiplier: 2, measureMode: 'volume', highAltitude: false })
    expect(resolveCookingDefaults('drink', { measureMode: 'ml' }).measureMode).toBe('ml')
    expect(new URL(buildSharePath('test-token', {
      multiplier: 5 / 6, measureMode: 'volume', highAltitude: false,
    }), 'https://recipes.example.com').searchParams.get('multiplier')).toBe('0.8333')
  })

  it('builds private recipe redirect paths for root recipes and remixes', () => {
    expect(buildPrivateRecipePathFromShare(
      { id: 'root-1', parentRecipeId: null },
      { multiplier: 2, measureMode: 'grams', highAltitude: true },
    )).toBe('/recipes/root-1?shared=true&multiplier=2&measureMode=grams&highAltitude=true')
    expect(buildPrivateRecipePathFromShare(
      { id: 'remix-2', parentRecipeId: 'root-1' },
      {},
    )).toBe('/recipes/root-1?remix=remix-2&shared=true')
  })
})
