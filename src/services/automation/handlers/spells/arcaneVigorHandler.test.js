// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Lane: arcaneVigorHandler.js — 2024 Arcane Vigor (Sorcerer/Wizard per
// public/data/2024/spells.json classes), automation type 'arcane_vigor'
// (index.js HANDLER_MAP dispatch, live via triggerSpells.js
// handleGenericAutomation, which builds the action as { name, spell,
// automation, metaCtx }). This is hit-dice-based HEALING, not temp HP: the
// handler is a pure payload builder that opens the ArcaneVigor modal
// (useSpellCastExecutor MODAL_STATE_KEYS routing). Actual HP application
// lives in ArcaneVigorModal.jsx via applyHealingToTarget (healing/ family) —
// tempHpService is NOT involved here; this suite is not the tempHpService
// coverage home.
//
// CONTRACTS PINNED BELOW (all refusal faces are charter Class A — validate
// first, loud console.error, honest popup, ZERO writes; the modal IS the
// write vector, so no modal means no heal, no die spend, no log rows):
// • Slot level resolves from the first REAL source — metaCtx.slotLevel (the
//   cast-lane stamp) then modifiedSpell.level / upcastLevel / spell.upcastLevel
//   / spell.level. fixpass#1044 (Class C family extension of #1042) deleted
//   the trailing `|| 2`: a row carrying NO slot/level state is corrupt and
//   refuses LOUD — the slot level is never fabricated.
// • The dice cap comes from the heal_at_slot_level row for the resolved slot
//   (fixpass#1042 deleted `|| '2 short rest dice'` and the `parseInt || 2`
//   clamp): missing table, missing row, unparseable, 0 and negative text ALL
//   refuse LOUD. diceCount must come from the ROW TEXT, never the slot level.
// • The ability reads the CANONICAL camelCase `spellCastingAbility`
//   (fixpass#1070, owner ruling 2026-12-22 — DATA > CODE): the `|| 'INT'`
//   fabrication and the snake_case dual-reader are DELETED (no-legacy law); a
//   missing / corrupt / snake_case-only face refuses LOUD. getAbilityModifier
//   is NOT mocked — the shorthand→full-word seam (abilityLookup) is real here.
// • 'ArcaneVigor' modalName / 'arcane_vigor' automationType are exact-key pins
//   against the dispatch/routing tables (index.js HANDLER_MAP,
//   useSpellCastExecutor MODAL_STATE_KEYS — the routing side has its own pin
//   in useSpellCastExecutor.modalRouting.test.js).
//
// Purity: no runtime-store writes, no SSE, no timers. Inputs are asserted
// unmutated and the happy path must stay SILENT (no console.error).
// makeAction note: callers replace metaCtx/spell WHOLESALE by design — the
// slot-level chain tests require metaCtx.slotLevel to be ABSENT, so a merging
// helper would defeat them. Verified intentional; do not "fix" to merge.
//
// DEAD LANE (reported 2026-12-24, NOT pinned): the handler's
// `?? action.action?.heal_at_slot_level` fallback leg has NO producer — the
// only live caller (triggerSpells.js handleGenericAutomation) builds
// { name, spell, automation, metaCtx }, and arcane_vigor exists on exactly
// one data row (2024 spells.json), whose heal table rides action.spell. The
// old defensive-lane tests were removed with this note; if the branch is
// deleted from the source (charter Class E), nothing here needs to change.
//
// OUT-OF-SCOPE: getAbilityModifier's silent 0 for an ability absent from
// playerStats.abilities is abilityLookup behavior (it has no dedicated suite);
// the handler-side passthrough (0, no fabrication, no crash) is pinned by one
// degenerate-case test below.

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

let errorSpy;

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

