// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:29:59
// shieldBash step lane map (owner cites):
//  - THIS file owns src/services/combat/steps/features/shieldBash.js:
//    condition gate (FT-103), handler gate table, save-DC resolution
//    (data-driven saveDcExpression + authors-nothing fallback, ruling 13b),
//    STR save prompt + exact modal build,
//    Push/Prone/skip effects, oncePerTurn latch stamp via the canonical
//    markOncePerTurn writer (FT-074, #478 latch family),
//    restoreBaseAttackAfterBash (FT-082).
//  - Rider dispatch → attackRiderHandler*.test.js · Modal UI →
//    modals/ShieldBashChoiceModal.test.jsx · Resume lane →
//    useAttackDamageResolution.shieldBashResume.test.js · mastery push →
//    weaponMasteryHandler.push.test.js · gladiator DC →
//    gladiator-shield-bash-dc-success.test.js.
// Old→new: 33 duplicated-setup tests → behavior tables; every former leg
// kept (each reaches a distinct source branch), modal/log/latch assertions
// tightened from toContain fragments to exact full objects. 2026-11-28 pass:
// success-path outcome row folded into the success test's full-literal pins,
// outcome table shed to the lone zero-bonus `1d20` formula branch, and the
// two dismiss legs merged into one promptId-keyed scenario. 2026-12-18 pass
// (ruling 13b): the dead buildSaveDc(.automation) branch pins replaced — the
// collector never emitted an .automation sub-object, so the helpers carry the
// ACTUAL collector shape (flat row + saveDcExpression) and the DC resolves
// through the REAL expression engine (no mock — end-to-end). 2026-12-25 pass
// (minimum-count audit): dropped the dead step-name pin (no name-based
// consumer exists — the export binding fails at import on rename), merged the
// two single-style saveDcExpression legs into one parameterized table, shed
// the redundant happy-path fallback row (the malformed-expression test pins
// the same fallback computation with real values), and folded the
// oracle-consult pins (undefined-roster degrade + not-consulted Push/skip
// legs) into their owning tests. 2026-12-27 pass (#478 latch family): the
// divergent direct setRuntimeValue latch in applyShieldBashEffect converted
// to the fleet-standard markOncePerTurn writer — mock moved to the family
// passthrough-spy idiom, fleet call pins added on both burn faces, end-to-end
// store-write pins kept (re-arm lifecycle verified identical).

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks (all 8 are imported by shieldBash.js — verified, no dead mocks) ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/core/attackCalc.js', () => ({
  parseMagicItemName: vi.fn((name) => ({ baseName: name, magicBonus: 0 })),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
  logSaveDismissed: vi.fn(() => Promise.resolve()),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so the
// commit face can pin call args + burn count WITHOUT replacing the real latch —
// the passthrough keeps the end-to-end store-write pins intact (the real writer
// runs against the mocked useRuntimeState/damageUtils).
vi.mock('../../../automation/common/oncePerTurn.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    checkOncePerTurnWithSkip: vi.fn(),
    markOncePerTurn: vi.fn(actual.markOncePerTurn),
  };
});

