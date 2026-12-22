// @maintained-by-ai 2026-10-17
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Lane: arcaneVigorHandler.js — 2024 Arcane Vigor (Sorcerer/Wizard per
// public/data/2024/spells.json classes), automation type
// 'arcane_vigor' (index.js dispatch, live). This is hit-dice-based HEALING, not
// temp HP: the handler is a pure payload builder that opens the ArcaneVigor modal
// (useSpellCastExecutor modalName→modalRouting). Actual HP application lives in
// ArcaneVigorModal.jsx via applyHealingToTarget (healing/ family) — tempHpService
// is NOT involved here; this suite is not the tempHpService coverage home.
//
// antimagicField Q1 recurrence check (hardcoded feature-name identity split):
// NOT present — the handler does no name/feature-string matching. The hardcoded
// 'ArcaneVigor' modalName and 'arcane_vigor' automationType below are exact-key
// pins against the dispatch/routing tables (index.js:351, useSpellCastExecutor.js:131).
//
// Purity: no runtime-store writes, no SSE, no timers. Inputs are asserted unmutated.
// makeAction note: callers replace metaCtx/spell WHOLESALE by design — the
// slot-level fallback-chain tests require metaCtx.slotLevel to be ABSENT, so a
// merging helper would defeat them. Verified intentional; do not "fix" to merge.
// The default action now carries the real lv2..lv9 heal table so slot-level
// tests ride honest rows — fixpass#1042 (charter Class A) deleted the handler's
// fabricated '2 short rest dice' row and `|| 'INT'` ability defaults: corrupt/
// missing faces now refuse LOUD with ZERO writes (no modal ⇒ no heal, no die
// spend, no log rows), and the pins below assert exactly that.
// fixpass#1044 (charter Class C family extension of #1042's proven shape)
// deleted the THIRD face — resolveSlotLevel's trailing `|| 2`: the cast lane
// stamps metaCtx.slotLevel and 2024 data ships spell.level 2 on every row, so
// a row carrying NO real slot/level state is corrupt and now refuses LOUD with
// ZERO writes instead of fabricating slot level 2 into the write vector.
// fixpass#1070 (owner ruling 2026-12-22 — DATA > CODE): the ability face reads
// the CANONICAL camelCase `spellCastingAbility` (the key every player producer
// writes); the pins below ride camelCase containers for the resolving faces and
// keep the loud refusal for a genuinely-corrupt container. The snake_case
// `spellcasting_ability` read is DELETED (no dual-reader) — a snake_case-only
// container is now refused like any missing face.
//
// OUT-OF-SCOPE faces (filed as follow-ons, NOT fixed here): getAbilityModifier's
// silent 0 for an ability absent from playerStats.abilities is owned by
// abilityLookup's own suite.

vi.mock('../../../rules/effects/restRules.js', () => ({
  getHitDieSize: vi.fn(),
}));

import { handle } from './arcaneVigorHandler.js';
import * as restRules from '../../../rules/effects/restRules.js';

const campaignName = 'TestCampaign';

// Mirrors public/data/2024/spells.json "Arcane Vigor": every paid slot 2..9
// ships "<N> short rest dice". The dice cap must come from a row like this —
// a missing/unusable row is a corrupt face the handler refuses (Class A).
const FULL_HEAL_TABLE = Object.fromEntries(
  Array.from({ length: 8 }, (_, i) => [String(i + 2), `${i + 2} short rest dice`]),
);

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    spellAbilities: { spellCastingAbility: 'INT' },
    ...overrides,
  };
}

function makeAction(overrides = {}) {
  return {
    name: 'Arcane Vigor',
    metaCtx: { slotLevel: 2 },
    spell: { name: 'Arcane Vigor', level: 2, heal_at_slot_level: FULL_HEAL_TABLE },
    ...overrides,
  };
}

// Class A refusal assertions (fixpass#1042): loud console.error + honest
// automation_info popup + NO modal (the modal is the write vector — zero
// modal means zero heal writes, zero die spend, zero log rows).
function expectLoudRefusal(result, errorSpy, descriptionFragment) {
  expect(errorSpy).toHaveBeenCalled();
  expect(result.type).toBe('popup');
  expect(result.payload.type).toBe('automation_info');
  expect(result.payload.automationType).toBe('arcane_vigor');
  expect(result.modalName).toBeUndefined();
  expect(result.payload.description).toContain(descriptionFragment);
}

