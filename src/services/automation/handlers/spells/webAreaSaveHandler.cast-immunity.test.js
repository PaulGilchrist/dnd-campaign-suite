// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — consolidated 5 → 3: no-fabrication faces
// parameterized (restraint leg left to webAreaSaveHandler.test.js:315); the
// player-only + per-target gate merged into one contrast test whose monster
// carries an immunity roster row (falsifies the type check).
// ── Web CAST-TIME condition-immunity gate (#34(iii), ledger cluster 34 sub-item iii) ─
// handle()'s per-target gate runs the SAME player immunity the turn-start
// area-save lane runs (webTargetIsImmune → playerIsImmuneToCondition
// 'restrained'), so CAST time and TURN START agree on the same immunity — the
// #995 lane-divergence fix. Roster-resolved stats (`characters.find(...) →
// computedStats || character`) are threaded as handle()'s 5th argument
// (index.webDispatch.test.js pins the 5-arg call).
// Pins: immune PC → NO save prompt, NO Restrained write, honest immune log
// row; missing/empty immunity data NEVER fabricates immunity; the gate is
// PLAYER-ONLY (a monster is never skipped, even with an immunity roster row).
// Mock rationale: automationImmunities is REAL (unmocked) — a mock-fed
// immunity gate would not catch the data-starved-gate class (CLA-119
// doctrine, the stinkingCloudHandler.cast-immunity.test.js precedent).
// Everything else mirrors webAreaSaveHandler.test.js. Adjacent behavior
// (non-immune target + failed save → Restrained) is pinned in
// webAreaSaveHandler.test.js — NOT re-pinned here. The zone te stamp
// (stampWebZoneEffects) is the GM-adjudicated zone-stamp design (#4) — OUT of
// scope here, runs unmocked.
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
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

// automationImmunities deliberately NOT mocked — the REAL playerIsImmuneToCondition
// chain walks immunities + allFeatures (the gate under test).

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn().mockReturnValue(1),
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

import { handle } from './webAreaSaveHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

const campaignName = 'test-campaign';
const WARDEN = 'FixtureRestrainedWarden';

function makeCaster() {
  return { name: 'TestCaster', spellAbilities: { saveDc: 15 } };
}

function makeAction(targetNames) {
  return {
    name: 'Web',
    automation: { type: 'web_area_save', saveType: 'DEX', saveDc: 15 },
    // Class A #1082: the chooser lane threads the sheet row (action.spell) —
    // the duration rides the spell leg exactly as production does (the disk
    // Web rows author 'Concentration, up to 1 hour'). Mirrors .zone sibling.
    spell: { name: 'Web', level: 2, duration: 'Concentration, up to 1 hour' },
    metaCtx: { targets: targetNames },
  };
}

// Minimal PC stub row — exactly what change-data combatSummary carries for
// players (name/type): NO weaknessesAndResistivities field.
function wardenCsRow() {
  return { name: WARDEN, type: 'player', currentHp: 1, maxHp: 1 };
}

// Roster rows carrying a declared Restrained immunity (staticImmunityMatches
// reads computedStats.immunities — the real oracle's player face).
function immuneRosterRow() {
  return { name: WARDEN, computedStats: { name: WARDEN, immunities: ['restrained'], allFeatures: [] } };
}

function goblinImmuneRosterRow() {
  return { name: 'Goblin', computedStats: { name: 'Goblin', immunities: ['restrained'], allFeatures: [] } };
}

function notImmuneRosterRow() {
  return { name: WARDEN, computedStats: { name: WARDEN, immunities: [], allFeatures: [] } };
}

function failedSave() {
  createSaveListener.mockImplementation((_campaign, cfg) => ({
    promptId: `web-${cfg.targetName}`,
    promise: Promise.resolve({ success: false, roll: 3, total: 8 }),
  }));
}

function emptyStore() {
  getRuntimeValue.mockReturnValue(null);
}

function noConditionWriteFor(name) {
  const writes = setRuntimeValue.mock.calls.filter(
    call => call[0] === name && call[1] === 'activeConditions',
  );
  expect(writes).toEqual([]);
}

describe('webAreaSaveHandler cast-time immunity gate (#34(iii))', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buildSaveDc.mockReturnValue(15);
    getCombatSummary.mockReturnValue({});
    addEntry.mockResolvedValue(undefined);
    getCombatContext.mockResolvedValue({ creatures: [wardenCsRow()] });
  });

  it('immune PC: never arms a save prompt and writes no Restrained condition', async () => {
    emptyStore();
    failedSave(); // falsifier: if the gate failed, this failure would Restrained the Warden

    await handle(makeAction([WARDEN]), makeCaster(), campaignName, null, [immuneRosterRow()]);

    expect(createSaveListener).not.toHaveBeenCalled();
    noConditionWriteFor(WARDEN);
    // Honest immune skip row (every automation logs when triggered).
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Web',
      description: `${WARDEN} is immune to Web (Restrained immunity).`,
    });
    // No Restrained / save_result claim for the immune target.
    const conditionRows = addEntry.mock.calls
      .map(([, entry]) => entry)
      .filter(e => e.type === 'condition' || (e.type === 'save_result' && e.targetName === WARDEN));
    expect(conditionRows).toEqual([]);
  });

  it.each([
    { face: 'roster unthreaded (4-arg call)', roster: undefined },
    { face: 'empty roster []', roster: [] },
    { face: 'roster row with empty immunities', roster: [notImmuneRosterRow()] },
  ])('no-fabrication: $face NEVER fabricates immunity — the player is still prompted', async ({ roster }) => {
    emptyStore();
    failedSave();

    // Passing `undefined` as the 5th arg is byte-identical to the 4-arg call
    // the un-threaded lane makes — no stats ⇒ no immunity ⇒ prompt armed.
    await handle(makeAction([WARDEN]), makeCaster(), campaignName, null, roster);

    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: WARDEN }));
  });

  it('per-target gate: the immune PC is skipped; a monster is NEVER skipped — even with an immunity-carrying roster row', async () => {
    emptyStore();
    failedSave();
    getCombatContext.mockResolvedValue({
      creatures: [wardenCsRow(), { name: 'Goblin', type: 'monster' }],
    });

    await handle(
      makeAction([WARDEN, 'Goblin']),
      makeCaster(),
      campaignName,
      null,
      // Goblin carries the SAME declared Restrained immunity — the gate must
      // still put it through a save (player-only; the cast lane has no
      // cs-row immunity face, matching webTargetIsImmune).
      [immuneRosterRow(), goblinImmuneRosterRow()],
    );

    // Only the monster is put through a save — and it Restrains on failure.
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'Goblin' }));
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['restrained'], campaignName);
    // The immune PC: the gate RAN for her (honest skip row proves it) but she
    // got no prompt, no condition and no save_result claim.
    expect(addEntry.mock.calls.map(([, entry]) => entry.description))
      .toContain(`${WARDEN} is immune to Web (Restrained immunity).`);
    noConditionWriteFor(WARDEN);
  });
});