vi.mock('../../../../services/combat/conditions/conditionSaveService.js', () => ({
  addCondition: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

// fixpass#1075 — Ruling #34(i) condition-immunity oracle mocked wholesale
// (#1048/#1056/#1064/#1073 idiom): this lane owns the step's CONSULTATION of
// the Prone-leg immunity gate, not the oracle's faces (charmImmunity.test.js
// owns those). importOriginal-spread keeps every other export real; the false
// default keeps every pre-existing pin byte-identical (those pins thread no
// roster, and the real oracle's roster-miss law is false anyway).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Imports ──────────────────────────────────────────────────────

import { shieldBash, applyShieldBashEffect, restoreBaseAttackAfterBash } from './shieldBash.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { parseMagicItemName } from '../../../rules/core/attackCalc.js';
import { addEntry } from '../../../ui/logService.js';
import { createSaveListener, logSaveDismissed } from '../../../automation/common/savePrompt.js';
import { checkOncePerTurnWithSkip, markOncePerTurn } from '../../../automation/common/oncePerTurn.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// ── Helpers ──────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const PREV_DATA = { formula: '1d8+3' };
const LAST_ATTACK = { attackName: 'Longsword', hit: true, attackerName: 'Fighter1', weaponType: 'melee', targetName: 'Goblin1' };
const BASE_ATTACK = { attackName: 'Scimitar', hit: true, damageType: 'Slashing', attackerName: 'Fighter1', targetName: 'Zombie 1' };

// The ACTUAL collector shape (automationInfoBuilder attack_rider output):
// flat fields, NO .automation sub-object — the DC rides the row's own
// saveDcExpression (the 2024 Shield Master row authors exactly this
// expression), evaluated through the real expression engine.
function oldPassive(options = {}) {
  return {
    type: 'attack_rider',
    trigger: 'melee_hit_with_shield_equipped',
    options: ['push', 'prone'],
    saveDcExpression: '8 + STR modifier + proficiency_bonus',
    ...options,
  };
}

function newPassive(options = {}) {
  return {
    type: 'attack_rider',
    effect: 'push_or_prone',
    oncePerTurn: true,
    saveDcExpression: '8 + STR modifier + proficiency_bonus',
    ...options,
  };
}

function makeCtx(passives = [oldPassive()], playerStatsOverrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats: {
      name: 'Fighter1',
      // STR +6 (22-23) + PB +3 (levels 5-8): the row's
      // '8 + STR modifier + proficiency_bonus' evaluates to 17 — the DC the
      // save-prompt-flow pins below expect.
      abilities: [{ name: 'Strength', bonus: 6 }],
      proficiency: 3,
      automation: { passives },
      inventory: { equipped: ['Shield'] },
      equipment: [{ name: 'Shield', armor_category: 'Shield' }],
      ...playerStatsOverrides,
    },
  };
}

// Campaign/character-faithful store stub: any read off the correct lane
// returns a loud decoy so a wrong-campaign/character read fails assertions.
function stubStore(map = {}) {
  getRuntimeValue.mockImplementation((character, key, campaign) => {
    if (campaign && campaign !== CAMPAIGN) return { attackName: 'DECOY-WRONG-CAMPAIGN' };
    return map[`${character}.${key}`] ?? null;
  });
}

function withoutTimestamp(entry) {
  const { timestamp, ...rest } = entry;
  expect(typeof timestamp).toBe('number');
  return rest;
}

// Flush the handler's pre-await store reads (microtasks only — no timers)
// so the save-dismissed listener is attached before a sweep.
async function flushMicrotasks() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

beforeEach(() => {
  vi.clearAllMocks();
  parseMagicItemName.mockImplementation((name) => ({ baseName: name, magicBonus: 0 }));
  isWithinRange.mockResolvedValue(true);
  checkOncePerTurnWithSkip.mockResolvedValue(null);
  isConditionImmune2024.mockResolvedValue(false);
  getRuntimeValue.mockReturnValue(null);
  getCombatContext.mockResolvedValue({ round: 3, activeCreatureName: 'StaleMirrorName' });
});

// ── Tests ────────────────────────────────────────────────────────

describe('shieldBash', () => {
  describe('condition (FT-103: rides the Attack action, never a reaction)', () => {
    it.each([
      ['passives present, not an opportunity attack', { automation: { passives: [oldPassive()] } }, undefined, true],
      ['automation without passives', { automation: {} }, undefined, false],
      ['no automation at all', {}, undefined, false],
      ['opportunity attack', { automation: { passives: [oldPassive()] } }, true, false],
    ])('%s → %s', (_label, playerStats, isOpportunityAttack, expected) => {
      const ctx = { campaignName: CAMPAIGN, playerStats, ...(isOpportunityAttack ? { isOpportunityAttack } : {}) };
      expect(shieldBash.condition(ctx)).toBe(expected);
    });

    it('throws TypeError honestly when playerStats is null', () => {
      expect(() => shieldBash.condition({ campaignName: CAMPAIGN, playerStats: null })).toThrow(TypeError);
    });
  });

  describe('handler — no matching passive', () => {
    it.each([
      ['no passives', []],
      ['rider with unrelated effect', [{ type: 'attack_rider', effect: 'other' }]],
      ['old-style trigger with empty options', [{ type: 'attack_rider', trigger: 'melee_hit_with_shield_equipped', options: [] }]],
      ['new-style effect without oncePerTurn', [{ type: 'attack_rider', effect: 'push_or_prone' }]],
    ])('%s → null, bails before any store read', async (_label, passives) => {
      const ctx = makeCtx(passives);
      expect(await shieldBash.handler(ctx, PREV_DATA)).toBeNull();
      expect(getRuntimeValue).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('handler — gates return { data: prevData } with zero writes', () => {
    it.each([
      ['lastAttack is null', { lastAttack: null }],
      ['lastAttack missed', { lastAttack: { ...LAST_ATTACK, hit: false } }],
      ['attacker is not the player', { lastAttack: { ...LAST_ATTACK, attackerName: 'Goblin1' } }],
      ['ranged attack', { lastAttack: { ...LAST_ATTACK, weaponType: 'ranged' } }],
      ['target missing', { lastAttack: { ...LAST_ATTACK, targetName: undefined } }],
      ['target beyond 5 ft (FT-074)', { lastAttack: { ...LAST_ATTACK }, within: false }],
      ['no shield equipped', { noShield: true }],
      ['once-per-turn skip, armor_category shield', { skip: true }],
      ['once-per-turn skip, equipment_category shield', { skip: true, shieldByEquipmentCategory: true }],
    ])('%s', async (_label, cfg) => {
      stubStore({ 'campaign.lastAttack': cfg.lastAttack !== undefined ? cfg.lastAttack : { ...LAST_ATTACK } });
      if (cfg.within === false) isWithinRange.mockResolvedValue(false);
      if (cfg.skip) checkOncePerTurnWithSkip.mockResolvedValue({ type: 'popup' });
      const la = cfg.lastAttack !== undefined ? cfg.lastAttack : LAST_ATTACK;
      const reachesRange = !!(la && la.hit && la.attackerName === 'Fighter1' && la.weaponType === 'melee' && la.targetName);
      const overrides = cfg.noShield
        ? { inventory: { equipped: ['Longsword'] }, equipment: [{ name: 'Longsword', armor_category: 'Heavy', equipment_category: 'Weapon' }] }
        : cfg.shieldByEquipmentCategory
          ? { inventory: { equipped: ['Tower Shield'] }, equipment: [{ name: 'Tower Shield', equipment_category: 'Shield' }] }
          : {};
      const ctx = makeCtx([oldPassive()], overrides);

      expect(await shieldBash.handler(ctx, PREV_DATA)).toEqual({ data: PREV_DATA });

      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      // branch-reach pins: gate ordering must be observed, not assumed
      if (reachesRange) expect(isWithinRange).toHaveBeenCalledWith('Fighter1', LAST_ATTACK.targetName, 5);
      else expect(isWithinRange).not.toHaveBeenCalled();
      if (cfg.noShield) expect(checkOncePerTurnWithSkip).not.toHaveBeenCalled();
      if (cfg.skip) expect(checkOncePerTurnWithSkip).toHaveBeenCalledWith('Shield Bash', '_Shield_Bash_usedRound', '_Shield_Bash_skippedRound', ctx.playerStats, CAMPAIGN);
    });
  });

  describe('save DC resolution (data-driven saveDcExpression, ruling 13b)', () => {
    // The collector's flat attack_rider row carries the row's own
    // saveDcExpression (attack.js passthrough); the resolver evaluates it
    // through the REAL expression engine (automationExpressions is NOT
    // mocked — end-to-end). The former buildSaveDc(.automation) branch is
    // gone: the collector never emitted an .automation sub-object, so it was
    // unreachable from collected data.

    it('new-style passive wins when both styles exist; its saveDcExpression drives the DC', async () => {
      // byte-source-swap: distinguishable expressions prove WHICH passive was
      // consulted — the old-style row would give 8+6+3=17, the new-style
      // '10 + DEX modifier' gives 10+3=13.
      stubStore({ 'campaign.lastAttack': { ...LAST_ATTACK } });
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 5, roll: 5, saveBonus: 0 }) });
      const ctx = makeCtx(
        [oldPassive({ saveDcExpression: '8 + STR modifier + proficiency_bonus' }),
         newPassive({ saveDcExpression: '10 + DEX modifier' })],
        { abilities: [{ name: 'Strength', bonus: 6 }, { name: 'Dexterity', bonus: 3 }], proficiency: 3 },
      );

      const result = await shieldBash.handler(ctx, PREV_DATA);

      expect(result.modal.props.saveDc).toBe(13);
    });

    // Single-style rows: the resolver consults the old-style (trigger) row
    // when no new-style row exists. The '9 + …' row discriminates the
    // data-driven path from the retired hardcoded 8+STR+PB: a silent hardcode
    // revert would give 17 where the row authors 18. The '8 + …' row is the
    // REAL 2024 Shield Master expression — its result must equal the
    // rules-correct DC (row text: "DC 8 plus your Strength modifier and
    // Proficiency Bonus"; STR +6 + PB +3 → 17).
    it.each([
      ['8 + STR modifier + proficiency_bonus', 17, 'real 2024 row — rules-correct 8+STR+PB'],
      ['9 + STR modifier + proficiency_bonus', 18, 'distinguishable — a hardcode revert would give 17'],
    ])('old-style-only row expression "%s" → saveDc %d (%s)', async (saveDcExpression, expectedDc) => {
      stubStore({ 'campaign.lastAttack': { ...LAST_ATTACK } });
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 5, roll: 5, saveBonus: 0 }) });
      const ctx = makeCtx([oldPassive({ saveDcExpression })]);

      await shieldBash.handler(ctx, PREV_DATA);

      expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ saveDc: expectedDc }));
    });

    it('a malformed saveDcExpression logs loudly and falls to the rules-correct family default', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      stubStore({ 'campaign.lastAttack': { ...LAST_ATTACK } });
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 5, roll: 5, saveBonus: 0 }) });
      const ctx = makeCtx([oldPassive({ saveDcExpression: 'not an expression' })]);

      await shieldBash.handler(ctx, PREV_DATA);

      expect(errSpy).toHaveBeenCalled();
      expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ saveDc: 17 }));
      errSpy.mockRestore();
    });

    // No-fallback law (charter Class A — PB-tail class-feature-DC family):
    // rows carrying NO saveDcExpression fall to the 8+STR+PB family default —
    // but a corrupt/missing character row NEVER fabricates a lower DC. The
    // retired `?.bonus || 0` / `proficiency || 0` tails laundered a missing STR
    // bonus to 0 / missing-or-zero PB to 0; the old pins asserted those
    // fabricated DCs (10/12) reaching the save prompt — STRUCK here, flipped
    // to the loud refusal (the sibling lane's census:
    // attackRiderHandler.save-flow.test.js). The resolver validates STR bonus
    // (Number.isFinite — 0/negative are rules-true) + proficiency
    // (Number.isInteger, > 0 — PB derives from level, +2..+6) → loud
    // console.error + null → the handler refuses with this module's own gate
    // idiom ({ data: prevData }) BEFORE the FT-082 stash, the save prompt, or
    // any log row. ZERO writes, NO refusal-log row (W13-A console-only — a
    // corrupt character row is NOT a feature-refusal row). The happy-path
    // arithmetic (real ability values → 17) stays pinned by the
    // malformed-expression test above; the healthy data-driven rows (13/17/18)
    // are byte-unchanged.
    it.each([
      ['STR missing refuses instead of laundering to DC 10', [{ name: 'Dexterity', bonus: 3 }], 2],
      ['non-finite STR bonus refuses', [{ name: 'Strength', bonus: 'two' }], 3],
      ['missing proficiency refuses', [{ name: 'Strength', bonus: 4 }], undefined],
      ['zero proficiency refuses', [{ name: 'Strength', bonus: 4 }], 0],
      ['non-integer proficiency refuses', [{ name: 'Strength', bonus: 4 }], 2.5],
    ])('authors-nothing fallback corrupt row: %s', async (_label, abilities, proficiency) => {
      stubStore({ 'campaign.lastAttack': { ...LAST_ATTACK } });
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 5, roll: 5, saveBonus: 0 }) });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const ctx = makeCtx(
        [{ type: 'attack_rider', trigger: 'melee_hit_with_shield_equipped', options: ['push'] }],
        { abilities, proficiency },
      );

      try {
        const result = await shieldBash.handler(ctx, PREV_DATA);

        // The handler's own gate idiom — degrade, never fabricate.
        expect(result).toEqual({ data: PREV_DATA });
        expect(errSpy).toHaveBeenCalledWith(
          '[shieldBash] Refusing Shield Bash save DC — Strength bonus or proficiency missing/corrupt (corrupt character row; never fabricate):',
          'Fighter1',
          expect.any(Object),
        );
        // Zero writes: no FT-082 stash, no save prompt, no log rows.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('save prompt flow', () => {
    it('failed save → exact stash, exact prompt, exact log, exact full modal result', async () => {
      const target = 'Ogrillion';
      const lastAttack = { ...LAST_ATTACK, targetName: target };
      stubStore({ 'campaign.lastAttack': lastAttack });
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 8, roll: 6, saveBonus: 2 }) });
      const ctx = makeCtx();

      const result = await shieldBash.handler(ctx, PREV_DATA);

      // FT-082: base attack stashed verbatim BEFORE the save prompt
      expect(setRuntimeValue).toHaveBeenCalledWith('Fighter1', '_shieldBashBaseAttack', lastAttack, CAMPAIGN);
      expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, {
        targetName: target, attackerName: 'Fighter1', saveType: 'STR', saveDc: 17, dcSuccess: false, sourceName: 'Shield Bash',
      });
      expect(withoutTimestamp(addEntry.mock.calls[0][1])).toEqual({
        type: 'roll', name: 'Shield Bash', characterName: 'Fighter1', rollType: 'save-damage',
        targetName: target, saveDc: 17, saveType: 'STR',
        description: `Shield Bash: ${target} must make a STR saving throw (DC 17).`,
      });
      expect(withoutTimestamp(addEntry.mock.calls[1][1])).toEqual({
        type: 'roll', name: 'Shield Bash', characterName: 'Fighter1', rollType: 'save-damage',
        targetName: target, saveDc: 17, saveType: 'STR', saveResult: 'failure',
        total: 8, rolls: [6], bonus: 2, formula: '1d20+2',
        description: `${target} failed the STR save (DC 17). Choose an effect.`,
      });
      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(result).toEqual({
        modal: {
          type: 'shieldBash',
          props: {
            action: {
              name: 'Shield Bash',
              options: [
                { name: 'Push', effect: 'push', value: 5 },
                { name: 'Prone', effect: 'prone' },
              ],
            },
            playerStats: ctx.playerStats,
            campaignName: CAMPAIGN,
            targetName: target,
            saveDc: 17,
          },
        },
        data: PREV_DATA,
      });
      expect(result.modal.props.playerStats).toBe(ctx.playerStats);
    });

    it('successful save → { data: prevData }, exact outcome row, FT-082 restore sequence (stash, restore, clear)', async () => {
      const lastAttack = { ...LAST_ATTACK };
      // model the stash write having landed: same reference under the stash key
      stubStore({ 'campaign.lastAttack': lastAttack, 'Fighter1._shieldBashBaseAttack': lastAttack });
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: true, total: 18, roll: 13, saveBonus: 5 }) });
      const ctx = makeCtx();

      const result = await shieldBash.handler(ctx, PREV_DATA);

      expect(result).toEqual({ data: PREV_DATA });
      expect(withoutTimestamp(addEntry.mock.calls[1][1])).toEqual({
        type: 'roll', name: 'Shield Bash', characterName: 'Fighter1', rollType: 'save-damage',
        targetName: 'Goblin1', saveDc: 17, saveType: 'STR', saveResult: 'success',
        total: 18, rolls: [13], bonus: 5, formula: '1d20+5',
        description: 'Goblin1 succeeded the STR save (DC 17).',
      });
      // Arm row + outcome row only — a save that succeeds never logs an
      // effect claim or a refusal.
      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(setRuntimeValue.mock.calls).toEqual([
        ['Fighter1', '_shieldBashBaseAttack', lastAttack, CAMPAIGN],
        ['campaign', 'lastAttack', lastAttack, CAMPAIGN],
        ['Fighter1', '_shieldBashBaseAttack', null, CAMPAIGN],
      ]);
    });

    it('outcome log — zero save bonus: formula is bare "1d20" (no +0 suffix)', async () => {
      stubStore({ 'campaign.lastAttack': { ...LAST_ATTACK } });
      createSaveListener.mockReturnValue({ promise: Promise.resolve({ success: false, total: 13, roll: 13, saveBonus: 0 }) });

      await shieldBash.handler(makeCtx(), PREV_DATA);

      const outcomeRow = addEntry.mock.calls[1][1];
      expect(outcomeRow.formula).toBe('1d20');
      expect(outcomeRow.bonus).toBe(0);
    });
  });

  // bug-sheet-attack-shield-bash-rider-drops-weapon-damage (abandon leg): a
  // Dismiss on the un-rolled prompt NEVER resolves the listener promise
  // (savePrompt dismiss doctrine). Bare-awaited, it used to park the rider
  // chain forever — now the handler races `save-dismissed` and closes
  // honestly: skip the push/prone rider, restore the FT-082 stash, log the
  // refusal through the shared seam, continue the pipeline.
  describe('save dismissed (abandon leg)', () => {
    it('dismissal is promptId-keyed: a foreign promptId leaves the bash armed; the real Dismiss restores the FT-082 stash, logs the refusal, and never opens the chooser', async () => {
      const lastAttack = { ...LAST_ATTACK };
      stubStore({ 'campaign.lastAttack': lastAttack, 'Fighter1._shieldBashBaseAttack': lastAttack });
      createSaveListener.mockReturnValue({ promptId: 'prompt-1', promise: new Promise(() => {}) });
      const ctx = makeCtx();

      const pending = shieldBash.handler(ctx, PREV_DATA);
      await flushMicrotasks();

      // A dismissal for a DIFFERENT prompt must not falsely resolve this one.
      window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId: 'other-prompt' } }));
      let settled = false;
      pending.then(() => { settled = true; });
      await flushMicrotasks();
      expect(settled).toBe(false);

      // The real dismissal closes it honestly.
      window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId: 'prompt-1' } }));
      expect(await pending).toEqual({ data: PREV_DATA });

      // Same 3-write restore sequence as the save-SUCCESS lane.
      expect(setRuntimeValue.mock.calls).toEqual([
        ['Fighter1', '_shieldBashBaseAttack', lastAttack, CAMPAIGN],
        ['campaign', 'lastAttack', lastAttack, CAMPAIGN],
        ['Fighter1', '_shieldBashBaseAttack', null, CAMPAIGN],
      ]);
      expect(logSaveDismissed).toHaveBeenCalledWith(CAMPAIGN, {
        casterName: 'Fighter1', abilityName: 'Shield Bash', targetName: 'Goblin1',
        saveDc: 17, saveType: 'STR', logPrefix: '[shieldBash]',
      });
      // Only the arm row logs — an un-rolled save must never stamp a
      // save-outcome row or open the Push/Prone chooser.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(withoutTimestamp(addEntry.mock.calls[0][1]).description)
        .toBe('Shield Bash: Goblin1 must make a STR saving throw (DC 17).');
    });
  });
});

