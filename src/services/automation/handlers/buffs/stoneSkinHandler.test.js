// @maintained-by-ai 2026-12-13
// Owner of the Stone Skin automation handler contract: activeBuffs/stoneSkinDamageTypes
// runtime writes, buff replace/append semantics, the expiry backstop clock wiring
// (authored duration → clauseDurationClock, owner duration law), concentration
// save-DC sourcing, and the cast log row. Fully mocked and deterministic.
// Two-stage flow wiring lives in useSpellMetamagicFlow suites (which mock this
// handler); concentration clearing lives in cleanupConcentrationEffects;
// CharSummary resistance merging reads the real getter but owns display-side
// dedup; clauseDurationClock's own parsing is owned by zoneDurationClock.test.js.
// (2026-11-29 dead-purge: the unregistered handle() export — no HANDLER_MAP key, no
// producer ever declaring type 'stone_skin' — and its target-selection-popup legs were
// DEAD-DELETED; the live lane is useCustomHandlers -> applyStoneSkin via the
// automation/index.js barrel.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (hoisted by vitest) ─────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

// ── Imports (Vite returns mocked versions) ───────────────────────

import { applyStoneSkin, isStoneSkinActive, getStoneSkinDamageTypes } from './stoneSkinHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';

// ── Helpers ───────────────────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestWizard';
const TARGET_NAME = 'Ally1';

const DEFAULT_DAMAGE_TYPES = ['Bludgeoning', 'Piercing', 'Slashing'];

function makePlayerStats(overrides = {}) {
  return {
    name: PLAYER_NAME,
    proficiency: 3,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Stone Skin',
    automation: {
      type: 'protection_from_energy',
      damageTypes: DEFAULT_DAMAGE_TYPES,
      duration: 'Concentration, up to 1 hour',
      ...automation,
    },
  };
}

function makeCombatContext(creatureNames = []) {
  return {
    creatures: creatureNames.map((name) => ({ name })),
  };
}

// Canonical buff shape the handler writes for the default (unspecified) case.
function makeExpectedBuff(overrides = {}) {
  return {
    name: 'Stone Skin',
    effect: 'damage_resistance',
    duration: 'Concentration, up to 1 hour',
    resistanceTypes: DEFAULT_DAMAGE_TYPES,
    sourceCharacter: PLAYER_NAME,
    ...overrides,
  };
}

function activeBuffsWritten() {
  const callArgs = useRuntimeState.setRuntimeValue.mock.calls.find(
    (c) => c[1] === 'activeBuffs'
  );
  return callArgs[2];
}

function stubApplyReads(storedBuffs = []) {
  useRuntimeState.getRuntimeValue.mockReturnValue(storedBuffs);
  combatData.getCombatSummary.mockReturnValue(makeCombatContext([PLAYER_NAME, TARGET_NAME]));
}

// ── Tests ─────────────────────────────────────────────────────────

