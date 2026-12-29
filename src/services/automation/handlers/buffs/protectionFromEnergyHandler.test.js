// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 12:20:18
// Owner of the protection_from_energy automation handler contract: popup payload
// shapes, activeBuffs/protectionFromEnergyDamageType runtime writes, expiry,
// concentration registration (SP-093), and logging. Two-stage UI flow gating lives in
// useTwoStageHandlers.protectionFromEnergy.test.js; concentration clearing lives in
// cleanupConcentrationEffects / useInitiativeEffects suites.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (hoisted by vitest) ─────────────────────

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

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

// ── Imports (Vite returns mocked versions) ───────────────────────

import {
  handle,
  applyProtectionFromEnergy,
  isProtectionFromEnergyActive,
  getProtectionFromEnergyDamageType,
} from './protectionFromEnergyHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as storageService from '../../../ui/storage.js';

// ── Helpers ───────────────────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'Wizard';
const TARGET_NAME = 'Goblin';

const DEFAULT_DAMAGE_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];

function makePlayerStats(overrides = {}) {
  return {
    name: PLAYER_NAME,
    level: 5,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Protection from Energy',
    automation: {
      type: 'protection_from_energy',
      damageTypes: DEFAULT_DAMAGE_TYPES,
      // Class A #1089: the disk protection_from_energy automation authors
      // 'Concentration, up to 1 hour' (BOTH rulesets) and the two-stage chooser
      // lane now threads it through — the default mirrors that healthy
      // production byte (the retired literal value) instead of leaning on the
      // handler-side `|| 'Concentration, up to 1 hour'` fabrication (now a
      // refusal face, pinned below).
      duration: 'Concentration, up to 1 hour',
      ...automation,
    },
  };
}

function makeCombatContext(creatureNames = []) {
  return {
    creatures: creatureNames.map((name) => ({
      name,
      type: name === PLAYER_NAME ? 'player' : 'npc',
    })),
  };
}

function activeBuffsWritten() {
  const callArgs = useRuntimeState.setRuntimeValue.mock.calls.find(
    (c) => c[1] === 'activeBuffs'
  );
  return callArgs[2];
}

// ── Tests ────────────────────────────────────────────────────────

