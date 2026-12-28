// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 01:18:33
// useMultiTargetHandler direct-harness lane — S193/#1218 spellLevel sibling-tail
// census belt (Charter Class A / B5-13): the retired `pending.spellLevel || 0`
// tail launders a pending with NO spellLevel into a fabricated level-0 cast row.
// The belt (refuseCorruptPendingSpellLevel, `== null` so a legal level 0 —
// Word of Radiance's cantrip pending — flows through) guards BOTH seams.
//
// SCOPE: the corrupt-pending belt is owned HERE because the host arms pendings
// through the validate-first gate (handleMultiTargetGate, useSpellMetamagicGates.js
// — pinned in ../useSpellMetamagicFlow.spellConfirm.test.js), so a corrupt pending
// can only reach these handlers via a shape no production arm site can build —
// injectable only through this direct harness. The HEALTHY multi-target contract
// (roster row bytes at the pending's level, metaCtx.multiTarget threading and its
// absence without secondTarget, skip's own log face, clears, no-pending guards)
// is owned by ../useSpellMetamagicFlow.spellConfirm.test.js, which exercises THIS
// hook's handleConfirm/handleSkip 1:1 (index.js destructures the handler without
// wrapping) — do NOT re-add healthy-row duplicates here. The belt's over-fire
// control is anchored there: the host's Word of Radiance lv0 row proves `== null`
// lets a legitimate cantrip pending through.
import { renderHook } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useMultiTargetHandler } from './useMultiTargetHandler.js'
import { addEntry } from '../../../services/ui/logService.js'

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

const CAMPAIGN = 'test-campaign'
const CASTER = 'TestSorcerer'
const TARGET_A = 'Goblin A'
const TARGET_B = 'Goblin B'

// Word of Radiance shape (2024 cantrip-era row with a multi-target spread) —
// the healthy arm shape the host lane pins end-to-end.
function makePending(overrides = {}) {
  return {
    spell: { name: 'Word of Radiance', level: 0, casting_time: 'Action', range: 'Self' },
    spellName: 'Word of Radiance',
    spellLevel: 0,
    castingTime: 'Action',
    range: 'Self',
    creatureTargets: [TARGET_A, TARGET_B],
    ...overrides,
  }
}

function renderMT(pending) {
  let cleared = false
  const cfClearPending = vi.fn(() => { cleared = true })
  const getPending = (type) => (type === 'multiTarget' && !cleared ? pending : null)
  const onExecute = vi.fn()
  const { result } = renderHook(() =>
    useMultiTargetHandler({ name: CASTER }, CAMPAIGN, cfClearPending, getPending, onExecute)
  )
  return { result, onExecute, wasCleared: () => cleared }
}

describe('useMultiTargetHandler — corrupt pending (missing spellLevel) — S193/#1218 sibling-tail belt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Both missing forms of the field: the belt's `== null` check must catch
  // `undefined` (the common "absent" shape) as well as `null` — an `=== null`
  // refactor would silently re-open the laundering tail this belt exists to
  // close. Per-row failure locality is kept by the table (vitest reports each
  // row separately).
  it.each([
    ['handleConfirm', 'spellLevel null', { spellLevel: null }, (r) => r.handleConfirm({ secondTarget: TARGET_B })],
    ['handleConfirm', 'spellLevel undefined', { spellLevel: undefined }, (r) => r.handleConfirm({ secondTarget: TARGET_B })],
    ['handleSkip', 'spellLevel null', { spellLevel: null }, (r) => r.handleSkip()],
    ['handleSkip', 'spellLevel undefined', { spellLevel: undefined }, (r) => r.handleSkip()],
  ])('%s refuses a corrupt pending (%s) LOUDLY — no row, no execute, pending stays armed', (seam, shapeLabel, overrides, invoke) => {
    const { result, onExecute, wasCleared } = renderMT(makePending(overrides))
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      invoke(result.current)

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(seam))
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('pending.spellLevel is missing'))
      expect(addEntry).not.toHaveBeenCalled()
      expect(onExecute).not.toHaveBeenCalled()
      expect(wasCleared()).toBe(false)
    } finally {
      consoleSpy.mockRestore()
    }
  })
})