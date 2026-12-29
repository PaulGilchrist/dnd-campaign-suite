// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 00:24:44
// Owner of the Stone Skin automation handler contract: activeBuffs/stoneSkinDamageTypes
// runtime writes, buff replace/append merge semantics, the expiry backstop clock wiring
// (authored duration → clauseDurationClock, owner duration law), concentration
// save-DC sourcing, the validate-first refusal guards (duration + damageTypes
// faces — zero writes, never fabricate), and the cast log row. Fully mocked and
// deterministic.
// Two-stage flow wiring lives in useSpellMetamagicFlow suites (which mock this
// handler); concentration clearing lives in cleanupConcentrationEffects;
// CharSummary resistance merging reads the real getter but owns display-side
// dedup; clauseDurationClock's own parsing is owned by zoneDurationClock.test.js.
// (2026-11-29 dead-purge: the unregistered handle() export — no HANDLER_MAP key, no
// producer ever declaring type 'stone_skin' — and its target-selection-popup legs were
// DEAD-DELETED; the live lane is useCustomHandlers -> applyStoneSkin via the
// automation/index.js barrel.)
// (2026-12-15 dead-purge: isStoneSkinActive — DEAD EXPORT, barrel re-export only,
// zero consumers repo-wide; deleted with its orphan behavior pin per #66.)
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

import { applyStoneSkin, getStoneSkinDamageTypes } from './stoneSkinHandler.js';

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

