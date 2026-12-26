// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-217 lane: owns attackRollBonuses.js buildWeaponHitBonusesStep's ROUND PLUMBING for
// the Lunar Form rider — the bug itself: the once-per-turn gate called getCurrentCombatRound()
// WITHOUT campaignName, combatData returned null, the round resolved to a permanently-stale
// constant 1, and the _Lunar_Form_usedRound stamp (written 1 forever) suppressed the
// 2d10 Radiant bonus for the rest of the page session. No sibling can catch this: every
// round in the automationBonuses fold is mocked to 1, so a stale-constant round is
// byte-identical there. This lane's falsifier is DISTINCT round bytes — round 2 vs the
// stale 1 — in fetch, gate-read, formula and stamp call bytes.
//
// combatData mock-path note: attackRollBonuses.js imports '../../../encounters/combatData.js'
// = src/encounters/combatData.js, a shim `export * from '../services/encounters/combatData.js'`.
// The mock below targets the REAL module (src/services/encounters/) directly; it reaches the
// step through the shim's live binding.
//
// steps/ rider-family split (#1022/#1023 cites): weaponHitBonuses generic guards
// (oncePerTurn same-round skip, uses-depleted, option-skip, upgraded-suppress, ' or ' modal,
// usedRound stamp, both-trigger acceptance, condition) are CANON in
// attackRollDamageSteps-automationBonuses.test.js on steps[11] (:467-540) — never re-driven
// here (#936). Positive-option apply legs are CANON in
// attackRollDamageSteps-weaponHitBonuses.test.js. Spell-attack discriminator is CANON in
// attackRollBonuses-spellDiscriminator.test.js. brutalStrike application #1022; celestial
// resolve-first #1023. This file's unique lane = the round-re-arm falsifier (the only lane
// in the family with storedRound !== round) + the exact-byte application leg of the REAL
// Lunar Form rider + disk data lock of its classes.json authoring.
//
// Applied recs: toContain→exact bytes (#995); full-acc pins hand-derived, never a loop
// oracle (#829/#710); collaborator call-bytes exact once (#786); RNG stubbed exact,
// range-only banned (#973/#872); no wall-clock, no timers (#app); negative-pinned absence
// of te/log/modal where by-design; honest titles (#910); this step never logs (weapon
// riders' log lane is elsewhere) — negative-pinned in t1. CANON strict fakes (#2205,
// mirroring the cla048 lane): getRuntimeValue/setRuntimeValue/getCurrentCombatRound are
// stateful keyed fakes that THROW on unknown owner/key/campaign — a stray targetEffects,
// clock, or sibling-rider write detonates the handler call itself, replacing filter-style
// negatives. Arity verified against the real signatures: setRuntimeValue is (owner,key,
// value,campaign) (:78) so writes are campaign-policed; getRuntimeValue is (owner,key)
// only (:63) — the step's 3rd campaignName arg (:304/:311) is silently ignored by
// production, so reads police owner/key and the call bytes pin all three observed args
// as documentation of that quirk. Never-called collaborators (evaluateAutoExpression,
// getActiveBuffs, resolveDiceExpression) are throw-on-call fakes: any drift of this
// pure-dice rider into token/buff/expression lanes dies loudly.
//
// old->new map: old t1 (campaignName call-bytes alone) folded into t1; old t2 (first-hit
// apply+stamp, toBe formula) → t1 strengthened to exact acc + single-stamp pins; old t3
// (re-arm, toContain) → t2 strengthened to exact acc; old t4 (same-round suppress) →
// dropped, folded into attackRollDamageSteps-automationBonuses.test.js
// 'skips oncePerTurn when already used' (same weaponHitBonusSpent guard, :501).
// This pass: loose null-returning mocks → strict keyed fakes; t1 now pins BOTH gate reads
// in order (the upgrades-keyed option read at :304 was previously unpoliced); the fixture
// gained the disk row's upgrades/casting_time bytes it had been omitting; the disk-lock
// test gained a fixture↔disk weld so the application lane cannot silently test a row the
// disk no longer carries. Test count unchanged: 3.
// Re-maintain audit 2026-12-25: all three tests re-verified against the live
// source (weaponHitBonusSpent :489, consumeWeaponHitUses :518, applyWeaponHitBonus
// :575) and siblings (attackRollDamageSteps-automationBonuses.test.js owns the
// generic oncePerTurn guards; no sibling pins the Lunar Form disk bytes — the
// data-lock and both round-plumbing legs are unique here). No changes: KEEP all 3.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildWeaponHitBonusesStep } from './attackRollBonuses.js';

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));
vi.mock('../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => {
        throw new Error('weaponHitBonuses lane must not evaluate auto-expressions — dice-only rider');
    }),
}));
vi.mock('../../automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(() => {
        throw new Error('weaponHitBonuses lane must not read buffs — buff riders are sibling-owned');
    }),
}));
vi.mock('../automation/automationExpressions.js', () => ({
    resolveDiceExpression: vi.fn(() => {
        throw new Error('weaponHitBonuses lane passes raw damageExpression to rollExpression — no token resolution');
    }),
}));
vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve({})),
}));