// Class A refusal assertions: loud console.error + honest automation_info
// popup + NO modal (the modal is the write vector — zero modal means zero
// heal writes, zero die spend, zero log rows).
function expectLoudRefusal(result, descriptionFragment) {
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
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  // ── Slot level resolution ────────────────────────────────────

  describe('slot level resolution', () => {
    // Every real source in the chain, in priority order, plus the
    // slotLevel-over-modifiedSpell priority. FULL_HEAL_TABLE ships
    // "<N> short rest dice" for N = slot, so diceCount must track slotLevel
    // on every case — the row lookup is asserted alongside the chain.
    it.each([
      ['metaCtx.slotLevel (the cast-lane stamp)', { metaCtx: { slotLevel: 5 } }, 5],
      ['metaCtx.modifiedSpell.level', { metaCtx: { modifiedSpell: { level: 4 } } }, 4],
      ['metaCtx.upcastLevel', { metaCtx: { upcastLevel: 6 } }, 6],
      ['spell.upcastLevel', { metaCtx: {}, spell: { name: 'Arcane Vigor', upcastLevel: 4, heal_at_slot_level: FULL_HEAL_TABLE } }, 4],
      ['spell.level', { metaCtx: {}, spell: { name: 'Arcane Vigor', level: 3, heal_at_slot_level: FULL_HEAL_TABLE } }, 3],
      ['slotLevel over modifiedSpell.level (priority)', { metaCtx: { slotLevel: 3, modifiedSpell: { level: 5 } } }, 3],
    ])('resolves slot level from %s and the dice cap from that slot row', (_source, overrides, expected) => {
      const result = handle(makeAction(overrides), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('modal');
      expect(result.payload.slotLevel).toBe(expected);
      expect(result.payload.diceCount).toBe(expected);
    });

    // Class A flip (#1044): the OLD pin let a bare action — no slot info
    // anywhere — open the modal on the fabricated trailing `|| 2`. Every
    // honest cast carries a real source (the cast lane stamps
    // metaCtx.slotLevel; 2024 data ships spell.level 2), so a row with
    // NEITHER is corrupt: loud refusal, ZERO writes, no crash — even on a
    // nameless row (the refusal payload carries the undefined name).
    it.each([
      ['empty metaCtx + a spell with no level', { name: 'Arcane Vigor', metaCtx: {}, spell: { name: 'Arcane Vigor', heal_at_slot_level: FULL_HEAL_TABLE } }, 'Arcane Vigor'],
      ['metaCtx absent entirely', { name: 'Arcane Vigor', spell: { name: 'Arcane Vigor', heal_at_slot_level: FULL_HEAL_TABLE } }, 'Arcane Vigor'],
      ['nameless action with no slot state', { spell: { heal_at_slot_level: FULL_HEAL_TABLE } }, undefined],
    ])('Class A (#1044): refuses LOUD, no fabricated slot 2 — %s', (_face, action, expectedName) => {
      const result = handle(action, makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, 'slot level');
      expect(errorSpy.mock.calls[0][0]).toContain('no usable slot level');
      expect(result.payload.name).toBe(expectedName);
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
    it.each([null, 0])('AV-Q3: refuses LOUD with an error popup when the hit die size is %s', (size) => {
      restRules.getHitDieSize.mockReturnValue(size);
      const result = handle(makeAction(), makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, 'hit die size');
      expect(errorSpy.mock.calls[0][0]).toContain('hit die size');
      expect(result.payload.name).toBe('Arcane Vigor');
      expect(result.payload.description).toBe('Error: Could not determine hit die size for TestCaster.');
    });
  });

  // ── Spellcasting ability ─────────────────────────────────────

  describe('spellcasting ability resolution', () => {
    // The stored camelCase face resolves through the REAL abilityLookup seam:
    // shorthand ('WIS'/'INT') and full-word ('Intelligence'/'Charisma') values
    // both resolve; near-miss ability names must not shadow the match
    // (SP-007). The Sorcerer CHA case is the historical stake: the deleted
    // `|| 'INT'` fabrication would have healed a CHA caster with an INT
    // modifier (2024 spells.json: Sorcerer CHA / Wizard INT).
    it.each([
      ['WIS shorthand', { spellCastingAbility: 'WIS' }, [{ name: 'Wisdom', bonus: 4 }], 'WIS', 4],
      ['INT shorthand against full-word names (SP-007)', { spellCastingAbility: 'INT' }, [{ name: 'Strength', bonus: -1 }, { name: 'Intelligence', bonus: 5 }, { name: 'Charisma', bonus: 2 }], 'INT', 5],
      ['full-word value', { spellCastingAbility: 'Intelligence' }, [{ name: 'Intelligence', bonus: 5 }], 'Intelligence', 5],
      ['Sorcerer CHA — no INT fabrication', { spellCastingAbility: 'Charisma' }, [{ name: 'Charisma', bonus: 4 }], 'Charisma', 4],
    ])('resolves the stored %s ability modifier', (_label, spellAbilities, abilities, expectedAbility, expectedModifier) => {
      const ps = makePlayerStats({ spellAbilities, abilities });
      const result = handle(makeAction(), ps, campaignName, null);
      expect(result.type).toBe('modal');
      expect(result.payload.spellcastingAbility).toBe(expectedAbility);
      expect(result.payload.spellcastingAbilityModifier).toBe(expectedModifier);
    });

    // Class A flip (#1042, re-pointed at the canonical key by #1070): missing
    // key, null container, whitespace string and a snake_case-only container
    // (the monster-row shape — DELETED as a dual-reader, no-legacy law) are
    // ALL corrupt faces: loud refusal, ZERO writes.
    it.each([
      ['spellCastingAbility key missing', { spellAbilities: {} }],
      ['spellAbilities null', { spellAbilities: null }],
      ['whitespace-only string', { spellAbilities: { spellCastingAbility: '  ' } }],
      ['snake_case-only container — no dual-reader (#1070)', { spellAbilities: { spellcasting_ability: 'INT' } }],
    ])('Class A (#1042/#1070): refuses LOUD, no INT fabrication — %s', (_face, overrides) => {
      const result = handle(makeAction(), makePlayerStats(overrides), campaignName, null);
      expectLoudRefusal(result, 'spellcasting ability');
      expect(errorSpy.mock.calls[0][0]).toContain('no spellCastingAbility');
    });

    // Degenerate passthrough: a declared ability absent from the list, or a
    // missing abilities array, degrades to modifier 0 via abilityLookup — no
    // fabrication, no crash. (abilityLookup owns the 0; this pins that the
    // handler forwards it honestly.)
    it.each([
      ['declared ability absent from the list', { spellAbilities: { spellCastingAbility: 'CHA' }, abilities: [{ name: 'INT', bonus: 3 }] }],
      ['abilities array missing', { spellAbilities: { spellCastingAbility: 'CHA' }, abilities: null }],
    ])('passes abilityLookup through for a %s — modifier 0, no crash', (_face, overrides) => {
      const result = handle(makeAction(), makePlayerStats(overrides), campaignName, null);
      expect(result.type).toBe('modal');
      expect(result.payload.spellcastingAbility).toBe('CHA');
      expect(result.payload.spellcastingAbilityModifier).toBe(0);
    });
  });

  // ── Dice count resolution ────────────────────────────────────

  describe('dice count resolution', () => {
    // The cap rides the ROW TEXT, not the slot level: slot 2 whose row says
    // "5 short rest dice" must yield diceCount 5. (A diceCount-equals-slotLevel
    // bug passes every other case here — this inconsistent table is the pin.)
    it('reads diceCount from the heal row text, not from the slot level', () => {
      const action = makeAction({
        metaCtx: { slotLevel: 2 },
        spell: { name: 'Arcane Vigor', level: 2, heal_at_slot_level: { '2': '5 short rest dice' } },
      });
      const result = handle(action, makePlayerStats(), campaignName, null);
      expect(result.payload.slotLevel).toBe(2);
      expect(result.payload.diceCount).toBe(5);
    });

    // Class A flips (#1042): the OLD pins asserted `|| '2 short rest dice'` +
    // `parseInt(...) || 2` fabricating a 2-dice cap on corrupt faces (and the
    // old AV-Q1 leaked negatives into the modal's soft-locked roll button).
    // Missing table, missing row, unparseable, zero and negative text ALL
    // refuse LOUD with ZERO writes.
    it.each([
      ['heal_at_slot_level missing', { spell: {} }],
      ['slot level has no row', { spell: { heal_at_slot_level: { '2': '2 short rest dice' } }, metaCtx: { slotLevel: 9 } }],
      ['unparseable text', { spell: { heal_at_slot_level: { '2': 'no number here' } } }],
      ['negative text — the old AV-Q1 leak is unreachable', { spell: { heal_at_slot_level: { '2': '-1 short rest dice' } } }],
      ['zero text — the old AV-Q2 clamp-to-2 is gone', { spell: { heal_at_slot_level: { '2': '0 short rest dice' } } }],
    ])('Class A (#1042): refuses LOUD, no fabricated dice cap — %s', (_face, overrides) => {
      const result = handle(makeAction(overrides), makePlayerStats(), campaignName, null);
      expectLoudRefusal(result, 'dice cap');
      expect(errorSpy.mock.calls[0][0]).toContain('no usable dice row');
    });
  });

  // ── Modal payload structure ──────────────────────────────────

  describe('modal payload structure', () => {
    // Exact-result pin: modalName is the ArcaneVigor routing key, and the
    // payload carries exactly the seven keys ArcaneVigorModal consumes, with
    // playerName/campaignName passthrough and a SILENT console.
    it('returns the ArcaneVigor modal with exactly the seven keys ArcaneVigorModal consumes', () => {
      const result = handle(makeAction(), makePlayerStats({ name: 'Eldara' }), 'MyCampaign', null);
      expect(result).toEqual({
        type: 'modal',
        modalName: 'ArcaneVigor',
        payload: {
          hitDieSize: 8,
          spellcastingAbility: 'INT',
          spellcastingAbilityModifier: 3,
          diceCount: 2,
          slotLevel: 2,
          playerName: 'Eldara',
          campaignName: 'MyCampaign',
        },
      });
      expect(errorSpy).not.toHaveBeenCalled();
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
});