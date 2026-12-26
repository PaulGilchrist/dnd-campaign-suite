// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// useMultiTargetHandler direct-harness lane — S193/#1218 spellLevel
// sibling-tail census belt pins. The host-level confirm/skip contract (roster
// row bytes, metaCtx.multiTarget threading, clears) is owned by
// ../useSpellMetamagicFlow.spellConfirm.test.js; the corrupt-pending belt
// (refuseCorruptPendingSpellLevel) is owned here — the host arms pendings
// through the validate-first gate (handleMultiTargetGate, pinned in
// spellConfirm), so a corrupt pending can only reach these handlers via a
// shape no production arm site can build.
//
// Healthy control: the retired `pending.spellLevel || 0` tail was terminal for
// every numeric pending — the row bytes below are byte-identical to the pre-fix
// lane for a legitimate pending (Word of Radiance lv0 — the 0 flows through
// `== null` and `|| 0` alike).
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
// the healthy arm shape spellConfirm.test.js pins end-to-end through the host.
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
  return { result, cfClearPending, onExecute, wasCleared: () => cleared }
}

describe('useMultiTargetHandler — healthy row (retired-tail control)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('confirm logs the roster at the pending level, threads metaCtx.multiTarget, executes, clears', () => {
    const { result, onExecute, wasCleared } = renderMT(makePending())

    result.current.handleConfirm({ secondTarget: TARGET_B })

    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      targetName: TARGET_A,
      targets: [TARGET_A, TARGET_B],
      spellName: 'Word of Radiance',
      spellLevel: 0,
      castingTime: 'Action',
    }))
    expect(onExecute).toHaveBeenCalledTimes(1)
    expect(onExecute).toHaveBeenCalledWith(expect.objectContaining({ name: 'Word of Radiance' }), { multiTarget: TARGET_B })
    expect(wasCleared()).toBe(true)
  })
})

describe('corrupt pending (no spellLevel) — S193/#1218 sibling-tail belt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('confirm refuses LOUDLY — no row, no execute, pending stays armed', () => {
    const { result, onExecute, wasCleared } = renderMT(makePending({ spellLevel: null }))
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      result.current.handleConfirm({ secondTarget: TARGET_B })

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('handleConfirm'))
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('pending.spellLevel is missing'))
      expect(addEntry).not.toHaveBeenCalled()
      expect(onExecute).not.toHaveBeenCalled()
      expect(wasCleared()).toBe(false)
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('skip refuses LOUDLY — no row, no execute, pending stays armed', () => {
    const { result, onExecute, wasCleared } = renderMT(makePending({ spellLevel: null }))
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      result.current.handleSkip()

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('handleSkip'))
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('pending.spellLevel is missing'))
      expect(addEntry).not.toHaveBeenCalled()
      expect(onExecute).not.toHaveBeenCalled()
      expect(wasCleared()).toBe(false)
    } finally {
      consoleSpy.mockRestore()
    }
  })
})