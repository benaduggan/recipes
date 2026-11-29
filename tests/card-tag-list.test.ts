import { describe, expect, it } from 'vitest'
import { computeVisibleTagCount } from '@/components/TagsPeekPopover'

describe('computeVisibleTagCount', () => {
  it('returns 0 for an empty tag list', () => {
    expect(computeVisibleTagCount([], 240, 28)).toBe(0)
  })

  it('returns all tags when containerWidth is not yet measured (0)', () => {
    expect(computeVisibleTagCount([60, 70, 80], 0, 28)).toBe(3)
  })

  it('renders all tags without an overflow pill when they fit in 2 lines', () => {
    // Line 1: 70 + 4 + 70 + 4 + 70 = 218 <= 240
    // Line 2: 65 + 4 + 65 + 4 + 65 = 203 <= 240
    // 6 tags fit cleanly in 2 lines, even though old hardcoded limit was 4!
    expect(computeVisibleTagCount([70, 70, 70, 65, 65, 65], 240, 28, 4, 2)).toBe(6)
  })

  it('does not reserve badge width if all tags already fit on the last line', () => {
    // Line 1: 100 + 4 + 100 = 204 <= 220
    // Line 2: 100 + 4 + 100 = 204 <= 220 (no room left for +N badge, and no badge is needed!)
    expect(computeVisibleTagCount([100, 100, 100, 100], 220, 32, 4, 2)).toBe(4)
  })

  it('trims just enough tags to make room for the +N badge on overflow', () => {
    // Container: 200, gap: 4, badge: 30, maxLines: 2
    // Line 1: 80 + 4 + 80 = 164 (next 80 wraps)
    // Line 2: 80 + 4 + 80 = 164 (total 4 tags would fit, 5th tag 80 overflows to line 3)
    // With badge (30):
    //   k=4: line 2 has 80 + 4 + 80 + 4 + 30 = 198 <= 200 -> fits!
    expect(computeVisibleTagCount([80, 80, 80, 80, 80], 200, 30, 4, 2)).toBe(4)

    // If badge is wider (40):
    //   k=4: line 2 has 80 + 4 + 80 + 4 + 40 = 208 > 200 -> doesn't fit
    //   k=3: line 2 has 80 + 4 + 40 = 124 <= 200 -> fits!
    expect(computeVisibleTagCount([80, 80, 80, 80, 80], 200, 40, 4, 2)).toBe(3)
  })

  it('handles very long tags gracefully and keeps at least 1 visible tag', () => {
    // Even if the first tag exceeds container width, return 1 (never 0)
    expect(computeVisibleTagCount([300, 120, 120], 200, 30, 4, 1)).toBe(1)
    // A single oversized tag still shows itself with no overflow pill
    expect(computeVisibleTagCount([300], 200, 30, 4, 1)).toBe(1)
  })

  it('supports maxLines = 1', () => {
    // Line 1 capacity: 200, gap: 4, badge: 28
    // 60 + 4 + 60 + 4 + 60 = 188 <= 200 (all 3 fit)
    expect(computeVisibleTagCount([60, 60, 60], 200, 28, 4, 1)).toBe(3)
    // Adding a 4th tag (60) overflows; k=3 + badge = 188 + 4 + 28 = 220 > 200 -> k=2 (124 + 4 + 28 = 156 <= 200)
    expect(computeVisibleTagCount([60, 60, 60, 60], 200, 28, 4, 1)).toBe(2)
  })
})