import { rollExpression } from '../../dice/diceRoller.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const OWNER = 'Wild_Sage_Druid';
const CAMPAIGN = 'test-campaign';

// The real Lunar Form rider (Moon Druid lv14, 2024) — the loader-stamped name plus the
// disk row verbatim; the data-lock below welds these bytes to classes.json. 2d10
// [radiant] is distinguishable from the 1d4-1 weapon base, so selection bytes are
// unambiguous (#1022 lesson). upgrades must stay: it shifts the option-key read bytes
// (weaponHitChoiceSkips keys on `upgrades || name`) AND seeds the upgraded-suppress set
// with 'Improved Circle Forms' — a rider named 'Lunar Form' survives that filter.
const lunarBonus = {
    name: 'Lunar Form',
    type: 'damage_bonus',
    trigger: 'weapon_or_beast_form_attack_hit',
    damageExpression: '2d10',
    damageType: 'Radiant',
    oncePerTurn: true,
    upgrades: 'Improved Circle Forms',
    casting_time: 'passive',
};

// The ONLY store keys this step's whb path may touch: the option read (weaponHitChoiceSkips,
// attackRollBonuses.js:304, keys on upgrades||name and fires even option-free) and the
// oncePerTurn latch read/stamp (:311/:321). Anything else — targetEffects, clocks, other
// riders' keys — throws.
const STORE_KEYS = ['_Improved_Circle_Forms_option', '_Lunar_Form_usedRound'];

let store;   // key → value; re-initialized every beforeEach (leak-free)
let round;   // the round the seam mock serves

function makeCtx(overrides = {}) {
    return {
        campaignName: CAMPAIGN,
        playerStats: {
            name: OWNER,
            automation: { actions: [lunarBonus], passives: [] },
        },
        formula: '1d4-1',
        total: 0,
        rolls: [1],
        ...overrides,
    };
}