// FT-082 collateral: the bash save resolution clobbers campaign lastAttack;
// the base weapon attack must be restored so Slasher Hamstring gating works
// on shield holders within the same turn.
describe('restoreBaseAttackAfterBash (FT-082 collateral)', () => {
  it.each([
    ['valid base attack → restore then clear', BASE_ATTACK, [
      ['campaign', 'lastAttack', BASE_ATTACK],
      ['Fighter1', '_shieldBashBaseAttack', null],
    ]],
    ['bash save record → clear only, never restored', { ...BASE_ATTACK, attackName: 'Shield Bash' }, [
      ['Fighter1', '_shieldBashBaseAttack', null],
    ]],
    ['nothing stashed → zero writes', null, []],
    ['array junk → zero writes', [{ junk: true }], []],
    ['object without attackName → zero writes', { hit: true }, []],
  ])('%s', async (_label, stash, expectedWrites) => {
    getRuntimeValue.mockImplementation((character, key, campaign) => {
      if (campaign !== CAMPAIGN || character !== 'Fighter1') return { attackName: 'DECOY-WRONG-LANE' };
      return key === '_shieldBashBaseAttack' ? stash : null;
    });

    await restoreBaseAttackAfterBash({ name: 'Fighter1' }, CAMPAIGN);

    expect(setRuntimeValue.mock.calls).toEqual(expectedWrites.map(([c, k, v]) => [c, k, v, CAMPAIGN]));
  });
});