describe('stoneSkinHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('applyStoneSkin', () => {
    it('returns null with no side effects when targetName is missing', async () => {
      for (const target of [null, '']) {
        expect(await applyStoneSkin(makeAction(), makePlayerStats(), CAMPAIGN_NAME, target)).toBeNull();
      }

      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('writes the resistance buff, damage-type key, hour-scale expiry backstop, and confirmation popup for a fresh target', async () => {
      const action = makeAction();
      stubApplyReads([]);

      const result = await applyStoneSkin(action, makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Stone Skin',
          automationType: 'protection_from_energy',
          description: 'Stone Skin applied to Ally1. They now have Resistance to Bludgeoning, Piercing, and Slashing damage.',
          automation: action.automation,
        },
      });

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        TARGET_NAME,
        'activeBuffs',
        [makeExpectedBuff()],
        CAMPAIGN_NAME,
      );

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        TARGET_NAME,
        'stoneSkinDamageTypes',
        DEFAULT_DAMAGE_TYPES,
        CAMPAIGN_NAME,
      );

      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: TARGET_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Stone Skin' }],
        campaignName: CAMPAIGN_NAME,
        // G2 D1=B: authored 'Concentration, up to 1 hour' ⇒ {600,'rest'} backstop.
        rounds: 600,
        until: 'rest',
      });
    });

    it('takes duration and damage types from the automation, falling back to the defaults when omitted', async () => {
      // Custom values are honoured end-to-end: buff fields AND the expiry
      // backstop clock re-derived from the authored duration.
      useRuntimeState.setRuntimeValue.mockClear();
      stubApplyReads([]);
      await applyStoneSkin(
        makeAction({ duration: 'Concentration, up to 10 minutes', damageTypes: ['Cold'] }),
        makePlayerStats(),
        CAMPAIGN_NAME,
        TARGET_NAME
      );
      expect(activeBuffsWritten()).toEqual([
        makeExpectedBuff({ duration: 'Concentration, up to 10 minutes', resistanceTypes: ['Cold'] }),
      ]);
      // Owner duration law ladder: 10 minutes ⇒ 100 rounds, combat-class sweep.
      expect(expirations.addExpiration).toHaveBeenCalledWith(
        expect.objectContaining({ rounds: 100, until: 'combat' })
      );

      // Automation omitted entirely ⇒ default duration and damage types.
      useRuntimeState.setRuntimeValue.mockClear();
      expirations.addExpiration.mockClear();
      stubApplyReads([]);
      await applyStoneSkin({ name: 'Stone Skin' }, makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);
      expect(activeBuffsWritten()).toEqual([makeExpectedBuff()]);
      expect(expirations.addExpiration).toHaveBeenCalledWith(
        expect.objectContaining({ rounds: 600, until: 'rest' })
      );
    });

    it('replaces an existing Stone Skin buff at the tail, preserving unrelated buffs', async () => {
      stubApplyReads([
        { name: 'Mage Armor', effect: 'ac_bonus', acValue: 12 },
        { name: 'Stone Skin', effect: 'damage_resistance', resistanceTypes: ['Bludgeoning'] },
      ]);

      await applyStoneSkin(makeAction(), makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

      expect(activeBuffsWritten()).toEqual([
        { name: 'Mage Armor', effect: 'ac_bonus', acValue: 12 },
        makeExpectedBuff(),
      ]);
    });

    it('appends the buff after existing unrelated buffs when no Stone Skin is present', async () => {
      stubApplyReads([
        { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
        { name: 'Bless', effect: 'ability_check_bless' },
      ]);

      await applyStoneSkin(makeAction(), makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

      expect(activeBuffsWritten()).toEqual([
        { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
        { name: 'Bless', effect: 'ability_check_bless' },
        makeExpectedBuff(),
      ]);
    });

    it('treats a missing or non-array activeBuffs store as empty', async () => {
      for (const stored of [null, undefined, 'not-an-array']) {
        useRuntimeState.setRuntimeValue.mockClear();
        stubApplyReads(stored);

        await applyStoneSkin(makeAction(), makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

        expect(activeBuffsWritten()).toEqual([makeExpectedBuff()]);
      }
    });

    it('registers concentration with the spell save DC, falling back to 8 + proficiency when spellAbilities is missing', async () => {
      const summary = makeCombatContext([PLAYER_NAME, TARGET_NAME]);
      stubApplyReads([]);

      await applyStoneSkin(
        makeAction(),
        makePlayerStats({ spellAbilities: { saveDc: 15 } }),
        CAMPAIGN_NAME,
        TARGET_NAME
      );
      expect(concentrationService.addConcentration).toHaveBeenLastCalledWith(
        summary,
        PLAYER_NAME,
        'Stone Skin',
        15,
        TARGET_NAME
      );

      await applyStoneSkin(
        makeAction(),
        makePlayerStats({ proficiency: 4 }),
        CAMPAIGN_NAME,
        TARGET_NAME
      );
      // 8 + 4 = 12
      expect(concentrationService.addConcentration).toHaveBeenLastCalledWith(
        summary,
        PLAYER_NAME,
        'Stone Skin',
        12,
        TARGET_NAME
      );
    });

    it('logs the cast to the campaign log', async () => {
      stubApplyReads([]);

      await applyStoneSkin(makeAction(), makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

      expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'Stone Skin',
        description: 'TestWizard cast Stone Skin on Ally1. Target has Resistance to Bludgeoning, Piercing, and Slashing damage.',
        targetName: TARGET_NAME,
        timestamp: expect.any(Number),
      });
    });
  });

  describe('isStoneSkinActive', () => {
    it('is true only for a Stone Skin damage_resistance buff in the target activeBuffs', () => {
      const cases = [
        [[{ name: 'Stone Skin', effect: 'damage_resistance' }], true],
        [[
          { name: 'Mage Armor', effect: 'ac_bonus' },
          { name: 'Stone Skin', effect: 'damage_resistance' },
          { name: 'Shield', effect: 'ac_bonus' },
        ], true],
        [[{ name: 'Protection from Energy', effect: 'damage_resistance' }], false],
        [[{ name: 'Stone Skin', effect: 'ac_bonus' }], false],
        [[
          { name: 'Mage Armor', effect: 'ac_bonus' },
          { name: 'Shield', effect: 'ac_bonus' },
        ], false],
        [[], false],
        [null, false],
        [undefined, false],
      ];
      for (const [buffs, expected] of cases) {
        useRuntimeState.getRuntimeValue.mockReturnValue(buffs);
        expect(isStoneSkinActive(TARGET_NAME, CAMPAIGN_NAME)).toBe(expected);
      }

      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(TARGET_NAME, 'activeBuffs', CAMPAIGN_NAME);
    });
  });

  describe('getStoneSkinDamageTypes', () => {
    it('passes the stored stoneSkinDamageTypes value through unchanged', () => {
      for (const stored of [DEFAULT_DAMAGE_TYPES, null, undefined]) {
        useRuntimeState.getRuntimeValue.mockReturnValue(stored);
        expect(getStoneSkinDamageTypes(TARGET_NAME, CAMPAIGN_NAME)).toBe(stored);
      }

      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(TARGET_NAME, 'stoneSkinDamageTypes', CAMPAIGN_NAME);
    });
  });
});