// Shared refusal contract: honest popup + ZERO writes of any kind (no buff,
// no key, no clock, no concentration, no log row). The POST-SPEND doctrine
// (S66/#1119 + W13=A header): the confirm lane pays the lv4 slot + Diamond
// Dust BEFORE applyStoneSkin, so a "Nothing spent." logFeatureRefusal row
// would be a false claim — the guards stay console-only, loud.
function expectRefusalWithZeroWrites(result) {
  expect(result.type).toBe('popup');
  expect(result.payload.type).toBe('automation_info');
  expect(result.payload.name).toBe('Stone Skin');
  expect(result.payload.description).toContain('refused');
  expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  expect(expirations.addExpiration).not.toHaveBeenCalled();
  expect(concentrationService.addConcentration).not.toHaveBeenCalled();
  expect(logService.addEntry).not.toHaveBeenCalled();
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

    it('a valid apply writes the buff + damage-type key + hour-scale backstop + cast log row + confirmation popup for a fresh target', async () => {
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

      // Exactly two store writes — the buff list and the damage-type key;
      // no spurious extras (the refusal tests pin the zero-write opposite).
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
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

      // G2 D1=B: authored 'Concentration, up to 1 hour' ⇒ {600,'rest'}
      // backstop (owner duration ladder, 1 round = 6 seconds). BACKSTOP ONLY
      // — concentration remains the primary ender.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: TARGET_NAME,
        effects: [{ type: 'remove_active_buff', buffName: 'Stone Skin' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 600,
        until: 'rest',
      });

      expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'Stone Skin',
        description: 'TestWizard cast Stone Skin on Ally1. Target has Resistance to Bludgeoning, Piercing, and Slashing damage.',
        targetName: TARGET_NAME,
        timestamp: expect.any(Number),
      });
    });

    it('threads a non-default automation end-to-end: buff fields, the 10-minute clock rung, and the resistance claims derived from the proven types', async () => {
      // The variant row's buff fields AND the expiry backstop re-derive from
      // the authored duration (owner ladder: 10 minutes ⇒ 100 rounds,
      // 'combat' class), and the popup + log claims name the EXACT stamped
      // types — never the hardcoded trio (Class D #1153: same row class →
      // same stamps/claims; a variant row would make the log claim types the
      // ward does not grant).
      stubApplyReads([]);

      const result = await applyStoneSkin(
        makeAction({ duration: 'Concentration, up to 10 minutes', damageTypes: ['Cold'] }),
        makePlayerStats(),
        CAMPAIGN_NAME,
        TARGET_NAME
      );

      expect(activeBuffsWritten()).toEqual([
        makeExpectedBuff({ duration: 'Concentration, up to 10 minutes', resistanceTypes: ['Cold'] }),
      ]);
      expect(expirations.addExpiration).toHaveBeenCalledWith(
        expect.objectContaining({ rounds: 100, until: 'combat' })
      );
      expect(result.payload.description).toBe('Stone Skin applied to Ally1. They now have Resistance to Cold damage.');
      expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        description: 'TestWizard cast Stone Skin on Ally1. Target has Resistance to Cold damage.',
      }));
    });

    it('refuses with zero writes when the automation carries no usable damageTypes (corrupt faces)', async () => {
      // Class A #1153 validate-first guard — the retired `|| [B,P,S]`
      // fabrication is DELETED (never fabricate). Corrupt faces: absent,
      // EMPTY ARRAY (the retired `||` never caught [] — it is truthy — the
      // validator does), blank element, non-string element, non-array.
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      stubApplyReads([]);
      const corruptFaces = [undefined, [], [''], ['Bludgeoning', 42], 'Bludgeoning'];

      for (const damageTypes of corruptFaces) {
        const result = await applyStoneSkin(
          makeAction({ damageTypes }),
          makePlayerStats(),
          CAMPAIGN_NAME,
          TARGET_NAME
        );

        expectRefusalWithZeroWrites(result);
      }

      expect(consoleSpy).toHaveBeenCalledWith(
        '[stoneSkinHandler] Automation carries no usable damageTypes — refusing the apply with zero writes (never fabricate):',
        expect.objectContaining({ name: 'Stone Skin' })
      );
      consoleSpy.mockRestore();
    });

    it('refuses with zero writes when the duration is missing or blank (corrupt faces)', async () => {
      // Class A #1089 validate-first guard (the #1153 damageTypes sibling) —
      // the retired `|| 'Concentration, up to 1 hour'` fabrication is
      // DELETED; a fabricated duration never launders onto the buff row or
      // the backstop clock. Corrupt faces: automation omitted entirely,
      // duration key absent, empty string, whitespace-only.
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      stubApplyReads([]);
      const corruptFaces = [
        { name: 'Stone Skin' },
        { name: 'Stone Skin', automation: { damageTypes: DEFAULT_DAMAGE_TYPES } },
        { name: 'Stone Skin', automation: { damageTypes: DEFAULT_DAMAGE_TYPES, duration: '' } },
        { name: 'Stone Skin', automation: { damageTypes: DEFAULT_DAMAGE_TYPES, duration: '   ' } },
      ];

      for (const action of corruptFaces) {
        const result = await applyStoneSkin(action, makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

        expectRefusalWithZeroWrites(result);
      }

      expect(consoleSpy).toHaveBeenCalledWith(
        '[stoneSkinHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):',
        expect.objectContaining({ name: 'Stone Skin' })
      );
      consoleSpy.mockRestore();
    });

    it.each([
      {
        label: 'replaces an existing Stone Skin buff at the tail, preserving unrelated buffs',
        stored: [
          { name: 'Mage Armor', effect: 'ac_bonus', acValue: 12 },
          { name: 'Stone Skin', effect: 'damage_resistance', resistanceTypes: ['Bludgeoning'] },
        ],
        expected: [
          { name: 'Mage Armor', effect: 'ac_bonus', acValue: 12 },
          makeExpectedBuff(),
        ],
      },
      {
        label: 'appends the buff after existing unrelated buffs when no Stone Skin is present',
        stored: [
          { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
          { name: 'Bless', effect: 'ability_check_bless' },
        ],
        expected: [
          { name: 'Shield of Faith', effect: 'ac_bonus', acBonus: 2 },
          { name: 'Bless', effect: 'ability_check_bless' },
          makeExpectedBuff(),
        ],
      },
    ])('$label', async ({ stored, expected }) => {
      stubApplyReads(stored);

      await applyStoneSkin(makeAction(), makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

      expect(activeBuffsWritten()).toEqual(expected);
    });

    it('treats a missing or non-array activeBuffs store as empty', async () => {
      for (const stored of [null, undefined, 'not-an-array']) {
        // Clear per iteration: activeBuffsWritten() finds the FIRST
        // activeBuffs call, so each face must assert its own write.
        useRuntimeState.setRuntimeValue.mockClear();
        stubApplyReads(stored);

        await applyStoneSkin(makeAction(), makePlayerStats(), CAMPAIGN_NAME, TARGET_NAME);

        expect(activeBuffsWritten()).toEqual([makeExpectedBuff()]);
      }
    });

    it('sources the concentration save DC from spellAbilities.saveDc; refuses a fabricated DC on a corrupt row (Class A, gated item 2)', async () => {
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

      // Corrupt row: no cached saveDc — the builder caches saveDc for EVERY
      // spellcaster, so absence is corrupt-only → loud refusal, stamp skipped
      // (the retired `|| 8 + proficiency` rung baked 12).
      concentrationService.addConcentration.mockClear();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await applyStoneSkin(
          makeAction(),
          makePlayerStats({ proficiency: 4 }),
          CAMPAIGN_NAME,
          TARGET_NAME
        );
        expect(concentrationService.addConcentration).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalled();
      } finally {
        errorSpy.mockRestore();
      }
    });
    it('skips the concentration stamp with a loud console.error on a null/undefined combat summary — no TypeError crash, zero concentration writes (#481 null-guard)', async () => {
      // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
      // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
      // pre-load). With a VALID saveDc the old code reached the deref unguarded — the
      // guard skips the stamp; the buff/key/clock/log legs still complete (the
      // saveDc-sibling shape: loud refusal + skip the stamp, nothing fabricated).
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        for (const summary of [null, undefined]) {
          useRuntimeState.setRuntimeValue.mockClear();
          useRuntimeState.getRuntimeValue.mockReturnValue([]);
          combatData.getCombatSummary.mockReturnValue(summary);

          const result = await applyStoneSkin(
            makeAction(),
            makePlayerStats({ spellAbilities: { saveDc: 15 } }),
            CAMPAIGN_NAME,
            TARGET_NAME
          );

          // The apply itself completes — the ward is real.
          expect(result.type, String(summary)).toBe('popup');
          expect(activeBuffsWritten(), String(summary)).toEqual([makeExpectedBuff()]);
          expect(errorSpy, String(summary)).toHaveBeenCalledWith(
            '[stoneSkin] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
            PLAYER_NAME
          );
          expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
        }
      } finally {
        errorSpy.mockRestore();
      }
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