describe('arcaneVigorHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    restRules.getHitDieSize.mockReturnValue(8);
  });

  // ── Slot level resolution ────────────────────────────────────

  describe('slot level resolution', () => {
    it('uses metaCtx.slotLevel when present', () => {
      const result = handle(makeAction({ metaCtx: { slotLevel: 5 } }), makePlayerStats(), campaignName, null);
      expect(result.payload.slotLevel).toBe(5);
    });

    it('falls back to metaCtx.modifiedSpell.level', () => {
      const result = handle(
        makeAction({ metaCtx: { modifiedSpell: { level: 4 } } }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(result.payload.slotLevel).toBe(4);
    });

    it('falls back to metaCtx.upcastLevel', () => {
      const result = handle(
        makeAction({ metaCtx: { upcastLevel: 6 } }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(result.payload.slotLevel).toBe(6);
    });

    it('falls back to spell.level when metaCtx carries no slot info', () => {
      const action = makeAction({
        metaCtx: {},
        spell: {
          name: 'Arcane Vigor',
          level: 3,
          heal_at_slot_level: { '2': '2 short rest dice', '3': '3 short rest dice' },
        },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.slotLevel).toBe(3);
      expect(result.payload.diceCount).toBe(3);
    });

    // Class A flips (#1042 then #1044): the OLD pin asserted the
    // fabricated-default chain (no slot info ⇒ slotLevel 2), and #1042's re-pin
    // kept the trailing `|| 2` "honestly fed" via a real lv2 row — but the
    // SLOT LEVEL itself was still fabricated. The real sources cover every
    // honest cast (the cast lane stamps metaCtx.slotLevel; 2024 data ships
    // spell.level 2), so this input is a CORRUPT row: loud console.error +
    // refusal + ZERO writes, even though the spell carries a real lv2 row.
    it('Class A (#1044): refuses LOUD when no slot level info is available — no fabricated slot 2', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = makeAction({
        metaCtx: {},
        spell: { name: 'Arcane Vigor', heal_at_slot_level: FULL_HEAL_TABLE },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, errorSpy, 'slot level');
      expect(errorSpy.mock.calls[0][0]).toContain('no usable slot level');
      errorSpy.mockRestore();
    });

    it('prefers metaCtx.slotLevel over modifiedSpell.level', () => {
      const result = handle(
        makeAction({ metaCtx: { slotLevel: 3, modifiedSpell: { level: 5 } } }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(result.payload.slotLevel).toBe(3);
    });
  });

  // ── Hit die delegation ───────────────────────────────────────
  // getHitDieSize is mocked: hit-die parsing (d-string → number, fallback 8)
  // is owned by restRules-constants.js and its suites. This lane pins the
  // delegation contract only — call shape and verbatim passthrough.

  describe('hit die delegation to restRules', () => {
    it('delegates exactly once with the playerStats object and forwards the result verbatim', () => {
      const ps = makePlayerStats();
      restRules.getHitDieSize.mockReturnValue(12);
      const result = handle(makeAction(), ps, campaignName, null);
      expect(restRules.getHitDieSize).toHaveBeenCalledTimes(1);
      expect(restRules.getHitDieSize).toHaveBeenCalledWith(ps);
      expect(result.payload.hitDieSize).toBe(12);
    });

    // AV-Q3 (defensive-only branch): production restRules.getHitDieSize never
    // returns null/0 — it falls back to 8 (restRules-constants.js:11). These
    // popup branches guard a future restRules change; mocked to pin them.
    it('AV-Q3: returns error popup when hit die size is null', () => {
      restRules.getHitDieSize.mockReturnValue(null);
      const result = handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Arcane Vigor');
      expect(result.payload.automationType).toBe('arcane_vigor');
      expect(result.payload.description).toBe('Error: Could not determine hit die size for TestCaster.');
    });

    it('AV-Q3: returns error popup when hit die size is 0', () => {
      restRules.getHitDieSize.mockReturnValue(0);
      const result = handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
    });

    it('error popup composes the full own-description string', () => {
      restRules.getHitDieSize.mockReturnValue(null);
      const ps = makePlayerStats({ name: 'WizardBob' });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.payload.description).toBe('Error: Could not determine hit die size for WizardBob.');
    });
  });

  // ── Spellcasting ability ─────────────────────────────────────

  describe('spellcasting ability resolution', () => {
    it('uses the canonical camelCase spellCastingAbility from spellAbilities', () => {
      const ps = makePlayerStats({
        spellAbilities: { spellCastingAbility: 'WIS' },
        abilities: [{ name: 'Wisdom', bonus: 4 }],
      });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.payload.spellcastingAbility).toBe('WIS');
      expect(result.payload.spellcastingAbilityModifier).toBe(4);
    });

    // SP-007: shorthand 'INT' must resolve against full-word ability names
    // via shared abilityLookup (not mocked here — this seam is real).
    it('SP-007: resolves INT shorthand against full-word ability names', () => {
      const ps = makePlayerStats({
        spellAbilities: { spellCastingAbility: 'INT' },
        abilities: [
          { name: 'Strength', bonus: -1 },
          { name: 'Intelligence', bonus: 5 },
          { name: 'Charisma', bonus: 2 },
        ],
      });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.payload.spellcastingAbilityModifier).toBe(5);
    });

    it('SP-007: resolves full-word spellCastingAbility values too', () => {
      const ps = makePlayerStats({
        spellAbilities: { spellCastingAbility: 'Intelligence' },
        abilities: [{ name: 'Intelligence', bonus: 5 }],
      });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.payload.spellcastingAbilityModifier).toBe(5);
    });

    // Class A flip (#1042): the OLD pin asserted `|| 'INT'` — a fabricated
    // ability for a caster with no stored face. Fatal for this spell's actual
    // class list (2024 spells.json: Sorcerer (CHA) / Wizard (INT)): a CHA
    // caster would have healed with an INT modifier. Missing face ⇒ loud
    // console.error + refusal popup + ZERO writes (no modal).
    // fixpass#1070: the corrupt face is now the CANONICAL camelCase key —
    // the refusal contract is unchanged, it just names the real key.
    it('Class A (#1042): refuses LOUD when spellCastingAbility is missing — no INT fabrication', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const ps = makePlayerStats({ spellAbilities: {} });
      const result = handle(makeAction(), ps, campaignName, null);
      expectLoudRefusal(result, errorSpy, 'spellcasting ability');
      expect(errorSpy.mock.calls[0][0]).toContain('no spellCastingAbility');
      errorSpy.mockRestore();
    });

    it('Class A (#1042): refuses LOUD when spellAbilities is null — no INT fabrication', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const ps = makePlayerStats({ spellAbilities: null });
      const result = handle(makeAction(), ps, campaignName, null);
      expectLoudRefusal(result, errorSpy, 'spellcasting ability');
      errorSpy.mockRestore();
    });

    it('Class A (#1042): refuses LOUD when spellCastingAbility is an empty/whitespace string', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const ps = makePlayerStats({ spellAbilities: { spellCastingAbility: '  ' } });
      const result = handle(makeAction(), ps, campaignName, null);
      expectLoudRefusal(result, errorSpy, 'spellcasting ability');
      errorSpy.mockRestore();
    });

    // fixpass#1070 no-legacy pin: the snake_case read is DELETED, not kept as
    // a fallback — a container carrying ONLY the monster-row-shaped snake_case
    // key is a missing face here (no dual-reader): loud refusal, ZERO writes.
    it('fixpass#1070: refuses LOUD on a snake_case-only container — no dual-reader', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const ps = makePlayerStats({ spellAbilities: { spellcasting_ability: 'INT' } });
      const result = handle(makeAction(), ps, campaignName, null);
      expectLoudRefusal(result, errorSpy, 'spellcasting ability');
      errorSpy.mockRestore();
    });

    // fixpass#1070 strongest form — the lanes UN-REFUSE for real players:
    // a camelCase-container Wizard resolves the stored INT (the pre-#1042
    // `|| 'INT'` accident gave Wizards the right modifier for the wrong
    // reason; now the honest read resolves it) and a Sorcerer resolves CHA
    // (the old fabrication would have healed a Sorcerer with INT).
    it('fixpass#1070: resolves the camelCase face for a Wizard — INT modifier, no refusal', () => {
      const ps = makePlayerStats({
        spellAbilities: { spellCastingAbility: 'Intelligence' },
        abilities: [{ name: 'Intelligence', bonus: 5 }],
      });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.type).toBe('modal');
      expect(result.payload.spellcastingAbility).toBe('Intelligence');
      expect(result.payload.spellcastingAbilityModifier).toBe(5);
    });

    it('fixpass#1070: resolves the camelCase face for a Sorcerer — CHA modifier, no refusal', () => {
      const ps = makePlayerStats({
        spellAbilities: { spellCastingAbility: 'Charisma' },
        abilities: [{ name: 'Charisma', bonus: 4 }],
      });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.type).toBe('modal');
      expect(result.payload.spellcastingAbility).toBe('Charisma');
      expect(result.payload.spellcastingAbilityModifier).toBe(4);
    });

    it('defaults modifier to 0 when ability not found', () => {
      const ps = makePlayerStats({
        spellAbilities: { spellCastingAbility: 'CHA' },
        abilities: [{ name: 'INT', bonus: 3 }],
      });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.payload.spellcastingAbility).toBe('CHA');
      expect(result.payload.spellcastingAbilityModifier).toBe(0);
    });

    it('handles missing abilities array', () => {
      const ps = makePlayerStats({
        spellAbilities: { spellCastingAbility: 'CHA' },
        abilities: null,
      });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.payload.spellcastingAbility).toBe('CHA');
      expect(result.payload.spellcastingAbilityModifier).toBe(0);
    });
  });

  // ── Dice count resolution ────────────────────────────────────

  describe('dice count resolution', () => {
    it('parses dice count from action.spell.heal_at_slot_level', () => {
      const action = makeAction({
        spell: { heal_at_slot_level: { '2': '3 short rest dice' } },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.diceCount).toBe(3);
    });

    // spell replaced WHOLESALE to undefined: this lane pins the action.action
    // defensive fallback, so no spell table may compete (fixpass#1042 default
    // action carries the real table — the fallback lane must strip it).
    it('parses dice count from action.action.heal_at_slot_level (defensive lane)', () => {
      const action = makeAction({
        spell: undefined,
        action: { heal_at_slot_level: { '2': '4 short rest dice' } },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.diceCount).toBe(4);
      expect(result.payload.campaignName).toBe(campaignName);
    });

    it('prefers action.spell over action.action', () => {
      const action = makeAction({
        spell: { heal_at_slot_level: { '2': '2 short rest dice' } },
        action: { heal_at_slot_level: { '2': '5 short rest dice' } },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.diceCount).toBe(2);
    });

    // Class A flips (#1042): the OLD pins asserted `|| '2 short rest dice'` +
    // `parseInt(...) || 2` fabricating a 2-dice cap on corrupt faces. A
    // missing table, a slot level absent from the table, and unparseable text
    // now ALL refuse LOUD with ZERO writes (no modal ⇒ no heal, no die spend).
    it('Class A (#1042): refuses LOUD when heal_at_slot_level is missing — no fabricated cap', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const result = handle(makeAction({ spell: {} }), makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, errorSpy, 'dice cap');
      expect(errorSpy.mock.calls[0][0]).toContain('no usable dice row');
      errorSpy.mockRestore();
    });

    it('Class A (#1042): refuses LOUD when slot level has no row in heal_at_slot_level', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = makeAction({
        spell: { heal_at_slot_level: { '2': '2 short rest dice' } },
        metaCtx: { slotLevel: 9 },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, errorSpy, 'dice cap');
      errorSpy.mockRestore();
    });

    it('Class A (#1042): refuses LOUD when dice text has no parseable number', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = makeAction({
        spell: { heal_at_slot_level: { '2': 'no number here' } },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, errorSpy, 'dice cap');
      errorSpy.mockRestore();
    });

    it('parses numeric prefix from dice text', () => {
      const action = makeAction({
        spell: { heal_at_slot_level: { '3': '5 short rest dice' } },
        metaCtx: { slotLevel: 3 },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.diceCount).toBe(5);
    });

    // AV-Q1/AV-Q2 flips (#1042): the OLD pins documented `parseInt || 2`
    // quirks — 0 clamped to a fabricated 2, and negatives LEAKED (diceCount:-1
    // soft-locked the modal's roll button). Both corrupt faces now refuse
    // LOUD; the negative leak is unreachable.
    it('Class A (#1042): refuses LOUD on negative dice text — the old AV-Q1 leak is unreachable', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = makeAction({
        spell: { heal_at_slot_level: { '2': '-1 short rest dice' } },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, errorSpy, 'dice cap');
      errorSpy.mockRestore();
    });

    it('Class A (#1042): refuses LOUD on zero dice text — the old AV-Q2 clamp-to-2 is gone', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = makeAction({
        spell: { heal_at_slot_level: { '2': '0 short rest dice' } },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, errorSpy, 'dice cap');
      errorSpy.mockRestore();
    });
  });

  // ── Modal payload structure ──────────────────────────────────

  describe('modal payload structure', () => {
    it('returns modal type with exact-key pin to useSpellCastExecutor ArcaneVigor routing', () => {
      const result = handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('ArcaneVigor');
    });

    it('payload carries exactly the seven keys ArcaneVigorModal consumes', () => {
      const result = handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(Object.keys(result.payload).sort()).toEqual([
        'campaignName',
        'diceCount',
        'hitDieSize',
        'playerName',
        'slotLevel',
        'spellcastingAbility',
        'spellcastingAbilityModifier',
      ]);
    });

    it('includes playerName in payload', () => {
      const ps = makePlayerStats({ name: 'Eldara' });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.payload.playerName).toBe('Eldara');
    });

    it('includes campaignName in payload', () => {
      const result = handle(makeAction(), makePlayerStats(), 'MyCampaign', null);
      expect(result.payload.campaignName).toBe('MyCampaign');
    });

    it('is pure: does not mutate the action or playerStats inputs', () => {
      const action = makeAction({ spell: { heal_at_slot_level: { '2': '2 short rest dice' } } });
      const ps = makePlayerStats();
      const actionSnapshot = JSON.parse(JSON.stringify(action));
      const psSnapshot = JSON.parse(JSON.stringify(ps));
      handle(action, ps, campaignName, null);
      expect(action).toEqual(actionSnapshot);
      expect(ps).toEqual(psSnapshot);
    });
  });

  // ── Full integration with upcasting ──────────────────────────

  describe('upcasting behavior', () => {
    // Mirrors public/data/2024/spells.json "Arcane Vigor": every paid slot
    // level 2..9 maps to "<level> short rest dice" — diceCount tracks the slot.
    it('full upcast table lv2..lv9 matches real 2024 spell data shape', () => {
      const healAtSlotLevel = Object.fromEntries(
        Array.from({ length: 8 }, (_, i) => [String(i + 2), `${i + 2} short rest dice`]),
      );
      for (let level = 2; level <= 9; level++) {
        const action = makeAction({
          metaCtx: { slotLevel: level },
          spell: { name: 'Arcane Vigor', level: 2, heal_at_slot_level: healAtSlotLevel },
        });
        const result = handle(action, makePlayerStats(), campaignName, null);
        expect(result.payload.slotLevel).toBe(level);
        expect(result.payload.diceCount).toBe(level);
      }
    });

    // SP-007: lv3 upcast must resolve diceCount=3 from spell heal_at_slot_level
    // and stamp slotLevel 3 even when metaCtx carries no slot level — the paid
    // level rides the spell object (modifiedSpell.level / upcastLevel).
    it('SP-007: lv3 upcast resolves slotLevel 3 and diceCount 3 from spell object', () => {
      const action = makeAction({
        metaCtx: {},
        spell: {
          name: 'Arcane Vigor',
          level: 3,
          upcastLevel: 3,
          heal_at_slot_level: { '2': '2 short rest dice', '3': '3 short rest dice' },
        },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.slotLevel).toBe(3);
      expect(result.payload.diceCount).toBe(3);
    });

    // SP-007: metaCtx.slotLevel (paid slot threaded) takes priority.
    it('SP-007: metaCtx.slotLevel threads the paid level for diceCount', () => {
      const action = makeAction({
        metaCtx: { slotLevel: 3 },
        spell: {
          name: 'Arcane Vigor',
          level: 2,
          heal_at_slot_level: { '2': '2 short rest dice', '3': '3 short rest dice' },
        },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.slotLevel).toBe(3);
      expect(result.payload.diceCount).toBe(3);
    });
  });

  // ── Edge cases ───────────────────────────────────────────────

  describe('edge cases', () => {
    // Class A flips (#1042 then #1044): the OLD pin (and #1042's re-pin) let a
    // bare action — no metaCtx, spell with NO level — open the modal on the
    // fabricated trailing `|| 2`. The spell's own level is a REAL source in the
    // chain (action.spell?.level, shipped on every 2024 data row); a row
    // carrying NEITHER metaCtx slot info NOR a spell level is corrupt: loud
    // refusal, ZERO writes.
    it('Class A (#1044): refuses LOUD when metaCtx is undefined AND the spell carries no level', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const result = handle(
        { name: 'Arcane Vigor', spell: { heal_at_slot_level: FULL_HEAL_TABLE } },
        makePlayerStats(),
        campaignName,
        null,
      );
      expectLoudRefusal(result, errorSpy, 'slot level');
      errorSpy.mockRestore();
    });

    // Class A flip (#1044): this input (no name, no metaCtx, spell with no
    // level) carried NO real slot state — it rode the fabricated `|| 2`. The
    // nameless-corrupt-row face now refuses LOUD without crashing (the refusal
    // payload carries the undefined name; the console.error names the defect).
    it('Class A (#1044): refuses LOUD without crashing on a nameless action with no slot state', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const result = handle(
        { spell: { heal_at_slot_level: FULL_HEAL_TABLE } },
        makePlayerStats(),
        campaignName,
        null,
      );
      expectLoudRefusal(result, errorSpy, 'slot level');
      expect(result.payload.name).toBeUndefined();
      errorSpy.mockRestore();
    });
  });
});
