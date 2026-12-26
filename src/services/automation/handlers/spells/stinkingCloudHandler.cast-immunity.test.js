// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── CAST-TIME immunity gate (bug-stinking-cloud-cast-applies-poison-to-immune-creature) ─
// handle()'s per-target gate runs the SAME chain the turn-start sweep runs
// (stinkingCloudTargetImmune): cs-row Poison DAMAGE immunity (monster rows) OR,
// for players, playerIsImmuneToCondition against the roster-resolved PlayerStats
// (`characters.find(...) → computedStats || character`, threaded as handle()'s
// 5th argument). Pre-fix the cast lane consulted ONLY the cs-row
// weaknessesAndResistivities — a monster-data field the minimal PC stub rows
// never carry — so a 2024 Circle-of-the-Land Druid (Nature's Ward
// land_resistance → conditionImmunity 'poisoned') was prompted and Poisoned at
// cast while the SAME engine's turn-start sweep skipped it.
//
// THIS FILE owns the PLAYER-ROSTER cast-immunity lane only:
//   · immune PC → NO save prompt armed, NO activeConditions/targetEffects
//     writes, exactly ONE honest immune log row + immune tally in the results
//     description (both roster shapes: computedStats-wrapped AND the bare-row
//     `computedStats || character` fallback);
//   · the no-fabrication negative — a non-immune row, an unthreaded roster, or
//     an empty roster NEVER skips: the exact CON save prompt is still armed;
//   · per-target gating — an immune PC is skipped while the rest of the list
//     is still adjudicated.
// Sibling ownership (do NOT duplicate here): monster cs-row Poison-immunity
//   cast skip → results-payload.test.js ("records cast-time immune skips …
//   never prompts them"); failed-save poison-leg census + exact prompt config
//   → stinkingCloudHandler.test.js; turn-start sweep immunity (mocked
//   registry) → areaSave.test.js.
// Mock rationale: automationImmunities is REAL (unmocked) — a mock-fed immunity
// gate would not catch the data-starved-gate class this bug is (CLA-119
// doctrine); the real chain walks immunities + allFeatures land_resistance.
// targetEffectDefinitions REAL (registerTargetEffect writes through the mocked
// runtime store). Everything else mirrors stinkingCloudHandler.test.js.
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

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn().mockResolvedValue({}),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './stinkingCloudHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

const campaignName = 'test-campaign';
const DRUID = 'FixtureLandDruid';

function makeCaster() {
  return { name: 'TestWizard', level: 20 };
}

function makeAction() {
  return {
    name: 'Stinking Cloud',
    // Class A #1089: the disk-authored duration rides the spell leg (the
    // handler's validate-first guard refuses a row without one — pinned in
    // stinkingCloudHandler.test.js).
    spell: { duration: 'Concentration, up to 1 minute' },
    automation: { type: 'stinking_cloud', saveDc: 19, saveType: 'CON' },
    metaCtx: { targets: [DRUID] },
  };
}

// Minimal PC stub row — exactly what change-data combatSummary carries for
// players (name/type/currentHp/maxHp): NO weaknessesAndResistivities field,
// which is what starved the pre-fix cast gate.
const druidCsRow = { name: DRUID, type: 'player', currentHp: 1, maxHp: 1 };
const druidCombat = { creatures: [druidCsRow] };

// Engine-derived 2024 Circle of the Land immunity carrier (public/data/2024/
// classes.json → Nature's Ward): land_resistance automation on allFeatures.
function landDruidRosterRow() {
  return {
    name: DRUID,
    computedStats: {
      name: DRUID,
      immunities: ['poisoned'],
      allFeatures: [{
        name: "Nature's Ward",
        automation: { type: 'land_resistance', conditionImmunity: 'poisoned', casting_time: 'passive' },
      }],
    },
  };
}

function notImmuneRosterRow() {
  return { name: DRUID, computedStats: { name: DRUID, immunities: [], allFeatures: [] } };
}

function failedSave() {
  createSaveListener.mockReturnValue({
    promptId: 'druid-prompt',
    promise: Promise.resolve({ success: false, roll: 3, total: 10 }),
  });
}

function emptyStore() {
  getRuntimeValue.mockImplementation(() => []);
}

function noImmuneWritesForDruid() {
  const conditionWrites = setRuntimeValue.mock.calls.filter(
    call => call[0] === DRUID && call[1] === 'activeConditions'
  );
  expect(conditionWrites).toEqual([]);
  const teWrites = setRuntimeValue.mock.calls.filter(
    call => call[0] === 'campaign' && call[1] === 'targetEffects'
  );
  expect(teWrites).toEqual([]);
}

describe('stinkingCloudHandler cast-time immunity gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buildSaveDc.mockReturnValue(19);
    getCombatSummary.mockReturnValue(null);
    addEntry.mockResolvedValue(undefined);
    getCombatContext.mockResolvedValue(druidCombat);
  });

  describe('immune PC (the bug)', () => {
    it.each([
      ['a computedStats-wrapped roster row (Nature\'s Ward)', landDruidRosterRow()],
      ['a bare roster row (the computedStats || character fallback)', { name: DRUID, immunities: ['poisoned'], allFeatures: [] }],
    ])('skips %s with zero prompt, zero condition/te writes, and exactly one honest immune log row', async (_label, rosterRow) => {
      emptyStore();
      failedSave(); // falsifier: if the gate failed, this failure would poison the Druid

      const result = await handle(makeAction(), makeCaster(), campaignName, null, [rosterRow]);

      expect(createSaveListener).not.toHaveBeenCalled();
      noImmuneWritesForDruid();
      // Full log census: the immune skip is the ONLY row — no condition /
      // save_result fabrication for the skipped target.
      expect(addEntry.mock.calls).toEqual([[campaignName, {
        type: 'ability_use',
        characterName: 'TestWizard',
        abilityName: 'Stinking Cloud',
        description: `${DRUID} is immune to Stinking Cloud (Poison immunity).`,
      }]]);
      expect(result.payload.description).toContain('1 creature(s) immune');
      expect(result.payload.description).not.toContain('Poisoned');
    });
  });

  describe('non-immune side (no fabricated skips)', () => {
    it.each([
      ['a non-immune roster row', [notImmuneRosterRow()]],
      ['an unthreaded roster (5th arg omitted)', undefined],
      ['an empty roster', []],
    ])('%s never fabricates immunity — the exact CON save prompt is still armed', async (_label, characters) => {
      emptyStore();
      failedSave();

      await handle(makeAction(), makeCaster(), campaignName, null, characters);

      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: DRUID,
        saveType: 'CON',
        saveDc: 19,
        dcSuccess: 'none',
      });
    });

    it('mixed target list: immune PC skipped with zero writes, the rest still save (per-target gate)', async () => {
      emptyStore();
      failedSave();
      getCombatContext.mockResolvedValue({
        creatures: [
          druidCsRow,
          { name: 'FeyRanger', type: 'player', currentHp: 1, maxHp: 1 },
        ],
      });

      const result = await handle(
        { ...makeAction(), metaCtx: { targets: [DRUID, 'FeyRanger'] } },
        makeCaster(), campaignName, null,
        [landDruidRosterRow(), notImmuneRosterRow()]
      );

      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName: 'FeyRanger' }));
      // The immune target receives NO condition write even while its
      // non-immune co-target's save is being adjudicated.
      const druidConditionWrites = setRuntimeValue.mock.calls.filter(
        call => call[0] === DRUID && call[1] === 'activeConditions'
      );
      expect(druidConditionWrites).toEqual([]);
      expect(result.payload.description).toContain('1 creature(s) immune');
    });
  });
});