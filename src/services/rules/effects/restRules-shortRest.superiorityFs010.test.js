// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// FS-010: Superiority Dice SHORT-rest restore lane (restRules-shortRest.js
// addFighterResourceUpdates). Mechanism: 'superiorityDice' is registered in
// SHORT_REST_RESOURCES, so the generic loop pre-sets it to null; then
// addFighterResourceUpdates OVERWRITES that null with the holder's ACTUAL max
// as a numeric byte — UNGATED: it runs before the skipAutoRecovery gate, so
// both the default lane and the ShortRestModal lane (skipAutoRecovery:true)
// perform the write. The regression pinned: restoring null for a holder
// re-arms a phantom pool below the real max (historically the consumers'
// `?? 4` fallback; the 2024 disk table Battle Master lv18 = 6, a pure
// Superior Technique fighter gets exactly 1, holders of nothing keep the null
// re-arm). Both ruleset shapes are pinned: rules:'2024' exercises the disk-
// field path, rules:'5e' the tier fallback — the lane itself never branches
// on rules. Ownership boundary: the MAX-COUNT computation is pinned by
// trackedResources.test.js (computeSuperiorityDiceMax) and the
// LONG_REST_RESOURCES null re-arm by restRules-longRest.test.js's
// every-registered-key census; die stride/actionType by maneuvers tests. This
// file pins only the short-rest BATCH BYTE.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { applyShortRest } from './restRules.js'

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeBatch: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}))

vi.mock('./expirations.js', () => ({
  clearAllExpirationEffects: vi.fn(),
}))

vi.mock('../../combat/conditions/exhaustionRules.js', () => ({
  getLevelAfterLongRest: vi.fn((level) => level),
}))

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}))

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
}))

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  clearAllConcentrations: vi.fn(),
}))

vi.mock('../../../services/automation/handlers/class-warlock/celestialResilienceHandler.js', () => ({
  grantCelestialResilience: vi.fn(() => null),
  // automation/index.js imports handle + confirm/skip statically — mock full surface
  handle: vi.fn(() => null),
  confirmCelestialResilience: vi.fn(() => null),
  skipCelestialResilience: vi.fn(() => null),
}))

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibility: vi.fn(),
  endGreaterInvisibility: vi.fn(),
}))

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}))

import { getRuntimeValue, setRuntimeBatch, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js'

const CAMPAIGN = 'test-campaign'
const FIGHTER = 'Fs010Fighter'
const MAX_HP = 50

// Disk canon: 2024 classes.json Fighter table (Battle Master is a major).
const fighterTable = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8')
).find(c => c.name === 'Fighter')
const lv18 = fighterTable.class_levels.find(cl => cl.level === 18)

function makeFighter(cls, rules) {
  return {
    name: FIGHTER,
    hitPoints: MAX_HP,
    level: 18,
    proficiency: 6,
    rules,
    class: cls,
    abilities: [{ name: 'Strength', bonus: 3 }],
  }
}

function battleMaster2024() {
  return {
    name: 'Fighter',
    hit_point_die: 'd10',
    major: { name: 'Battle Master' },
    class_levels: [{ level: 18, second_wind: lv18.second_wind, superiority_dice: lv18.superiority_dice }],
  }
}

// The rest is ONE atomic setRuntimeBatch for this character in this campaign;
// the superiority byte rides alongside the HP write.
function singleBatch() {
  expect(setRuntimeBatch).toHaveBeenCalledTimes(1)
  const [name, updates, campaign] = vi.mocked(setRuntimeBatch).mock.calls[0]
  expect(name).toBe(FIGHTER)
  expect(campaign).toBe(CAMPAIGN)
  return updates
}

describe('FS-010 applyShortRest — superiority dice restore lane', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // vitest-4 re-seed: clearAllMocks RETAINS implementations — re-pin the
    // undefined/empty store defaults after clearing.
    vi.mocked(getRuntimeValue).mockReturnValue(undefined)
    vi.mocked(getAllStoreKeys).mockReturnValue([])
  })

  it.each([
    {
      desc: 'Battle Master lv18 — 2024 disk-field max, ungated default lane',
      options: undefined,
      rules: '2024',
      cls: battleMaster2024(),
      want: lv18.superiority_dice,
    },
    {
      desc: 'Battle Master lv18 — modal lane (skipAutoRecovery:true) still restores (ungated)',
      options: { skipAutoRecovery: true },
      rules: '2024',
      cls: battleMaster2024(),
      want: lv18.superiority_dice,
    },
    {
      desc: '5e Battle Master lv18 — class_levels carry no dice field, tier max 6 is written',
      options: { skipAutoRecovery: true },
      rules: '5e',
      cls: { name: 'Fighter', major: { name: 'Battle Master' }, class_levels: [{ level: 18 }] },
      want: 6,
    },
    {
      desc: 'pure Superior Technique fighter (Champion) — exactly 1',
      options: { skipAutoRecovery: true },
      rules: '5e',
      cls: { name: 'Fighter', subclass: { name: 'Champion' }, fightingStyles: ['Superior Technique'], class_levels: [{ level: 18, second_wind: 1 }] },
      want: 1,
    },
    {
      desc: 'branch bait: Champion without the style — nothing to restore, registry null re-arm survives',
      options: { skipAutoRecovery: true },
      rules: '5e',
      cls: { name: 'Fighter', subclass: { name: 'Champion' }, fightingStyles: ['Defense'], class_levels: [{ level: 18, second_wind: 1 }] },
      want: null,
    },
  ])('$desc', async ({ options, rules, cls, want }) => {
    await applyShortRest(makeFighter(cls, rules), CAMPAIGN, options)

    const updates = singleBatch()
    expect(updates.currentHitPoints).toBe(MAX_HP)
    expect(updates.superiorityDice).toBe(want)
  })
})