describe('CLA-217: weaponHitBonuses round plumbing for Lunar Form', () => {
    let step;

    beforeEach(() => {
        vi.clearAllMocks();
        store = Object.create(null);
        round = 2;
        step = buildWeaponHitBonusesStep();

        // Strict, stateful, keyed fakes (#2205). Dice: only this lane's '2d10' is
        // rollable; any other expression means the rider drifted — detonate.
        rollExpression.mockImplementation((expr) => {
            if (expr !== '2d10') {
                throw new Error(`lunar lane must roll only '2d10', got "${expr}" — other dice are sibling-owned`);
            }
            return { total: 14, rolls: [6, 8], modifier: 0 };
        });
        // Real getRuntimeValue arity is (owner, key) — the step's 3rd campaignName
        // arg is ignored by production, so reads police owner/key only.
        getRuntimeValue.mockImplementation((owner, key) => {
            if (owner !== OWNER) throw new Error(`lunar lane read runtime store for unknown owner "${owner}"`);
            if (!STORE_KEYS.includes(key)) throw new Error(`lunar lane must not read key "${key}" — only Lunar Form whb keys exist here`);
            return key in store ? store[key] : null;
        });
        // Real setRuntimeValue arity is (owner, key, value, campaign) — writes are
        // campaign-policed; a stray write detonates the handler itself.
        setRuntimeValue.mockImplementation((owner, key, value, campaign) => {
            if (owner !== OWNER) throw new Error(`lunar lane stamped unknown owner "${owner}"`);
            if (!STORE_KEYS.includes(key)) throw new Error(`lunar lane stamped unknown key "${key}" — no targetEffects/clock writes in this lane`);
            if (campaign !== CAMPAIGN) throw new Error(`lunar lane stamped campaign "${campaign}" — expected "${CAMPAIGN}"`);
            store[key] = value;
        });
        getCurrentCombatRound.mockImplementation((campaign) => {
            if (campaign !== CAMPAIGN) throw new Error(`lunar lane read round for campaign "${campaign}"`);
            return round;
        });
    });

    it('fresh turn, round 2: rolls 2d10 once, appends exact bytes, fetches and stamps round 2 campaign-scoped — no modal, no log', async () => {
        const result = await step.handler(makeCtx());

        // Round fetched WITH campaignName exactly once — the CLA-217 crux (no-arg call
        // resolved to stale constant 1).
        expect(getCurrentCombatRound).toHaveBeenCalledTimes(1);
        expect(getCurrentCombatRound).toHaveBeenCalledWith(CAMPAIGN);

        // Both gate reads, in order, exact bytes. The 3rd arg on these reads is passed
        // by the step but ignored by the real 2-param getRuntimeValue (quirk pinned as
        // observed bytes, not as campaign isolation).
        expect(getRuntimeValue).toHaveBeenCalledTimes(2);
        expect(getRuntimeValue).toHaveBeenNthCalledWith(1, OWNER, '_Improved_Circle_Forms_option', CAMPAIGN);
        expect(getRuntimeValue).toHaveBeenNthCalledWith(2, OWNER, '_Lunar_Form_usedRound', CAMPAIGN);

        // Dice consulted exactly once, exact expression byte; hand-derived acc (#829):
        // '1d4-1' + ' + 2d10 [radiant]', stubbed roll 14 → total 14, rolls [1]+[6,8].
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(rollExpression).toHaveBeenCalledWith('2d10');
        expect(result.data).toEqual({
            formula: '1d4-1 + 2d10 [radiant]',
            total: 14,
            rolls: [1, 6, 8],
        });
        expect(result.modal).toBeUndefined();

        // Single sticky write: the ACTUAL round (2), not the stale constant — pre-fix
        // this stamped 1 forever. Campaign-scoped 4-arg bytes; the stateful store ends
        // holding exactly { usedRound: 2 } (the strict fake threw on any other write).
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(OWNER, '_Lunar_Form_usedRound', { round: 2, activeCreature: OWNER }, CAMPAIGN);
        expect(store).toEqual({ _Lunar_Form_usedRound: { round: 2, activeCreature: OWNER } });

        // This step never logs (weapon-rider log lane is elsewhere) — negative-pinned.
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('re-arms on a later round: stale usedRound 1 (pre-fix constant) does not suppress a round-2 hit', async () => {
        // The regression falsifier: pre-fix the gate compared stored 1 against the
        // stale fetched round 1 → suppressed forever. Distinct bytes (stored 1,
        // fetched 2) make this leg fail loudly on any revert.
        store._Lunar_Form_usedRound = { round: 1, activeCreature: OWNER };

        const result = await step.handler(makeCtx());

        expect(result.data).toEqual({
            formula: '1d4-1 + 2d10 [radiant]',
            total: 14,
            rolls: [1, 6, 8],
        });
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(OWNER, '_Lunar_Form_usedRound', { round: 2, activeCreature: OWNER }, CAMPAIGN);
        expect(store).toEqual({ _Lunar_Form_usedRound: { round: 2, activeCreature: OWNER } });
    });
});

describe('CLA-217 classes.json data lock — Lunar Form authoring', () => {
    const data = JSON.parse(readFileSync(resolve(__dirname, '../../../../public/data/2024/classes.json'), 'utf8'));

    function findLunarForm(node) {
        if (Array.isArray(node)) {
            for (const item of node) {
                const hit = findLunarForm(item);
                if (hit) return hit;
            }
            return null;
        }
        if (node && typeof node === 'object') {
            if (node.name === 'Lunar Form' && Array.isArray(node.automation)) return node;
            for (const value of Object.values(node)) {
                const hit = findLunarForm(value);
                if (hit) return hit;
            }
        }
        return null;
    }

    it('carries the exact 2d10 Radiant once-per-turn weapon_or_beast_form rider bytes this step consumes', () => {
        const lunar = findLunarForm(data);
        expect(lunar.level).toBe(14);

        // Verbatim disk bytes. The entry has NO name field — the character loader
        // stamps the feature name onto the action (the fixture above carries that
        // stamped shape). 'oncePerTurn' true is the CLA-217 gate source; trigger must
        // stay exactly this byte for the collectWeaponHitBonuses filter
        // (attackRollBonuses.js:356); upgrades seeds '_Improved_Circle_Forms_option'
        // as the option-read key.
        expect(lunar.automation).toEqual([
            { type: 'damage_bonus', damageExpression: '2d10', damageType: 'Radiant', trigger: 'weapon_or_beast_form_attack_hit', oncePerTurn: true, upgrades: 'Improved Circle Forms', casting_time: 'passive' },
            { type: 'moonlight_step_rider', casting_time: 'passive' },
        ]);

        // Fixture↔disk weld: the row driven by the application lane above IS the row
        // disk carries plus the loader-stamped name — if either drifts, this dies
        // instead of the app lane silently testing a fiction.
        const { name, ...fixtureRow } = lunarBonus;
        expect(name).toBe(lunar.name);
        expect(lunar.automation[0]).toEqual(fixtureRow);
    });
});