describe('applyShieldBashEffect', () => {
  const basePlayerStats = { name: 'Fighter1' };

  function setup(chosenOption, { targetEffects = [], stash = BASE_ATTACK, cs = { round: 7, activeCreatureName: 'StaleMirrorName' }, saveDc = 15, targetName = 'Goblin1', action = { automation: { keep: 'me' } }, characters } = {}) {
    stubStore({ 'campaign.targetEffects': targetEffects, 'Fighter1._shieldBashBaseAttack': stash });
    getCombatContext.mockResolvedValue(cs);
    return applyShieldBashEffect({ action, playerStats: basePlayerStats, campaignName: CAMPAIGN, targetName, chosenOption, saveDc, characters });
  }

  it('skip → null, FT-082 restore still runs, no effects/latch, exact log', async () => {
    const result = await setup('skip');

    expect(result).toBeNull();
    expect(setRuntimeValue.mock.calls).toEqual([
      ['campaign', 'lastAttack', BASE_ATTACK, CAMPAIGN],
      ['Fighter1', '_shieldBashBaseAttack', null, CAMPAIGN],
    ]);
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(addCondition).not.toHaveBeenCalled();
    // skip = "use not consumed" — the canonical latch writer never burns.
    expect(markOncePerTurn).not.toHaveBeenCalled();
    // skip imposes no condition — the Prone-immunity oracle is not consulted
    expect(isConditionImmune2024).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use', characterName: 'Fighter1', abilityName: 'Shield Bash',
      description: 'Shield Bash: skipped (no effect, use not consumed).',
    });
  });

  it('Push → exact te append, latch stamped round 7 with holder name, exact log + popup', async () => {
    const existing = { target: 'Other', effect: 'blessing' };
    const action = { automation: { keep: 'me' } };
    const result = await setup('Push', { targetEffects: [existing], action });

    const teWrite = setRuntimeValue.mock.calls.find(([c, k]) => c === 'campaign' && k === 'targetEffects');
    expect(teWrite).toEqual(['campaign', 'targetEffects', [
      existing,
      { target: 'Goblin1', source: 'Shield Bash', option: 'Push', effect: 'push', value: 5, duration: 'instant' },
    ], CAMPAIGN]);
    expect(teWrite[2][0]).toBe(existing); // existing entries kept by reference, appended not merged
    // Push imposes no condition — the Prone-immunity oracle is not consulted
    expect(isConditionImmune2024).not.toHaveBeenCalled();
    // FT-074: latch owner is the holder, not the stale cs mirror
    expect(setRuntimeValue).toHaveBeenCalledWith('Fighter1', '_Shield_Bash_usedRound', { round: 7, activeCreature: 'Fighter1' }, CAMPAIGN);
    // Fleet-standard writer pin (#478): the canonical markOncePerTurn burn with
    // feature name + key + holder stats — exactly once.
    expect(markOncePerTurn).toHaveBeenCalledWith('Shield Bash', '_Shield_Bash_usedRound', basePlayerStats, CAMPAIGN);
    expect(markOncePerTurn).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use', characterName: 'Fighter1', abilityName: 'Shield Bash',
      description: 'Shield Bash used against Goblin1: pushed 5 ft.',
    });
    expect(result).toEqual({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Shield Bash', description: 'Shield Bash: Goblin1 pushed 5 ft.', automation: { keep: 'me' } },
    });
    expect(result.payload.automation).toBe(action.automation);
  });

  it('Prone → NO targetEffect row (the condition lane is the sole book-true expression), addCondition wired to the resolved combat context, latch + log + popup', async () => {
    const cs = { round: 7, activeCreatureName: 'StaleMirrorName' };
    const result = await setup('Prone', { targetName: 'Orc1', saveDc: 16, cs });

    // No roster threaded → the oracle is consulted with the undefined roster
    // and degrades honestly (false → the unchanged Prone writes below).
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Orc1' }, undefined, 'prone');

    // fixpass#1222 (S198 face (b)): the Prone leg writes NO targetEffect row.
    // The book's Prone option grants the Prone CONDITION (2024 PHB Shield
    // Master: "you either push the target 5 feet from you or cause it to have
    // the Prone condition (your choice)" — mutually exclusive with the Push
    // option), and the condition lane (addCondition + meta, pinned below) is
    // its sole book-true expression. The former prone_and_push te row was an
    // app-invented artifact: definition-less (the badge lane silently skips
    // unknown keys), consumer-less (its conditionEffects fold has zero
    // production readers), never expired (no seam reads its duration string),
    // and book-divergent (its name/value modeled a push the option never
    // grants). The save DC rides the condition meta instead.
    expect(setRuntimeValue.mock.calls.find(([c, k]) => c === 'campaign' && k === 'targetEffects')).toBeUndefined();
    expect(addCondition).toHaveBeenCalledTimes(1);
    expect(addCondition).toHaveBeenCalledWith({
      combatSummary: cs, creatureName: 'Orc1', conditionDef: { key: 'prone', label: 'Prone' },
      dc: 16, ability: 'STR', getRuntimeValue, setRuntimeValue, campaignName: CAMPAIGN, playerStats: basePlayerStats,
    });
    expect(setRuntimeValue).toHaveBeenCalledWith('Fighter1', '_Shield_Bash_usedRound', { round: 7, activeCreature: 'Fighter1' }, CAMPAIGN);
    // Fleet-standard writer pin (#478): the canonical markOncePerTurn burn —
    // exactly once on the Prone commit face too.
    expect(markOncePerTurn).toHaveBeenCalledWith('Shield Bash', '_Shield_Bash_usedRound', basePlayerStats, CAMPAIGN);
    expect(markOncePerTurn).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use', characterName: 'Fighter1', abilityName: 'Shield Bash',
      description: 'Shield Bash used against Orc1: target has Prone condition.',
    });
    expect(result.payload.description).toBe('Shield Bash: Orc1 has Prone condition.');
  });

  // fixpass#1075 — ruling #34(i) (2024 PHB p.28): the Prone leg is gated on the
  // condition-immunity oracle (the #1040/#1064/#1073 idiom). The #1037
  // auto-success face lands INSTEAD of the effect writes — all-or-nothing per
  // #34(iv).
  it('Prone vs a Prone-immune target → immune save_result row + popup, ZERO effect/condition/latch writes, FT-082 restore still runs', async () => {
    isConditionImmune2024.mockResolvedValue(true);
    const roster = [{ name: 'Orc1', rules: '2024', immunities: ['prone'] }];

    const result = await setup('Prone', { targetName: 'Orc1', saveDc: 16, characters: roster });

    // The oracle reads the target by name off the THREADED roster.
    expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Orc1' }, roster, 'prone');
    // The #1037 face: the immune save_result row names the condition + the DC.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(withoutTimestamp(addEntry.mock.calls[0][1])).toEqual({
      type: 'save_result', name: 'Shield Bash', characterName: 'Fighter1',
      targetName: 'Orc1', saveDc: 16, saveType: 'STR', success: true,
      description: 'Orc1 automatically succeeds on the save against Shield Bash (immune to the Prone condition).',
    });
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info', name: 'Shield Bash',
        description: 'Orc1 is immune to the Prone condition and automatically succeeds on the saving throw.',
        automation: { keep: 'me' },
      },
    });
    // All-or-nothing per #34(iv): no addCondition,
    // no "has Prone" ability_use row, no once-per-turn stamp — only the FT-082
    // collateral restore (the skip face's own two-write sequence; the exact
    // call list below also pins NO targetEffect write — the Prone leg writes
    // none at all since fixpass#1222 face (b)).
    expect(addCondition).not.toHaveBeenCalled();
    expect(setRuntimeValue.mock.calls).toEqual([
      ['campaign', 'lastAttack', BASE_ATTACK, CAMPAIGN],
      ['Fighter1', '_shieldBashBaseAttack', null, CAMPAIGN],
    ]);
    // The immune face returns before the combat-context read (skip face's law).
    expect(getCombatContext).not.toHaveBeenCalled();
    // All-or-nothing per #34(iv): nothing applied ⇒ the latch never burns.
    expect(markOncePerTurn).not.toHaveBeenCalled();
  });

  it('missing combat context → latch falls back to round 1, still stamped to holder', async () => {
    await setup('Push', { cs: null });

    expect(setRuntimeValue).toHaveBeenCalledWith('Fighter1', '_Shield_Bash_usedRound', { round: 1, activeCreature: 'Fighter1' }, CAMPAIGN);
  });
});