describe('protectionFromEnergyHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle', () => {
    it('returns target selection popup listing every creature (caster included) with damage types', async () => {
      damageUtils.getCombatContext.mockResolvedValue(
        makeCombatContext([PLAYER_NAME, TARGET_NAME])
      );

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'protectionFromEnergy_target_selection',
          name: 'Protection from Energy',
          creatureTargets: [PLAYER_NAME, TARGET_NAME],
          damageTypes: DEFAULT_DAMAGE_TYPES,
          automation: makeAction().automation,
        },
      });
    });

    it('returns an automation_info popup when no combat context is found', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Protection from Energy',
          description: 'No combat context found. Cannot apply Protection from Energy.',
          automation: makeAction().automation,
        },
      });
    });

    it('refuses a row without a usable damageTypes face: loud console.error + popup, NO row (W13-A console-only), zero writes, no combat context consulted (Class A #1125 — the fabricated five-type tail is DELETED)', async () => {
      damageUtils.getCombatContext.mockResolvedValue(makeCombatContext([TARGET_NAME]));

      // Class A #1125 (S53 — the #1089 duration-guard twin on the chooser face)
      // + W13-A class-C alignment (owner ruling 2026-12-29): the retired
      // `|| ['Acid','Cold','Fire','Lightning','Thunder']` tail FABRICATED the
      // chooser's option set for a row without damageTypes — the disk rows
      // (BOTH rulesets) author the five types, so the face is corrupt-only → a
      // DEVELOPER data-hole: console-only refusal — loud console.error + honest
      // popup, NO campaign-log row, zero writes, no combat context consulted
      // (refusalLog.js:7-8; the 'damage_types_missing' token retired with the
      // row — the same doctrine the #1157 duration guard below already follows).
      // The fabricated-default pin is FLIPPED (never delete-to-pass).
      const corruptFaces = [
        ['automation absent', undefined],
        ['damageTypes empty array', { damageTypes: [] }],
        ['damageTypes non-array', { damageTypes: 'Fire' }],
        ['damageTypes blank entry', { damageTypes: ['Fire', ''] }],
      ];
      for (const [label, automation] of corruptFaces) {
        logService.addEntry.mockClear();
        damageUtils.getCombatContext.mockClear();
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const refused = await handle({ name: 'Protection from Energy', automation }, makePlayerStats(), CAMPAIGN_NAME, null);

        expect(refused.type, label).toBe('popup');
        expect(refused.payload.type, label).toBe('automation_info');
        expect(refused.payload.description, label).toBe("Protection from Energy refused: the spell row's damageTypes could not be resolved. Nothing spent.");
        expect(errSpy, label).toHaveBeenCalledWith(
          '[protectionFromEnergyHandler] Spell row carries no usable damageTypes — refusing the picker with zero writes (never fabricate a choice):',
          { name: 'Protection from Energy', automation },
        );
        // W13-A (refusalLog.js:7-8; owner ruling 2026-12-29): a corrupt row
        // damageTypes is a developer data-hole — console-only, NO
        // campaign-log row. Strongest form: zero rows on this face.
        expect(logService.addEntry, label).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext, label).not.toHaveBeenCalled();
        errSpy.mockRestore();
      }
    });
  });

  describe('applyProtectionFromEnergy', () => {
    it('normalizes the damage type, writes resistance buff + damage-type key + expiry + campaign log, and returns a confirmation popup for a fresh target', async () => {
      useRuntimeState.getRuntimeValue.mockReturnValue(null);
      combatData.getCombatSummary.mockReturnValue(
        makeCombatContext([PLAYER_NAME, TARGET_NAME])
      );

      // 'fiRe' exercises both normalization directions: first-letter upper, rest lower.
      const result = await applyProtectionFromEnergy(
        makeAction(),
        makePlayerStats(),
        CAMPAIGN_NAME,
        TARGET_NAME,
        'fiRe'
      );

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Protection from Energy',
          automationType: 'protection_from_energy',
          description: 'Protection from Energy applied to Goblin. They now have Resistance to Fire damage.',
          automation: makeAction().automation,
        },
      });

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        TARGET_NAME,
        'activeBuffs',
        [{
          name: 'Protection from Energy',
          effect: 'damage_resistance',
          duration: 'Concentration, up to 1 hour',
          resistanceTypes: ['Fire'],
          sourceCharacter: PLAYER_NAME,
        }],
        CAMPAIGN_NAME
      );

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        TARGET_NAME,
        'protectionFromEnergyDamageType',
        'Fire',
        CAMPAIGN_NAME
      );

      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: TARGET_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Protection from Energy' }],
        campaignName: CAMPAIGN_NAME,
        // G2 D1=B: authored 'Concentration, up to 1 hour' ⇒ {600,'rest'} backstop.
        rounds: 600,
        until: 'rest',
      });

      // Every automation must log (AGENTS.md): the cast row names caster, target
      // and the NORMALIZED damage type.
      expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'Protection from Energy',
        description: `${PLAYER_NAME} cast Protection from Energy on ${TARGET_NAME} for Fire resistance.`,
        targetName: TARGET_NAME,
        timestamp: expect.any(Number),
      });
    });

    it('returns null with no side effects when targetName or chosenDamageType is missing', async () => {
      const action = makeAction();

      const cases = [
        [null, 'fire'],
        ['', 'fire'],
        [TARGET_NAME, null],
        [TARGET_NAME, ''],
        [null, null],
      ];
      for (const [target, type] of cases) {
        expect(await applyProtectionFromEnergy(action, makePlayerStats(), CAMPAIGN_NAME, target, type)).toBeNull();
      }

      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('S66/#1119 re-shape: refuses console-only with zero writes when the automation carries no duration (the retired `|| \'Concentration, up to 1 hour\'` fabrication is DELETED)', async () => {
      // validate-first guard inside applyProtectionFromEnergy — before ANY
      // store write. POST-SPEND SITE (the SP-093 two-stage chooser lane pays the
      // slot via prepareSpellCast at type-select confirm, before the apply), so
      // the console-only shape per the #1119/S66 doctrine: loud console.error +
      // honest popup with NO spend claim + NO logFeatureRefusal row (a "Nothing
      // spent." W13=A row is a false claim once the slot is paid); the
      // fabricated duration never launders onto the buff row or the backstop clock.
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      const corruptAction = { name: 'Protection from Energy', automation: { type: 'protection_from_energy', damageTypes: DEFAULT_DAMAGE_TYPES } };

      const result = await applyProtectionFromEnergy(corruptAction, makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME, 'fire');

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Protection from Energy');
      expect(result.payload.description).toBe("Protection from Energy refused: the spell row's duration could not be resolved — zero writes.");
      expect(consoleSpy).toHaveBeenCalledWith(
        '[protectionFromEnergyHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):',
        corruptAction
      );
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('merges the buff into activeBuffs without clobbering others — replacing an existing Protection buff, appending when none exists', async () => {
      const protectionBuff = {
        name: 'Protection from Energy',
        effect: 'damage_resistance',
        duration: 'Concentration, up to 1 hour',
        resistanceTypes: ['Cold'],
        sourceCharacter: PLAYER_NAME,
      };
      const cases = [
        {
          // Existing protection buff is replaced in place; unrelated buffs untouched.
          stored: [
            { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
            { name: 'Protection from Energy', effect: 'damage_resistance', resistanceTypes: ['Acid'] },
          ],
          expected: [
            { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
            protectionBuff,
          ],
        },
        {
          // No existing protection buff: appended after the untouched existing buffs.
          stored: [
            { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
            { name: 'Bless', effect: 'ability_check_bless' },
          ],
          expected: [
            { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
            { name: 'Bless', effect: 'ability_check_bless' },
            protectionBuff,
          ],
        },
      ];
      for (const { stored, expected } of cases) {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(stored);
        combatData.getCombatSummary.mockReturnValue(makeCombatContext([TARGET_NAME]));

        await applyProtectionFromEnergy(
          makeAction(),
          makePlayerStats(),
          CAMPAIGN_NAME,
          TARGET_NAME,
          'cold'
        );

        expect(activeBuffsWritten()).toEqual(expected);
      }
    });

    it('threads a custom authored duration onto the buff row AND derives the backstop clock from it (10 minutes ⇒ 100 rounds, combat-scoped)', async () => {
      useRuntimeState.getRuntimeValue.mockReturnValue(null);
      combatData.getCombatSummary.mockReturnValue(makeCombatContext([TARGET_NAME]));

      await applyProtectionFromEnergy(
        makeAction({ duration: 'Concentration, up to 10 minutes' }),
        makePlayerStats(),
        CAMPAIGN_NAME,
        TARGET_NAME,
        'fire'
      );

      const buff = activeBuffsWritten().find((b) => b.name === 'Protection from Energy');
      expect(buff.duration).toBe('Concentration, up to 10 minutes');

      // The backstop clock PARSES THE AUTHORED duration, never a hardcoded
      // 1-hour default: 10 minutes ⇒ 100 rounds, and the elapsed-time ladder
      // puts a ≥1 min <1 h clock at 'combat' (an initiative roll clears it) —
      // unlike the 1-hour default's 'rest' class pinned in the happy path.
      expect(expirations.addExpiration).toHaveBeenCalledWith(
        expect.objectContaining({ rounds: 100, until: 'combat' })
      );
    });

    it('derives the concentration save DC from spellAbilities.saveDc (book-true tier)', async () => {
      const cs = makeCombatContext([PLAYER_NAME, TARGET_NAME]);
      vi.clearAllMocks();
      useRuntimeState.getRuntimeValue.mockReturnValue(null);
      combatData.getCombatSummary.mockReturnValue(cs);

      await applyProtectionFromEnergy(makeAction(), makePlayerStats({ spellAbilities: { saveDc: 13 }, proficiency: 3 }), CAMPAIGN_NAME, TARGET_NAME, 'fire');

      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        cs,
        PLAYER_NAME,
        'Protection from Energy',
        13,
        TARGET_NAME
      );
    });

    it('refuses to stamp a fabricated concentration DC on a corrupt row (Class A, gated item 2)', async () => {
      const cs = makeCombatContext([PLAYER_NAME, TARGET_NAME]);
      vi.clearAllMocks();
      useRuntimeState.getRuntimeValue.mockReturnValue(null);
      combatData.getCombatSummary.mockReturnValue(cs);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        // Corrupt row: no cached saveDc — the builder caches saveDc for EVERY
        // spellcaster, so absence is corrupt-only → loud refusal, stamp skipped
        // (the retired `|| 8 + proficiency` rung baked 11).
        await applyProtectionFromEnergy(makeAction(), makePlayerStats({ proficiency: 3 }), CAMPAIGN_NAME, TARGET_NAME, 'fire');

        expect(concentrationService.addConcentration).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalled();
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('skips the concentration stamp with a loud console.error on a null/undefined combat summary — no TypeError crash, zero concentration/persist writes (#481 null-guard)', async () => {
      // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
      // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
      // pre-load). With a VALID saveDc the old code reached the deref unguarded — the
      // guard skips the WHOLE stamp block (no addConcentration, no storage.set of a null
      // summary, no event); the buff/key/clock/log legs still complete (the saveDc-sibling
      // shape: loud refusal + skip the stamp, nothing fabricated).
      for (const summary of [null, undefined]) {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        combatData.getCombatSummary.mockReturnValue(summary);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const result = await applyProtectionFromEnergy(
            makeAction(),
            makePlayerStats({ spellAbilities: { saveDc: 13 } }),
            CAMPAIGN_NAME,
            TARGET_NAME,
            'fire'
          );

          // The apply itself completes — the resistance ward is real.
          expect(result.type, String(summary)).toBe('popup');
          expect(activeBuffsWritten(), String(summary)).toHaveLength(1);
          expect(errorSpy, String(summary)).toHaveBeenCalledWith(
            '[protectionFromEnergy] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
            PLAYER_NAME
          );
          expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
          expect(storageService.default.set, String(summary)).not.toHaveBeenCalled();
        } finally {
          errorSpy.mockRestore();
        }
      }
    });

    it('persists combatSummary after addConcentration (SP-093)', async () => {
      const ps = makePlayerStats({ spellAbilities: { saveDc: 18 }, proficiency: 3 });
      useRuntimeState.getRuntimeValue.mockReturnValue(null);
      const cs = makeCombatContext([PLAYER_NAME, TARGET_NAME]);
      combatData.getCombatSummary.mockReturnValue(cs);
      concentrationService.addConcentration.mockImplementation((summary, name, spellName, dc, target) => {
        const creature = summary.creatures.find((c) => c.name === name);
        if (creature) creature.concentration = { spell: spellName, dc, target };
      });

      await applyProtectionFromEnergy(makeAction(), ps, CAMPAIGN_NAME, TARGET_NAME, 'lightning');

      // concentration written on the summary then persisted (fearHandler pattern)
      expect(storageService.default.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN_NAME);

      // persist happens AFTER the concentration write
      const concCall = concentrationService.addConcentration.mock.invocationCallOrder[0];
      const storageCall = storageService.default.set.mock.invocationCallOrder[0];
      expect(storageCall).toBeGreaterThan(concCall);
    });
  });

  describe('isProtectionFromEnergyActive', () => {
    it('is true only when a Protection from Energy damage_resistance buff is stored', () => {
      const cases = [
        [
          [
            { name: 'Shield of Faith', effect: 'ac_bonus' },
            { name: 'Protection from Energy', effect: 'damage_resistance' },
            { name: 'Bless', effect: 'ability_check_bless' },
          ],
          true,
        ],
        [[], false],
        [null, false],
        [undefined, false],
        // Wrong name — a similarly-named Protection spell is not this buff.
        [[{ name: 'Protection from Evil and Good', effect: 'damage_resistance' }], false],
        // Wrong effect — the name alone is not enough.
        [[{ name: 'Protection from Energy', effect: 'something_else' }], false],
      ];
      for (const [stored, expected] of cases) {
        useRuntimeState.getRuntimeValue.mockReturnValue(stored);
        expect(isProtectionFromEnergyActive(TARGET_NAME, CAMPAIGN_NAME), String(stored)).toBe(expected);
      }
    });
  });

  describe('getProtectionFromEnergyDamageType', () => {
    it('reads the stored damage type by key and passes it through', () => {
      useRuntimeState.getRuntimeValue.mockReturnValue('Fire');

      expect(getProtectionFromEnergyDamageType(TARGET_NAME, CAMPAIGN_NAME)).toBe('Fire');
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith(
        TARGET_NAME,
        'protectionFromEnergyDamageType',
        CAMPAIGN_NAME
      );
    });
  });
});
