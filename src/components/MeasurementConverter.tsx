import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  Check,
  Copy,
  Flame,
  Scale,
  Sparkles,
  Thermometer,
  X,
} from 'lucide-react'
import { useAppContext } from './AppContext'
import {
  CONVERTER_INGREDIENTS,
  VOLUME_UNITS,
  WEIGHT_UNITS,
  convertTemperature,
  convertVolume,
  convertWeight,
  parseKitchenQuantity,
  type ConverterTab,
  type TempUnitKey,
  type VolumeUnitKey,
  type WeightUnitKey,
} from '@/lib/converter'
import { cn } from '@/lib/utils'

const VOLUME_PRESETS = ['⅛', '¼', '⅓', '½', '¾', '1']
const WEIGHT_PRESETS = ['1', '4', '8', '100', '250', '500']
const OVEN_PRESETS_F = [325, 350, 375, 400, 425, 450]
const OVEN_PRESETS_C = [160, 180, 190, 200, 220, 230]

export function MeasurementConverter() {
  const { converterOpen, setConverterOpen } = useAppContext()

  const [tab, setTab] = useState<ConverterTab>('volume')
  const [amountText, setAmountText] = useState('1')
  const [volumeUnit, setVolumeUnit] = useState<VolumeUnitKey>('cup')
  const [weightUnit, setWeightUnit] = useState<WeightUnitKey>('g')
  const [ingredientId, setIngredientId] = useState<string>('')
  const [tempText, setTempText] = useState('350')
  const [tempUnit, setTempUnit] = useState<TempUnitKey>('F')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [showCheatSheet, setShowCheatSheet] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)

  // Close on Escape
  useEffect(() => {
    if (!converterOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConverterOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [converterOpen, setConverterOpen])

  // Focus input when opened on desktop
  useEffect(() => {
    if (converterOpen && window.innerWidth >= 768) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      }, 60)
      return () => window.clearTimeout(timer)
    }
  }, [converterOpen, tab])

  const selectedIngredient = useMemo(
    () => CONVERTER_INGREDIENTS.find((i) => i.id === ingredientId) ?? null,
    [ingredientId],
  )

  const parsedAmount = useMemo(() => parseKitchenQuantity(amountText), [amountText])
  const parsedTemp = useMemo(() => parseKitchenQuantity(tempText), [tempText])

  const volumeResult = useMemo(() => {
    if (tab !== 'volume' || parsedAmount == null || parsedAmount <= 0) return null
    return convertVolume(parsedAmount, volumeUnit, selectedIngredient)
  }, [tab, parsedAmount, volumeUnit, selectedIngredient])

  const weightResult = useMemo(() => {
    if (tab !== 'weight' || parsedAmount == null || parsedAmount <= 0) return null
    return convertWeight(parsedAmount, weightUnit, selectedIngredient)
  }, [tab, parsedAmount, weightUnit, selectedIngredient])

  const tempResult = useMemo(() => {
    if (tab !== 'temp' || parsedTemp == null) return null
    return convertTemperature(parsedTemp, tempUnit)
  }, [tab, parsedTemp, tempUnit])

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr))
      }, 1500)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleTabChange = (next: ConverterTab) => {
    setTab(next)
    if (next === 'volume' && (amountText === '100' || amountText === '250' || amountText === '500')) {
      setAmountText('1')
    } else if (next === 'weight' && (amountText === '1' || VOLUME_PRESETS.includes(amountText))) {
      setAmountText(weightUnit === 'g' ? '100' : '4')
    }
  }

  if (!converterOpen) return null

  const sourceVolumeRow = volumeResult?.rows.find((r) => r.isSource)
  const showBestFitBanner =
    volumeResult &&
    volumeResult.bestKitchenFit &&
    sourceVolumeRow &&
    volumeResult.bestKitchenFit !== sourceVolumeRow.formatted

  const showConvectionHint =
    tempResult != null && tempResult.fahrenheit >= 200 && tempResult.fahrenheit <= 550

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-espresso/35 backdrop-blur-[1px] md:bg-transparent md:backdrop-blur-none"
        onClick={() => setConverterOpen(false)}
      />

      {/* Popover card on desktop / bottom sheet on mobile */}
      <aside
        role="dialog"
        aria-label="Quick Measurement Converter"
        className={cn(
          'fixed z-50 flex flex-col overflow-hidden border border-border-warm bg-paper shadow-2xl',
          'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-3xl border-b-0',
          'md:inset-x-auto md:bottom-5 md:right-5 md:max-h-[82dvh] md:w-[390px] md:rounded-3xl md:border-b',
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border-warm bg-cream/85 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-butter-soft text-rust ring-1 ring-butter/60">
              <Scale className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-base font-semibold leading-tight text-espresso">
                Quick Converter
              </div>
              <div className="truncate text-[11px] font-medium text-espresso-muted">
                Fractions, decimals, pantry weights &amp; oven temps
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConverterOpen(false)}
            className="shrink-0 rounded-lg p-1.5 text-espresso-muted transition hover:bg-cream-deep hover:text-espresso"
            aria-label="Close Quick Converter"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="border-b border-border-warm bg-cream/45 px-4 py-2.5">
          <div
            className="grid grid-cols-3 rounded-xl border border-border-warm bg-paper p-0.5"
            role="tablist"
            aria-label="Conversion category"
          >
            {(
              [
                { key: 'volume', label: 'Volume', Icon: ArrowLeftRight },
                { key: 'weight', label: 'Weight', Icon: Scale },
                { key: 'temp', label: 'Oven Temp', Icon: Thermometer },
              ] as const
            ).map(({ key, label, Icon }) => {
              const active = tab === key
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleTabChange(key)}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition',
                    active
                      ? 'bg-espresso text-paper shadow-xs'
                      : 'text-espresso-soft hover:text-espresso',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="thin-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {tab !== 'temp' ? (
            <>
              {/* Amount + Unit input row */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    ref={inputRef}
                    type="text"
                    inputMode="decimal"
                    value={amountText}
                    onChange={(e) => setAmountText(e.target.value)}
                    placeholder="e.g. 1/3 or 1.5"
                    aria-label="Amount to convert"
                    className="w-28 rounded-xl border border-border-warm bg-cream/40 px-3 py-2 text-base font-semibold text-espresso placeholder:text-xs placeholder:font-normal placeholder:text-espresso-muted/70 focus:border-rust focus:bg-paper focus:outline-none"
                  />

                  {tab === 'volume' ? (
                    <select
                      value={volumeUnit}
                      onChange={(e) => setVolumeUnit(e.target.value as VolumeUnitKey)}
                      aria-label="Source volume unit"
                      className="min-w-0 flex-1 rounded-xl border border-border-warm bg-paper px-3 py-2 text-sm font-semibold text-espresso focus:border-rust focus:outline-none"
                    >
                      {VOLUME_UNITS.map((u) => (
                        <option key={u.key} value={u.key}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={weightUnit}
                      onChange={(e) => setWeightUnit(e.target.value as WeightUnitKey)}
                      aria-label="Source weight unit"
                      className="min-w-0 flex-1 rounded-xl border border-border-warm bg-paper px-3 py-2 text-sm font-semibold text-espresso focus:border-rust focus:outline-none"
                    >
                      {WEIGHT_UNITS.map((u) => (
                        <option key={u.key} value={u.key}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Quick amount preset chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-espresso-muted">Quick:</span>
                  {(tab === 'volume' ? VOLUME_PRESETS : WEIGHT_PRESETS).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountText(preset)}
                      className={cn(
                        'rounded-lg border px-2 py-0.5 text-xs font-semibold transition',
                        amountText.trim() === preset
                          ? 'border-espresso bg-espresso text-paper'
                          : 'border-border-warm bg-cream/60 text-espresso-soft hover:border-rust/50 hover:text-espresso',
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Ingredient Density Selector */}
              <div className="rounded-xl border border-border-warm bg-cream/40 px-3 py-2.5">
                <label
                  htmlFor="converter-ingredient-select"
                  className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-semibold uppercase tracking-wider text-espresso-muted"
                >
                  <span>
                    {tab === 'volume'
                      ? 'Ingredient (for weight estimate)'
                      : 'Ingredient (for volume estimate)'}
                  </span>
                  {selectedIngredient && (
                    <span className="font-normal normal-case tracking-normal text-espresso-soft">
                      {selectedIngredient.gramsPerCup} g/cup
                    </span>
                  )}
                </label>
                <select
                  id="converter-ingredient-select"
                  value={ingredientId}
                  onChange={(e) => setIngredientId(e.target.value)}
                  className="w-full rounded-lg border border-border-warm bg-paper px-2.5 py-1.5 text-xs font-medium text-espresso focus:border-rust focus:outline-none"
                >
                  <option value="">
                    {tab === 'volume'
                      ? 'None (volume conversions only)'
                      : 'None (weight conversions only)'}
                  </option>
                  {CONVERTER_INGREDIENTS.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.label} ({ing.gramsPerCup} g/cup)
                    </option>
                  ))}
                </select>
              </div>

              {/* Invalid input prompt */}
              {parsedAmount == null || parsedAmount <= 0 ? (
                <div className="rounded-xl border border-border-warm bg-cream/40 px-3.5 py-4 text-center text-xs text-espresso-muted">
                  Enter a positive amount like <code className="font-semibold text-espresso">1/3</code>,{' '}
                  <code className="font-semibold text-espresso">1 1/2</code>, or{' '}
                  <code className="font-semibold text-espresso">0.25</code>.
                </div>
              ) : tab === 'volume' && volumeResult ? (
                <div className="space-y-3">
                  {/* Best Kitchen Fit callout */}
                  {showBestFitBanner && (
                    <button
                      type="button"
                      onClick={() => copyValue('best-fit', volumeResult.bestKitchenFit)}
                      className="flex w-full items-center justify-between rounded-xl border border-butter/70 bg-butter-soft/75 px-3 py-2 text-left transition hover:bg-butter-soft"
                      title="Click to copy"
                    >
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-rust" />
                        <span className="text-xs font-medium text-espresso-soft">
                          Best kitchen fit:{' '}
                          <strong className="font-semibold text-espresso">
                            {volumeResult.bestKitchenFit}
                          </strong>
                        </span>
                      </div>
                      {copiedKey === 'best-fit' ? (
                        <Check className="h-3.5 w-3.5 text-sage" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-espresso-muted" />
                      )}
                    </button>
                  )}

                  {/* Volume Equivalents Grid */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                      <span>Equivalents</span>
                      <span className="font-normal normal-case tracking-normal">Tap any to copy</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {volumeResult.rows.map((row) => {
                        const isCopied = copiedKey === row.key
                        return (
                          <button
                            key={row.key}
                            type="button"
                            onClick={() => copyValue(row.key, row.formatted)}
                            className={cn(
                              'group flex flex-col items-start rounded-xl border px-3 py-2 text-left transition',
                              row.isSource
                                ? 'border-espresso/20 bg-cream/75'
                                : 'border-border-warm bg-paper hover:border-rust/50 hover:bg-butter-soft/35',
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="text-[11px] font-medium text-espresso-muted">
                                {row.label.replace(/\s*\([^)]+\)/, '')}
                              </span>
                              {isCopied ? (
                                <Check className="h-3 w-3 text-sage" />
                              ) : (
                                <Copy className="h-3 w-3 text-espresso-muted/0 transition group-hover:text-espresso-muted" />
                              )}
                            </div>
                            <span className="mt-0.5 text-sm font-semibold text-espresso">
                              {row.formatted}
                            </span>
                            {row.exactDecimal && (
                              <span className="text-[10px] text-espresso-muted">
                                ({row.exactDecimal})
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Estimated Weight Section */}
                  {volumeResult.weightRows.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-rust">
                        Estimated Weight ({selectedIngredient?.label ?? 'Butter'})
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {volumeResult.weightRows.map((row) => {
                          const isCopied = copiedKey === `w-${row.key}`
                          return (
                            <button
                              key={row.key}
                              type="button"
                              onClick={() => copyValue(`w-${row.key}`, row.formatted)}
                              className="group flex flex-col items-start rounded-xl border border-rust/25 bg-rust-soft/45 px-3 py-2 text-left transition hover:border-rust/60"
                            >
                              <div className="flex w-full items-center justify-between gap-1">
                                <span className="text-[11px] font-medium text-espresso-soft">
                                  {row.label}
                                </span>
                                {isCopied ? (
                                  <Check className="h-3 w-3 text-sage" />
                                ) : (
                                  <Copy className="h-3 w-3 text-rust/0 transition group-hover:text-rust/70" />
                                )}
                              </div>
                              <span className="mt-0.5 text-sm font-semibold text-rust-dark">
                                {row.formatted}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : tab === 'weight' && weightResult ? (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                      <span>Weight Equivalents</span>
                      <span className="font-normal normal-case tracking-normal">Tap any to copy</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {weightResult.rows.map((row) => {
                        const isCopied = copiedKey === row.key
                        return (
                          <button
                            key={row.key}
                            type="button"
                            onClick={() => copyValue(row.key, row.formatted)}
                            className={cn(
                              'group flex flex-col items-start rounded-xl border px-3 py-2 text-left transition',
                              row.isSource
                                ? 'border-espresso/20 bg-cream/75'
                                : 'border-border-warm bg-paper hover:border-rust/50 hover:bg-butter-soft/35',
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="text-[11px] font-medium text-espresso-muted">
                                {row.label.replace(/\s*\([^)]+\)/, '')}
                              </span>
                              {isCopied ? (
                                <Check className="h-3 w-3 text-sage" />
                              ) : (
                                <Copy className="h-3 w-3 text-espresso-muted/0 transition group-hover:text-espresso-muted" />
                              )}
                            </div>
                            <span className="mt-0.5 text-sm font-semibold text-espresso">
                              {row.formatted}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {weightResult.volumeRows.length > 0 && selectedIngredient && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-rust">
                        Estimated Volume ({selectedIngredient.label})
                      </div>
                      {weightResult.bestVolumeFit && (
                        <button
                          type="button"
                          onClick={() =>
                            copyValue('best-vol', `~${weightResult.bestVolumeFit}`)
                          }
                          className="flex w-full items-center justify-between rounded-xl border border-butter/70 bg-butter-soft/75 px-3 py-2 text-left transition hover:bg-butter-soft"
                        >
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-rust" />
                            <span className="text-xs font-medium text-espresso-soft">
                              Best kitchen fit:{' '}
                              <strong className="font-semibold text-espresso">
                                ~{weightResult.bestVolumeFit}
                              </strong>
                            </span>
                          </div>
                          {copiedKey === 'best-vol' ? (
                            <Check className="h-3.5 w-3.5 text-sage" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-espresso-muted" />
                          )}
                        </button>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        {weightResult.volumeRows.map((row) => {
                          const isCopied = copiedKey === `v-${row.key}`
                          return (
                            <button
                              key={row.key}
                              type="button"
                              onClick={() => copyValue(`v-${row.key}`, row.formatted)}
                              className="group flex flex-col items-start rounded-xl border border-rust/25 bg-rust-soft/45 px-3 py-2 text-left transition hover:border-rust/60"
                            >
                              <div className="flex w-full items-center justify-between gap-1">
                                <span className="text-[11px] font-medium text-espresso-soft">
                                  {row.label}
                                </span>
                                {isCopied ? (
                                  <Check className="h-3 w-3 text-sage" />
                                ) : (
                                  <Copy className="h-3 w-3 text-rust/0 transition group-hover:text-rust/70" />
                                )}
                              </div>
                              <span className="mt-0.5 text-sm font-semibold text-rust-dark">
                                {row.formatted}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </>
          ) : (
            /* Temperature Tab */
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="decimal"
                  value={tempText}
                  onChange={(e) => setTempText(e.target.value)}
                  placeholder="350"
                  aria-label="Temperature to convert"
                  className="min-w-0 flex-1 rounded-xl border border-border-warm bg-cream/40 px-3.5 py-2.5 text-lg font-semibold text-espresso focus:border-rust focus:bg-paper focus:outline-none"
                />
                <div
                  className="inline-flex rounded-xl border border-border-warm bg-cream/50 p-0.5"
                  role="group"
                  aria-label="Source temperature unit"
                >
                  {(['F', 'C'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => {
                        if (unit === tempUnit) return
                        const current = parseKitchenQuantity(tempText)
                        if (current != null) {
                          const conv = convertTemperature(current, tempUnit)
                          setTempText(String(unit === 'F' ? conv.fahrenheit : conv.celsius))
                        }
                        setTempUnit(unit)
                      }}
                      className={cn(
                        'rounded-lg px-3 py-2 text-sm font-semibold transition',
                        tempUnit === unit
                          ? 'bg-espresso text-paper shadow-xs'
                          : 'text-espresso-soft hover:text-espresso',
                      )}
                    >
                      °{unit}
                    </button>
                  ))}
                </div>
              </div>

              {/* Oven presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-espresso-muted">Oven:</span>
                {(tempUnit === 'F' ? OVEN_PRESETS_F : OVEN_PRESETS_C).map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => setTempText(String(deg))}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-xs font-semibold transition',
                      tempText.trim() === String(deg)
                        ? 'border-espresso bg-espresso text-paper'
                        : 'border-border-warm bg-cream/60 text-espresso-soft hover:border-rust/50 hover:text-espresso',
                    )}
                  >
                    {deg}°{tempUnit}
                  </button>
                ))}
              </div>

              {tempResult && (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(
                        'temp-main',
                        tempUnit === 'F'
                          ? `${tempResult.celsius}°C`
                          : `${tempResult.fahrenheit}°F`,
                      )
                    }
                    className="flex w-full items-center justify-between rounded-2xl border border-border-warm bg-cream/60 px-4 py-3.5 text-left transition hover:border-rust/50 hover:bg-butter-soft/40"
                  >
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-espresso-muted">
                        {tempUnit === 'F' ? 'Celsius' : 'Fahrenheit'}
                      </div>
                      <div className="mt-0.5 font-display text-3xl font-semibold text-espresso">
                        {tempUnit === 'F'
                          ? `${tempResult.celsius}°C`
                          : `${tempResult.fahrenheit}°F`}
                      </div>
                    </div>
                    {copiedKey === 'temp-main' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-sage">
                        <Check className="h-4 w-4" /> Copied
                      </span>
                    ) : (
                      <Copy className="h-4 w-4 text-espresso-muted" />
                    )}
                  </button>

                  {showConvectionHint && (
                    <div className="flex items-start gap-2 rounded-xl border border-butter/60 bg-butter-soft/65 px-3 py-2.5 text-xs text-espresso-soft">
                      <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rust" />
                      <span>
                        <strong className="font-semibold text-espresso">Convection / Fan:</strong>{' '}
                        ~{tempResult.convectionF}°F ({tempResult.convectionC}°C)
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Collapsible Quick Cheat Sheet Footer */}
        <div className="border-t border-border-warm bg-cream/65 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => setShowCheatSheet((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-semibold text-espresso-soft hover:text-espresso"
          >
            <span>Kitchen Cheat Sheet</span>
            <span className="text-[11px] font-medium text-rust">
              {showCheatSheet ? 'Hide' : 'Show'}
            </span>
          </button>

          {showCheatSheet && (
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-border-warm/70 pt-2 text-[11px] text-espresso-soft">
              <div>
                <strong className="text-espresso">1 tbsp</strong> = 3 tsp
              </div>
              <div>
                <strong className="text-espresso">¼ cup</strong> = 4 tbsp
              </div>
              <div>
                <strong className="text-espresso">⅓ cup</strong> = 5 tbsp + 1 tsp
              </div>
              <div>
                <strong className="text-espresso">1 cup</strong> = 16 tbsp (237 mL)
              </div>
              <div>
                <strong className="text-espresso">1 stick butter</strong> = ½ cup (113 g)
              </div>
              <div>
                <strong className="text-espresso">1 lb</strong> = 16 oz (454 g)
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
