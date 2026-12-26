// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — test-audit pass (minimum-coverage trim)
// ── Sleet Storm CAST-TIME condition-immunity gate (#34(iii), ledger cluster 34
//    sub-item iii) ─
// handle()'s per-target gate runs the SAME player immunity the turn-start
// area-save lane runs (shouldSkipSleetAreaSave → playerIsImmuneToCondition
// 'prone'), so CAST time and TURN START agree on the same immunity — the #995
// lane-divergence fix (the cast loop used to impose Prone on a creature the
// recurring lane would skip). It sits BESIDE the pre-existing cs-row
// isProneImmune face (monster damage/condition immunities — that face is pinned
// in sleetStormHandler.test.js), complementary not redundant. Roster-resolved
// stats (`characters.find(...) → computedStats || character`, the
// stinkingCloudHandler.resolveCastTargetStats / expireStaleEffects.
// resolveTargetStats idiom) are threaded as handle()'s 5th argument (the 5-arg
// forwarding itself is pinned in index.webDispatch.test.js).
// Pins: immune PC → NO save prompt armed, NO Prone condition write, NO
// condition/save_result log claim, honest immune log row; non-immune PC →
// prompt armed + failed save still Prones (the oracle's false face); an
// unthreaded roster (undefined / []) NEVER fabricates immunity; the gate is
// PLAYER-ONLY — even a roster-declared Prone immunity never skips a monster.
// Mock rationale: automationImmunities is REAL (unmocked) — a mock-fed immunity
// gate would not catch the data-starved-gate class (CLA-119 doctrine, the
// stinkingCloudHandler.cast-immunity.test.js precedent). Everything else mirrors
// sleetStormHandler.handle.test.js.
// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

// automationImmunities deliberately NOT mocked — the REAL playerIsImmuneToCondition
// chain walks immunities + allFeatures (the gate under test).

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: { set: vi.fn() },
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn().mockResolvedValue({}),
}));

// ── Imports ────────────────────────────────────────────────────

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './sleetStormHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

const campaignName = 'test-campaign';
const WARDEN = 'FixtureProneWarden';

function makeCaster() {
  return { name: 'TestWizard', level: 10, proficiency: 4, spellAbilities: { saveDc: 15 } };
}

function makeAction(targetNames) {
  return {
    name: 'Sleet Storm',
    automation: { type: 'sleet_storm', saveType: 'DEX', saveDc: 15 },
    metaCtx: { targets: targetNames },
  };
}

// Minimal PC stub row — exactly what change-data combatSummary carries for
// players (name/type): NO weaknessesAndResistivities field (so the pre-existing
// cs-row isProneImmune face returns false and the NEW player gate is the one
// under test).
function wardenCsRow() {
  return { name: WARDEN, type: 'player', currentHp: 1, maxHp: 1 };
}

// Roster row carrying a declared Prone immunity (staticImmunityMatches reads
// computedStats.immunities — the real oracle's player face).
function immuneRosterRow(name = WARDEN) {
  return { name, computedStats: { name, immunities: ['prone'], allFeatures: [] } };
}

function notImmuneRosterRow() {
  return { name: WARDEN, computedStats: { name: WARDEN, immunities: [], allFeatures: [] } };
}

function failedSave() {
  createSaveListener.mockImplementation((_campaign, cfg) => ({
    promptId: `sleet-${cfg.targetName}`,
    promise: Promise.resolve({ success: false, roll: 3, total: 8 }),
  }));
}

function emptyStore() {
  getRuntimeValue.mockReturnValue(null);
}

// Full mock baseline — beforeEach AND the unthreaded-roster test's mid-test
// re-arm share ONE source of truth (no duplicated re-baseline blocks).
function baselineMocks() {
  vi.clearAllMocks();
  buildSaveDc.mockReturnValue(15);
  getCombatSummary.mockReturnValue(null);
  getCombatContext.mockResolvedValue({ creatures: [wardenCsRow()] });
  emptyStore();
  failedSave();
}

function noConditionWriteFor(name) {
  const writes = setRuntimeValue.mock.calls.filter(
    call => call[0] === name && call[1] === 'activeConditions',
  );
  expect(writes).toEqual([]);
}

describe('sleetStormHandler cast-time immunity gate (#34(iii))', () => {
  beforeEach(baselineMocks);

  it('immune PC: never arms a save prompt, writes no Prone, claims no condition/save row', async () => {
    // failedSave is armed: if the gate failed, this failure would Prone the Warden.
    await handle(makeAction([WARDEN]), makeCaster(), campaignName, null, [immuneRosterRow()]);

    expect(createSaveListener).not.toHaveBeenCalled();
    noConditionWriteFor(WARDEN);
    // Honest immune skip row (every automation logs when triggered).
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestWizard',
      abilityName: 'Sleet Storm',
      description: `${WARDEN} is immune to Sleet Storm (Prone immunity).`,
    });
    // No Prone / save_result claim for the immune target.
    const conditionRows = addEntry.mock.calls
      .map(([, entry]) => entry)
      .filter(e => e.type === 'condition' || (e.type === 'save_result' && e.targetName === WARDEN));
    expect(conditionRows).toEqual([]);
  });

  it('non-immune PC: still prompted and a failed save still Prones (the oracle false face)', async () => {
    await handle(makeAction([WARDEN]), makeCaster(), campaignName, null, [notImmuneRosterRow()]);

    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: WARDEN,
      saveType: 'DEX',
      saveDc: 15,
    }));
    expect(setRuntimeValue).toHaveBeenCalledWith(WARDEN, 'activeConditions', ['prone'], campaignName);
  });

  it('unthreaded roster NEVER fabricates immunity — the player is still prompted', async () => {
    // characters undefined (lane without the 5th arg) and [] must both behave
    // byte-identically: no stats ⇒ no immunity ⇒ prompt armed.
    await handle(makeAction([WARDEN]), makeCaster(), campaignName, null);
    expect(createSaveListener).toHaveBeenCalledTimes(1);

    baselineMocks();
    await handle(makeAction([WARDEN]), makeCaster(), campaignName, null, []);
    expect(createSaveListener).toHaveBeenCalledTimes(1);
  });

  it('gate is PLAYER-ONLY: a monster with roster-declared Prone immunity is never skipped by it', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster', weaknessesAndResistivities: { immunities: [] } }],
    });

    // The roster row declares Prone immunity, but the gate consults the oracle
    // only for type==='player' — the monster (no cs-row immunity either)
    // proceeds to its save, and the failed save Prones it.
    await handle(makeAction(['Goblin']), makeCaster(), campaignName, null, [immuneRosterRow('Goblin')]);

    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'Goblin' }));
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['prone'], campaignName);
  });

  it('mixed target list: immune PC skipped, the monster still saves (per-target gate)', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [wardenCsRow(), { name: 'Goblin', type: 'monster' }],
    });

    await handle(
      makeAction([WARDEN, 'Goblin']),
      makeCaster(),
      campaignName,
      null,
      [immuneRosterRow()],
    );

    // Only the non-immune monster is put through a save — and fully processed.
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'Goblin' }));
    noConditionWriteFor(WARDEN);
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['prone'], campaignName);
  });
});