// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * CharConditions — character-switch stale-state guard (WRITE side only).
 * (bug-sheet-open-rebake-evicts-prior-session-conditions)
 *
 * Live-proved race (2026-11-10, run HD + fix run): CharSheet survives a
 * sidebar character switch, so this component's persistence effect re-ran on
 * the playerStats.name flip carrying the PREVIOUS character's stale
 * activeConditions state. setRuntimeValue POSTs the FULL store bucket as a
 * REPLACE, so a switch echo of [] (or of the old character's list) silently
 * evicted the newly selected character's server-granted conditions — a
 * GET-proved ['cursed','poisoned'] curse erased ~2–8 s after simply opening
 * the sheet, zero log rows.
 *
 * The persistence lane is therefore adoption-only: on a switch it must echo
 * exactly what the store holds for the TARGET character (never component
 * state), and stay silent when the store reports no key for that character.
 *
 * Sibling suites (not re-tested here):
 * - CharConditions.slow.test.jsx            — SP-109 un-hydrated MOUNT guard,
 *   post-mount hydration echo, Slow teardown
 * - CharConditions.logging.test.jsx         — save logging + handler-lane
 *   persistence, incl. the exact 4-arg write shape on a successful save
 * - CharConditions.rendering.test.jsx       — badges, VIEW-side slot swap on
 *   name change
 */
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharConditions from './CharConditions.jsx';

const CHAR_A = 'AasimarTest';
const CHAR_B = 'Wild_Sage_Druid';
const CAMPAIGN = 'test-campaign';
const GRANTED = ['cursed', 'poisoned'];

// Runtime-store fake keyed strictly by `${name}::${key}` (mirrors the SP-109
// suite). Writes flow through to the same table so assertions observe real
// end state; setRuntimeValue records every attempted bucket REPLACE.
let runtimeValues = {};

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => runtimeValues[`${name}::${key}`] ?? null),
  setRuntimeValue: vi.fn((name, key, value) => {
    runtimeValues[`${name}::${key}`] = value;
  }),
  addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilityLabel: vi.fn((abbr) => abbr),
  getAbilitySaveBonus: vi.fn(() => 2),
}));

vi.mock('../../../services/combat/conditions/effectDescriptions.js', () => ({
  CONDITION_DESCRIPTIONS: {},
}));

vi.mock('../../../services/combat/conditions/exhaustionRules.js', () => ({
  EXHAUSTION_LEVELS: 6,
  isDeadFromExhaustion: vi.fn((level) => level >= 6),
  getExhaustionSaveDC: vi.fn((level) => 10 + level),
}));

vi.mock('../../../hooks/combat/usePopup.js', () => ({
  default: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn() })),
}));

vi.mock('../../common/popup.jsx', () => ({
  default: vi.fn(({ children }) => <div data-testid="popup">{children}</div>),
}));

vi.mock('../DiceRollResult.jsx', () => ({
  default: vi.fn(() => <div data-testid="dice-roll-result" />),
}));

vi.mock('../../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatLoggingService.js', () => ({
  logConditionSave: vi.fn(() => Promise.resolve()),
  logConcentrationSave: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/conditions/conditionEffects.js', () => ({
  hasSaveAdvantage: vi.fn(() => false),
}));

// importOriginal merge (fixpass B6-4): CharConditions now also imports
// HOLD_REPEAT_SAVE_MARKER from holdMonsterHandler.js, whose graph reaches the
// automation registry (automation/index.js evaluates the aura_of_purity
// handler's `handle` export at load) — the mock must keep the REAL module's
// other exports alive while stubbing the two aura queries the component's
// advantage logic reads.
vi.mock('../../../services/automation/handlers/buffs/auraOfPurityHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isAuraOfPurityActive: vi.fn(() => false),
    getAuraOfPuritySaveAdvantageConditions: vi.fn(() => []),
  };
});

vi.mock('../../../services/combat/conditions/slowEffects.js', () => ({
  removeSlowEffectsForTarget: vi.fn(() => true),
}));

import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

describe('CharConditions — character-switch stale-state guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeValues = {};
  });

  const sheet = (name) => (
    <CharConditions
      playerStats={{ name, abilities: [{ name: 'Wisdom', bonus: 1, save: 2 }] }}
      campaignName={CAMPAIGN}
      activeMapName={null}
      characters={[]}
      exhaustionLevel={0}
      onConditionsChange={vi.fn()}
      conditionEffects={{}}
    />
  );

  const seed = (name, conditions, meta = {}) => {
    runtimeValues[`${name}::activeConditions`] = conditions;
    runtimeValues[`${name}::activeConditionMeta`] = meta;
  };

  const conditionWritesFor = (name) =>
    setRuntimeValue.mock.calls.filter(([who, key]) => who === name && key === 'activeConditions');

  it.each([
    ['a non-empty stale list', ['charmed']],
    ['a stale empty list — the exact live-bug face', []],
  ])('switching from %s never writes foreign data over the new character\'s hydrated bucket', (_label, staleList) => {
    seed(CHAR_A, staleList);
    const { rerender } = render(sheet(CHAR_A));

    // While A is open, B's runtime state lands server-side (monster save
    // lane granted the curse) and the SSE echo hydrates B's store mirror.
    seed(CHAR_B, [...GRANTED]);

    // Sidebar switch — the SAME component instance flips identity (CharSheet
    // survives the switch). The old character's list (or a stale []) must
    // never be written against B, and B's bucket must never shrink or be
    // replaced with foreign data.
    rerender(sheet(CHAR_B));

    for (const call of conditionWritesFor(CHAR_B)) {
      expect(call[2]).toEqual(GRANTED);
    }
    // End state: the granted conditions survive the sheet-open untouched,
    // and the previous character's bucket is not mutated by the switch.
    expect(runtimeValues[`${CHAR_B}::activeConditions`]).toEqual(GRANTED);
    expect(runtimeValues[`${CHAR_A}::activeConditions`]).toEqual(staleList);
  });

  it('switching to an un-hydrated target writes nothing — no bucket invented, no stale leak', () => {
    seed(CHAR_A, ['charmed']);
    const { rerender } = render(sheet(CHAR_A));

    // B has NO activeConditions key yet (SSE replay / GET seed still in
    // flight) — the switch must not invent a bucket server-side, and the
    // previous character's list must not leak into B's slot.
    rerender(sheet(CHAR_B));
    expect(conditionWritesFor(CHAR_B)).toHaveLength(0);
    expect(`${CHAR_B}::activeConditions` in runtimeValues).toBe(false);
  });
});
