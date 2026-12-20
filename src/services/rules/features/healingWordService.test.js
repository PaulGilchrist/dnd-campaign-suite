// @maintained-by-ai 2026-12-11
/**
 * healingWordService lane — TRIGGER ENVELOPE + STORE-CANON CAPS (movement determination below).
 *
 * LIVE export: triggerHealingWord's live callers (grep src, re-verified 2026-12-11)
 * are the two bonus-action confirm lanes — useSimpleSpellHandlers.js:249
 * (runHealingWord) and useComplexSpellHandlers.js:51 (handleHealingWordConfirm).
 * The third reference, spellCastService/execution/index.js:452, is a STRUCTURALLY
 * DEAD leg: it sits after `if (spell.heal_at_slot_level) return runGenericHealPath`
 * (:445), so every spell reaching it lacks heal_at_slot_level and the service's
 * expression gate answers null before any write (fix#121(c)/#1463 dead-leg family
 * — reported to the orchestrator, not fixed here). The service itself stays LIVE
 * through the two hook lanes — NOT the greaterRestoration #1370 dead-export pattern.
 * Module-locals resolveTargetHp / parseHp / markFortifiedHealthIfApplied have ZERO
 * external importers (the same-named resolveCurrentHp functions in
 * hooks/combat/handlers/handlePlainDamage.js and automation healingHandler.js
 * are private twins, not imports) — they stay pinned here only through the
 * triggerHealingWord path.
 *
 * MOVEMENT-INTERACTION DETERMINATION: the service writes NO movement key and has
 * NO runtime-store reads beyond 'currentHitPoints' (strict fake below throws on any
 * other read — machine proof). RAW "move before/after the bonus action" is not
 * modeled here; ordering lives in the caller lanes (useSpellMetamagicFlow.*), which
 * vi.mock this module. No 'healing_word' te key exists in targetEffectDefinitions.js
 * (registry read). No clocks anywhere in this lane.
 *
 * HEAL-MATH BOUNDARY: expression-ladder resolution is owned VERBATIM by
 * spellDamageUtils.test.js:180 — resolveHealExpression(disk5e('Healing Word'), 1, 5)
 * === '1d4+5' (auto-hit identity at :108/:118). This lane does NOT re-pin heal math:
 * disk rows flow in opaquely and only MOD-substitution at the call-site of
 * rollExpression is byte-pinned.
 *
 * Store key: 'currentHitPoints' canonical (#1367-68 pair, foresight/heal model).
 * skipSync audit: this lane performs ZERO setRuntimeValue calls (mock module would
 * throw-free-fail via strict fake if it did); writes flow through mocked
 * applyHealingToTarget / markFortifiedHealthUsed, arg-pinned once each.
 *
 * HEALER-FRAME law (owner ruling SESSION 25 wave 2, 2026-12-18): the max leg is
 * the target's OWN board-row maxHp ONLY — the caster-fallback tail
 * `?? parseHp(playerStats.hitPoints) ?? 0` is DELETED (#378/#397
 * never-fabricate governs; the "shipped tier law" claim, fix 300e39c24, predates
 * the program). An unresolvable ceiling is a LOUD refusal BEFORE any roll/
 * write/log — zero store reads past the max face (pins below).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerHealingWord } from './healingWordService.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

// ── Mocks (module boundaries only — dice is mocked so this lane never rolls) ──

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionMaximized: vi.fn(),
    applyHealingRerollOnes: vi.fn(),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
    resolveHealingBonusesWithDetails: vi.fn(),
    hasHealingMaximizationForTarget: vi.fn(),
    hasRerollHealingOnes: vi.fn(),
    markFortifiedHealthUsed: vi.fn(),
}));

import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { rollExpression, rollExpressionMaximized, applyHealingRerollOnes } from '../../dice/diceRoller.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximizationForTarget, hasRerollHealingOnes, markFortifiedHealthUsed } from '../../combat/automation/automationService.js';

// ── Canon helpers ─────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';

function diskRow(spells, name) {
    const spell = spells.find(s => s.name === name);
    if (!spell) throw new Error(`spell missing from disk: ${name}`);
    return spell;
}
const hw5e = diskRow(spells5e, 'Healing Word');
const hw2024 = diskRow(spells2024, 'Healing Word');

function makePlayerStats(overrides = {}) {
    return {
        name: 'Cleric',
        hitPoints: 30,
        spellAbilities: { modifier: 3, spellCastingAbility: 'Charisma' },
        abilities: [{ name: 'Charisma', bonus: 3 }],
        proficiency: 2,
        level: 1,
        ...overrides,
    };
}

const csFull = () => ({ round: 1, creatures: [{ name: 'Ally', maxHp: 30, currentHp: 10 }] });

// ── Strict argument-keyed store fake ─────────────────────────

let store;
function seedStore(entity, value, campaign = CAMPAIGN) {
    store.set(`${entity}|${campaign}`, value);
}

let dispatchSpy;
let consoleSpy;

beforeEach(() => {
    vi.resetAllMocks();
    dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // explicit re-seed after reset — default world: 30 max, stored 10, one Ally
    store = new Map([['Ally|test-campaign', '10']]);
    getRuntimeValue.mockImplementation((entity, key, campaign) => {
        if (key !== 'currentHitPoints') {
            throw new Error(`unexpected store key read: ${key} (healingWord reads only currentHitPoints)`);
        }
        const v = store.get(`${entity}|${campaign}`);
        if (v === undefined) {
            throw new Error(`unexpected store read: ${entity}@${campaign}`);
        }
        return v;
    });
    getCombatContext.mockResolvedValue(csFull());
    getTargetFromAttacker.mockReturnValue({ name: 'Ally' });
    rollExpression.mockReturnValue(null);
    rollExpressionMaximized.mockReturnValue(null);
    applyHealingRerollOnes.mockReturnValue({ displayRolls: null, originalRolls: null });
    hasHealingMaximizationForTarget.mockReturnValue(false);
    hasRerollHealingOnes.mockReturnValue(false);
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    markFortifiedHealthUsed.mockResolvedValue(undefined);
    addEntry.mockReturnValue(Promise.resolve());
});

afterEach(() => {
    dispatchSpy.mockRestore();
    consoleSpy.mockRestore();
});

// ── Tests ─────────────────────────────────────────────────────

describe('triggerHealingWord', () => {
    it.each([
        ['disk near-miss Cure Wounds (has heal tiers, 1 action)', diskRow(spells5e, 'Cure Wounds'), {}],
        ['disk family twin Mass Healing Word (bonus action)', diskRow(spells5e, 'Mass Healing Word'), {}],
        ['heal_at_slot_level null', { name: 'Healing Word', level: 1, heal_at_slot_level: null }, {}],
        ['slot key absent for cast level', { name: 'Healing Word', level: 1, heal_at_slot_level: { '1': '1d4 + MOD' } }, { slotLevel: 2 }],
    ])('name/expression gate rejects %s before any engine work', async (_label, spell, metaCtx) => {
        const result = await triggerHealingWord(spell, metaCtx, makePlayerStats(), CAMPAIGN, 'testMap');
        expect(result).toBeNull();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    // fixpass#394 (PP159 faces 1+2): a bonus-less ability row (the RAW stored
    // shape — getAbilities computes `bonus`, the stored JSON does not) returns
    // undefined and a corrupt ability input returns NaN; the unconditional MOD
    // substitution used to String() both into '1d4 + undefined' / '1d4 + NaN' →
    // parseExpression NULL → the :173 silent skip (slot paid, heal gone). The
    // validate-first guard refuses both LOUDLY: null result, NO roll, NO write,
    // console.error naming defect + holder + stored face (console-only family law).
    it('refuses an unresolvable casting mod loudly — bonus-less (undefined) and NaN, no roll, no silent skip (PP159)', async () => {
        const spell = { ...hw5e, spellCastingAbility: 'Charisma' };
        for (const bonus of [undefined, NaN]) {
            consoleSpy.mockClear();
            const stats = { ...makePlayerStats(), abilities: [{ name: 'Charisma', bonus }] };
            expect(await triggerHealingWord(spell, {}, stats, CAMPAIGN, 'testMap')).toBeNull();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledWith(
                expect.stringContaining('spellCastingMod is not a finite number'));
        }
    });

    // fix#349 family (#1385): tryGateSpell (spellGates.js:950) lowercases the
    // spell name before the 'healing word' gate-map lookup, so every casing it
    // admits PAYS the slot; the gate folds case on BOTH sides, so each admitted
    // casing must LAND the service, not silently null (the old honest reject row
    // for the case-drifted name flipped here per the MHW playbook). Canonical
    // + drifted casings pin the constant (massHealingWordService.test.js shape).
    it.each(['healing word', 'HEALING WORD', 'Healing Word'])(
        'admitted casing %s reaches the engine and heals (folded gate parity with dispatcher)',
        async (name) => {
            rollExpression.mockReturnValueOnce({ total: 5, rolls: [4, 1], modifier: 3 });

            const result = await triggerHealingWord({ ...hw5e, name }, {}, makePlayerStats(), CAMPAIGN, 'testMap');

            expect(result).not.toBeNull();
            expect(result.formula).toBe('1d4 + 3');
            expect(result.healAmount).toBe(5);
            expect(applyHealingToTarget).toHaveBeenCalledWith(csFull(), 'Ally', 5, CAMPAIGN);
            expect(rollExpression).toHaveBeenCalledTimes(1);
        });

    it('short-circuits downstream: null context, null target, null roll', async () => {
        getCombatContext.mockResolvedValueOnce(null);
        expect(await triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap')).toBeNull();
        expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
        expect(getTargetFromAttacker).not.toHaveBeenCalled();

        // explicit re-seed: context present, no target resolves
        getTargetFromAttacker.mockReturnValueOnce(null);
        expect(await triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap')).toBeNull();
        expect(rollExpression).not.toHaveBeenCalled();

        // explicit re-seed: target resolves, roll fails
        rollExpression.mockReturnValueOnce(null);
        expect(await triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap')).toBeNull();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('disk canon is parity-shaped across both rulesets (level 1, bonus action, 60ft, no save)', () => {
        // disk names/shape drive the name gate and slot ladder; ladder MATH itself is
        // owned by spellDamageUtils.test.js:180 — only tier presence pinned here.
        expect(hw5e.level).toBe(1);
        expect(hw2024.level).toBe(1);
        expect(hw5e.casting_time.toLowerCase()).toContain('bonus action');
        expect(hw2024.casting_time.toLowerCase()).toContain('bonus action');
        expect(hw5e.range).toBe('60 feet');
        expect(hw2024.range).toBe('60 feet');
        expect('save' in hw5e).toBe(false);
        expect('save' in hw2024).toBe(false);
        expect('dc' in hw2024).toBe(false);
        expect(hw5e.heal_at_slot_level['1']).toBe('1d4 + MOD');
        expect(hw2024.heal_at_slot_level['1']).toBe('2d4 + MOD');
    });

    it('canonical cast: exact envelope, boundary args, store key, log, and single dispatch event', async () => {
        const cs = csFull();
        getCombatContext.mockResolvedValueOnce(cs);
        const rolls = [2, 4];
        rollExpression.mockReturnValueOnce({ total: 5, rolls, modifier: 3 });

        const playerStats = makePlayerStats();
        const result = await triggerHealingWord(hw5e, {}, playerStats, CAMPAIGN, 'testMap');

        expect(rollExpression).toHaveBeenCalledWith('1d4 + 3'); // disk lv1 tier, MOD substituted — the only math pin
        expect(getTargetFromAttacker).toHaveBeenCalledWith(cs, 'Cleric');
        expect(getRuntimeValue).toHaveBeenCalledWith('Ally', 'currentHitPoints', CAMPAIGN);
        expect(getRuntimeValue).toHaveBeenCalledTimes(1);
        expect(hasHealingMaximizationForTarget).toHaveBeenCalledWith(playerStats, 'Ally', CAMPAIGN);
        expect(hasRerollHealingOnes).toHaveBeenCalledWith(playerStats);
        expect(resolveHealingBonusesWithDetails).toHaveBeenCalledWith(playerStats, { prof: 2, level: 1, slotLevel: 1, campaignName: CAMPAIGN });
        expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Ally', 5, CAMPAIGN);
        expect(markFortifiedHealthUsed).not.toHaveBeenCalled();
        expect(result).toEqual({
            targetName: 'Ally',
            healAmount: 5,
            formula: '1d4 + 3',
            rolls,
            rawTotal: 5,
            healingRerollOriginalRolls: null,
            healingRerollDisplayRolls: rolls,
        });
        expect(result.rolls).toBe(rolls); // identity: pass-through, no copy
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'hp_change',
            targetName: 'Ally',
            delta: 5,
            currentHp: 15,
            maxHp: 30,
            isHealing: true,
            sourceName: 'Cleric',
            note: 'Healing Word',
            formula: '1d4 + 3',
            bonusDetails: undefined, // empty-bonus omission (also proves exact 11-key envelope)
            timestamp: expect.any(Number),
        });
        expect(dispatchSpy).toHaveBeenCalledTimes(1);
        expect(dispatchSpy.mock.calls[0][0].type).toBe('combat-summary-updated');
    });

    it('metaCtx.slotLevel overrides spell.level onto the disk upcast tier (2024 row)', async () => {
        rollExpression.mockReturnValueOnce({ total: 9, rolls: [4, 3], modifier: 3 });

        const result = await triggerHealingWord(hw2024, { slotLevel: 2 }, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(rollExpression).toHaveBeenCalledWith('4d4 + 3'); // disk 2024 slot-2 tier
        expect(resolveHealingBonusesWithDetails).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ slotLevel: 2 }));
        expect(result.formula).toBe('4d4 + 3');
        expect(result.healAmount).toBe(9);
    });

    it.each([
        ['named spell ability matches entry → ability.bonus',
            { spellCastingAbility: 'Wisdom' },
            { spellAbilities: { modifier: 3, spellCastingAbility: 'Charisma' }, abilities: [{ name: 'Wisdom', bonus: 7 }] },
            '1d4 + 7'],
        ['named ability has no entry → 0, spellAbilities.modifier ignored',
            {},
            { spellAbilities: { modifier: 2, spellCastingAbility: 'Charisma' }, abilities: [{ name: 'Strength', bonus: 5 }] },
            '1d4 + 0'],
        ['no spellAbilities at all → named spell ability still resolves',
            { spellCastingAbility: 'Wisdom' },
            { spellAbilities: undefined, abilities: [{ name: 'Wisdom', bonus: 7 }] },
            '1d4 + 7'],
        ['spellAbilities without spellCastingAbility → spellAbilities.modifier',
            {},
            { spellAbilities: { modifier: 2, spellCastingAbility: undefined }, abilities: [{ name: 'Charisma', bonus: 2 }] },
            '1d4 + 2'],
    ])('casting-mod branch: %s', async (_label, spellOverrides, statsOverrides, expectedExpr) => {
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [2], modifier: 0 });
        const spell = { ...hw5e, ...spellOverrides };
        const result = await triggerHealingWord(spell, {}, makePlayerStats(statsOverrides), CAMPAIGN, 'testMap');
        expect(rollExpression).toHaveBeenCalledWith(expectedExpr);
        expect(result.formula).toBe(expectedExpr);
    });

    // fixpass#393 regression (PP158 census face 2) — the #387 probe AS CONTRACT
    // (#388 model, massCureWoundsService.test.js:388): the pins above pin the
    // BUILT string; this pins the ROLLABILITY contract through the REAL parser
    // (vi.importActual past this file's diceRoller mock). RNG is page-stubbed
    // (0.5 → d4=3); parse + arithmetic are the live diceRoller. The pre-fix
    // face is pinned NULL — the silent skip's cause: '1d4 + -1' strips to
    // '1d4+-1', whose '+-' can never match the ([+-]\d+)+ tail
    // (diceRoller.js:82-87) → NULL → :162 `if (!result) return null`. Disk
    // truth: the Healing Word rows carry spellCastingAbility null on BOTH
    // disks, so the caster's declared Charisma row is the live mod source.
    it('negative-mod cast rolls the sign-aware formula through the REAL parser: heal lands, formula carries the fold', async () => {
        const { rollExpression: realRollExpression } = await vi.importActual('../../dice/diceRoller.js');
        expect(realRollExpression('1d4 + -1')).toBeNull(); // the pre-fix concat — unrollable (the defect)
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5); // d4 → 3 deterministically
        rollExpression.mockImplementation(realRollExpression);

        const result = await triggerHealingWord(hw5e, {},
            makePlayerStats({ abilities: [{ name: 'Charisma', bonus: -1 }] }), CAMPAIGN, 'testMap');

        expect(rollExpression).toHaveBeenCalledWith('1d4 - 1');
        expect(result.formula).toBe('1d4 - 1');
        expect(result.healAmount).toBe(2); // 1×3 − 1, applied in full (headroom 20)
        expect(applyHealingToTarget).toHaveBeenCalledWith(csFull(), 'Ally', 2, CAMPAIGN);
        randomSpy.mockRestore();
    });

    // Board-law migration (bug-healing-word-fabricates-monster-full-hp): the
    // csFull 'Ally' row carries NO type, so it is a non-player row — a blank
    // stored value now falls to the ROW's currentHp (10), never to a
    // fabricated full-HP ceiling.
    it.each([
        ['stored full (string) beats the board row 10', '30', 8, 0, 30],
        ['stored full (number) parity', 30, 8, 0, 30],
        ['stored blank falls to the board row currentHp', '', 8, 8, 18],
        ['stored 20 caps roll of 15 at missing 10', '20', 15, 10, 30],
    ])('runtime store is canonical: %s → heal %i', async (_label, stored, rollTotal, expectedHeal, expectedLogHp) => {
        seedStore('Ally', stored);
        rollExpression.mockReturnValueOnce({ total: rollTotal, rolls: [4], modifier: 3 });

        const result = await triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(result.healAmount).toBe(expectedHeal);
        expect(result.rawTotal).toBe(rollTotal);
        if (expectedHeal > 0) {
            expect(applyHealingToTarget).toHaveBeenCalledWith(csFull(), 'Ally', expectedHeal, CAMPAIGN);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ delta: expectedHeal, currentHp: expectedLogHp }));
        } else {
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1); // zero-heal still logs a 0-delta entry
        }
    });

    // NEVER-FABRICATE ruling (SESSION 25 wave 2, 2026-12-18 — the #378/#397
    // program governs the healer-frame tail; the "shipped tier law" caster-
    // fallback claim, fix 300e39c24, predates it and does not govern). The
    // retired tail `?? parseHp(playerStats.hitPoints) ?? 0` sized the target's
    // heal from the CASTER's frame. DELETED: an unresolvable ceiling (target
    // absent from the board, or a row lacking maxHp) is a LOUD refusal —
    // console.error + null BEFORE any roll/write/log, zero store reads past
    // the max face (massHealSpellFactory fixpass#470 idiom). The caster's
    // hitPoints field is never read in this lane. This test FLIPS the old
    // "maxHp falls back to caster hitPoints when target absent from creatures"
    // pin, which encoded the fabrication (pre-fix: stored 18 < caster 25 →
    // healed 5 against the CASTER's ceiling; stored 25 → zero-clamped at the
    // caster frame).
    it('target absent from creatures: loud refusal — the caster frame never stands in (ruling flip)', async () => {
        const cs = { round: 1, creatures: [] };
        getCombatContext.mockResolvedValue(cs);
        getTargetFromAttacker.mockReturnValue({ name: 'Unknown Ally' });

        seedStore('Unknown Ally', '18'); // pre-fix headroom against the caster's 25
        const caster = makePlayerStats({ hitPoints: 25 });
        // a rollable expression stands by — the refusal must precede the roll
        rollExpression.mockReturnValue({ total: 5, rolls: [2], modifier: 3 });

        expect(await triggerHealingWord(hw5e, {}, caster, CAMPAIGN, 'testMap')).toBeNull();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(getRuntimeValue).not.toHaveBeenCalled(); // zero reads past the max face
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('Skipping Unknown Ally: unresolvable target maxHp'));
    });

    // The ruling's literal face: the board row EXISTS but lacks a parseable
    // maxHp — the old tail sized the heal off the caster's 25 anyway.
    it.each([
        ['maxHp key absent', { name: 'Ally', currentHp: 5 }],
        ['maxHp blank', { name: 'Ally', maxHp: '', currentHp: 5 }],
        ['maxHp corrupt non-numeric', { name: 'Ally', maxHp: 'abc', currentHp: 5 }],
    ])('board row present but %s: loud refusal — no fabricated ceiling (ruling face)', async (_label, row) => {
        getCombatContext.mockResolvedValue({ round: 1, creatures: [row] });
        seedStore('Ally', '5'); // pre-fix: headroom 25−5 ≥ roll 8 → the heal would land
        rollExpression.mockReturnValue({ total: 8, rolls: [4], modifier: 3 });
        const caster = makePlayerStats({ hitPoints: 25 });

        expect(await triggerHealingWord(hw5e, {}, caster, CAMPAIGN, 'testMap')).toBeNull();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(getRuntimeValue).not.toHaveBeenCalled(); // zero reads past the max face
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('Skipping Ally: unresolvable target maxHp'));
    });

    // The FULL retired tail (row maxHp absent AND caster hitPoints corrupt):
    // pre-fix maxHp resolved to the fabricated 0 → clampedHeal ≤ 0 → a FALSE
    // hp_change row (delta ≤ 0) over the zero write. Post-fix: loud refusal,
    // zero log — the `?? 0` leg is gone with the caster leg.
    it('row maxHp absent + caster hitPoints corrupt: refusal — not even the ?? 0 false-claim log', async () => {
        getCombatContext.mockResolvedValue({ round: 1, creatures: [{ name: 'Ally', currentHp: 5 }] });
        seedStore('Ally', '5');
        rollExpression.mockReturnValue({ total: 8, rolls: [4], modifier: 3 });
        const caster = makePlayerStats({ hitPoints: 'abc' });

        expect(await triggerHealingWord(hw5e, {}, caster, CAMPAIGN, 'testMap')).toBeNull();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('Skipping Ally: unresolvable target maxHp'));
    });

    it('maximized path: rollExpressionMaximized only, reroll pass bypassed', async () => {
        hasHealingMaximizationForTarget.mockReturnValueOnce(true);
        const rolls = [4, 4];
        rollExpressionMaximized.mockReturnValueOnce({ total: 7, rolls, modifier: 3, maximized: true });

        const result = await triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingRerollOnes).not.toHaveBeenCalled();
        expect(result).toEqual({
            targetName: 'Ally',
            healAmount: 7,
            formula: '1d4 + 3',
            rolls,
            rawTotal: 7,
            healingRerollOriginalRolls: null,
            healingRerollDisplayRolls: rolls,
        });
        expect(applyHealingToTarget).toHaveBeenCalledWith(csFull(), 'Ally', 7, CAMPAIGN);
    });

    it('reroll-ones pass records display vs original without changing the total', async () => {
        hasRerollHealingOnes.mockReturnValueOnce(true);
        rollExpression.mockReturnValueOnce({ total: 4, rolls: [1], modifier: 3 });
        applyHealingRerollOnes.mockReturnValueOnce({ displayRolls: [3], originalRolls: [1] });

        const r1 = await triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap');
        expect(applyHealingRerollOnes).toHaveBeenCalledWith([1], '1d4 + 3');
        expect(r1.healAmount).toBe(4); // total from roll, reroll is display-only here
        expect(r1.healingRerollOriginalRolls).toEqual([1]);
        expect(r1.healingRerollDisplayRolls).toEqual([3]);

        // explicit re-seed — phase 2: no ones rolled
        hasRerollHealingOnes.mockReturnValueOnce(true);
        rollExpression.mockReturnValueOnce({ total: 7, rolls: [4], modifier: 3 });
        applyHealingRerollOnes.mockReturnValueOnce({ displayRolls: [4], originalRolls: null });

        const r2 = await triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap');
        expect(r2.healingRerollOriginalRolls).toBeNull();
        expect(r2.healingRerollDisplayRolls).toEqual([4]);
    });

    it.each([
        ['one bonus lands and latches',
            [{ name: 'Fortified Health', amount: 3 }], 5, 8, '1d4 + 0 + (3 Fortified Health)', true],
        ['multiple bonuses join in order',
            [{ name: 'Fortified Health', amount: 3 }, { name: 'Healing Spike', amount: 2 }], 5, 10, '1d4 + 0 + (3 Fortified Health + 2 Healing Spike)', true],
        ['zero actual heal never latches Fortified Health',
            [{ name: 'Fortified Health', amount: 3 }], 5, 0, '1d4 + 0 + (3 Fortified Health)', false],
    ])('healing bonuses: %s', async (_label, details, rollTotal, expectedHeal, expectedFormula, expectLatch) => {
        resolveHealingBonusesWithDetails.mockReturnValueOnce({ totalBonus: details.reduce((s, d) => s + d.amount, 0), details });
        rollExpression.mockReturnValueOnce({ total: rollTotal, rolls: [5], modifier: 0 });
        if (expectedHeal === 0) seedStore('Ally', '30');
        const playerStats = makePlayerStats({ spellAbilities: { modifier: 0, spellCastingAbility: 'Charisma' }, abilities: [{ name: 'Charisma', bonus: 0 }] });

        const result = await triggerHealingWord(hw5e, {}, playerStats, CAMPAIGN, 'testMap');

        expect(result.healAmount).toBe(expectedHeal);
        expect(result.rawTotal).toBe(rollTotal + details[0].amount + (details[1]?.amount ?? 0));
        if (expectLatch) {
            expect(applyHealingToTarget).toHaveBeenCalledWith(csFull(), 'Ally', expectedHeal, CAMPAIGN);
            expect(markFortifiedHealthUsed).toHaveBeenCalledWith(playerStats, CAMPAIGN);
        } else {
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(markFortifiedHealthUsed).not.toHaveBeenCalled();
        }
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            formula: expectedFormula,
            bonusDetails: details,
        }));
    });

    it('addEntry rejection is swallowed and logged with the exact prefix', async () => {
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [2], modifier: 3 });
        const failure = new Error('disk error');
        addEntry.mockReturnValueOnce(Promise.reject(failure));

        await expect(triggerHealingWord(hw5e, {}, makePlayerStats(), CAMPAIGN, 'testMap')).resolves.toMatchObject({ healAmount: 5 });
        await Promise.resolve();
        await Promise.resolve(); // flush the un-awaited .catch registration
        expect(consoleSpy).toHaveBeenCalledWith('[healingWord] Error:', failure); // identical Error instance
    });
});

/* ------------------------------------------------------------------ */
/*  UNDEAD/CONSTRUCT EXCLUSION (Q13 item (4) full-RAW convergence,    */
/*  owner 2026-12-19): the 5e 'Healing Word' disk row carries "This   */
/*  spell has no effect on undead or constructs" — enforced for       */
/*  5e/unset casters via the ONE shared rules-aware mechanism         */
/*  (undeadConstructExclusion.js, #796 origin). The 2024 row carries  */
/*  NO clause (SRD 5.2.1 / PHB 2024 p.296) — a 2024 caster heals them. */
/*  The gate reads the carrier row ALREADY in hand (zero extra reads) */
/*  and precedes every ceiling resolution / store read / dice / write */
/*  leg: the refusal is the lane's established silent-null shape.     */
/* ------------------------------------------------------------------ */
describe('triggerHealingWord — undead/construct exclusion (shared rules-aware gate)', () => {
    const csZombie = () => ({
        round: 1,
        creatures: [{ name: 'Zombie', type: 'npc', monsterType: 'Undead', currentHp: 10, maxHp: 30 }],
    });

    it('5e caster: Healing Word at an undead target is REFUSED — silent null, zero downstream work (the gate precedes ceiling/store/dice)', async () => {
        getCombatContext.mockResolvedValue(csZombie());

        const result = await triggerHealingWord(hw5e, { targetName: 'Zombie' }, makePlayerStats({ rules: '5e' }), CAMPAIGN, 'testMap');

        expect(result).toBeNull();
        // machine proof of the gate's precedence: the strict store fake throws
        // on ANY read, and the dice/write/log seams stay untouched.
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(rollExpressionMaximized).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(markFortifiedHealthUsed).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    // The rulesFactory.js:27 `rules || '5e'` idiom arm: an UNSET caster rules
    // field defaults to 5e — the exclusion stands (the #796
    // massCureWoundsService.test.js:984 twin).
    it('unset caster rules defaults to 5e: the exclusion stands', async () => {
        getCombatContext.mockResolvedValue(csZombie());

        const result = await triggerHealingWord(hw5e, { targetName: 'Zombie' }, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(result).toBeNull();
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
    });

    // Q13 item (4): the 2024 books REMOVED the clause — a 2024 caster's
    // undead target is RAW-legal: no type gate, the heal lands exactly like
    // any other target (the 5e pins' refusal face is the mirror).
    // Production-coupled face: the 2024 disk row + '2024' rules field.
    it('2024 caster: Healing Word at an undead target HEALS — no type gate (2024 RAW removed the clause)', async () => {
        getCombatContext.mockResolvedValue(csZombie());
        seedStore('Zombie', '10');
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [4, 1], modifier: 3 });

        const result = await triggerHealingWord(hw2024, { targetName: 'Zombie' }, makePlayerStats({ rules: '2024' }), CAMPAIGN, 'testMap');

        expect(rollExpression).toHaveBeenCalledWith('2d4 + 3'); // 2024 slot-1 tier, MOD substituted
        expect(applyHealingToTarget).toHaveBeenCalledWith(csZombie(), 'Zombie', 5, CAMPAIGN);
        expect(result).toEqual({
            targetName: 'Zombie',
            healAmount: 5,
            formula: '2d4 + 3',
            rolls: [4, 1],
            rawTotal: 5,
            healingRerollOriginalRolls: null,
            healingRerollDisplayRolls: [4, 1],
        });
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'hp_change',
            targetName: 'Zombie',
            delta: 5,
            currentHp: 15,
            maxHp: 30,
            isHealing: true,
            sourceName: 'Cleric',
            note: 'Healing Word',
            formula: '2d4 + 3',
        }));
    });
});

/* ------------------------------------------------------------------ */
/*  MONSTER combatSummary-row law (bug-healing-word-fabricates-        */
/*  monster-full-hp-never-heals-board-monsters, 2026-12-04).           */
/*                                                                     */
/*  The lane's old resolveCurrentHp read ONLY the runtime              */
/*  'currentHitPoints' bucket and fell back to maxHp when absent —     */
/*  but NO production lane stamps a runtime HP bucket for a board      */
/*  monster (CLA-303: monster HP truth is its own cs row), so every    */
/*  Healing Word at a wounded monster fabricated it at FULL HP: the     */
/*  heal clamped to 0, the slot stayed paid, and the ledger logged a   */
/*  FALSE hp_change row (cur:11/max:11) while the board honestly read  */
/*  3/11. Regression pins for the shipped tier mirror of               */
/*  execution/index.js resolveTargetHpBounds: the row's own currentHp  */
/*  is adopted before the `?? maxHp` full-HP arm for NON-player rows.  */
/* ------------------------------------------------------------------ */
describe('triggerHealingWord — monster board-row law', () => {
    const csWolf = (currentHp, maxHp = 11, type = 'npc') => ({
        round: 1,
        creatures: [{ name: 'Wolf', type, currentHp, maxHp }],
    });

    // Production shape: the monster bucket is ABSENT — getRuntimeValue answers
    // undefined. The key-legitimacy proof of the strict world fake is kept
    // (any non-'currentHitPoints' read still throws); only the absent-entity
    // THROW is relaxed to the real undefined.
    function allowAbsentBuckets() {
        getRuntimeValue.mockImplementation((entity, key) => {
            if (key !== 'currentHitPoints') {
                throw new Error(`unexpected store key read: ${key} (healingWord reads only currentHitPoints)`);
            }
            return store.get(`${entity}|${CAMPAIGN}`);
        });
    }

    it('heals a wounded board monster from its own cs row (the reported face)', async () => {
        allowAbsentBuckets();
        const cs = csWolf(3);
        getCombatContext.mockResolvedValueOnce(cs);
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [2, 3], modifier: 3 });

        const result = await triggerHealingWord(hw5e, { targetName: 'Wolf' }, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(result).toMatchObject({ targetName: 'Wolf', healAmount: 5, rawTotal: 5 });
        expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Wolf', 5, CAMPAIGN);
        // the ledger row matches the board: 3 + 5 = 8 of 11, never 11/11.
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'hp_change',
            targetName: 'Wolf',
            delta: 5,
            currentHp: 8,
            maxHp: 11,
            isHealing: true,
            note: 'Healing Word',
        }));
    });

    // Honesty belt (bug-heal-lanes-revive-dead-creatures, 2026-12-06; source
    // commitHealingWordHeal :128-135): the shared heal gate refuses a dead board
    // monster (monster rows are dead at 0 HP — healingBlock.js:60) and rides back
    // the zero-heal result. The service must ADOPT the committed bytes — the raw
    // intent would log a resurrecting 5-delta over the zero write. NO test before
    // this one mocked applyHealingToTarget's return, so the adoption arm was dark.
    it('seam refusal is adopted: dead board monster (0/11) logs the committed zero, not the intent', async () => {
        allowAbsentBuckets();
        const cs = csWolf(0);
        getCombatContext.mockResolvedValueOnce(cs);
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [2, 3], modifier: 3 });
        // blockedHealResult shape (healingBlock.js:89-95) for a refused dead target
        applyHealingToTarget.mockReturnValueOnce({ actualHeal: 0, oldHp: 0, newHp: 0, maxHp: 11 });

        const result = await triggerHealingWord(hw5e, { targetName: 'Wolf' }, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(applyHealingToTarget).toHaveBeenCalledWith(cs, 'Wolf', 5, CAMPAIGN); // intent consulted the seam
        expect(result.healAmount).toBe(0); // adopted actualHeal, NOT the clamped intent 5
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'hp_change',
            delta: 0,
            currentHp: 0,
            maxHp: 11,
        }));
        expect(markFortifiedHealthUsed).not.toHaveBeenCalled(); // zero heal never latches
    });

    it.each([
        ["clamps to the row's missing HP (9/11, roll 8 → 2)", 9, 8, 2],
        ['full-HP row is an honest zero at 11/11 (no fabrication needed)', 11, 7, 0],
        ['blank row currentHp never fabricates — falls to the maxHp arm', '', 6, 0],
    ])('non-player row currentHp arm: %s', async (_label, rowCurrentHp, rollTotal, expectedHeal) => {
        allowAbsentBuckets();
        getCombatContext.mockResolvedValueOnce(csWolf(rowCurrentHp));
        rollExpression.mockReturnValueOnce({ total: rollTotal, rolls: [rollTotal], modifier: 3 });

        const result = await triggerHealingWord(hw5e, { targetName: 'Wolf' }, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(result.healAmount).toBe(expectedHeal);
        if (expectedHeal > 0) {
            expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
            expect(applyHealingToTarget).toHaveBeenCalledWith(csWolf(rowCurrentHp), 'Wolf', expectedHeal, CAMPAIGN);
        } else {
            expect(applyHealingToTarget).not.toHaveBeenCalled();
        }
        // the ledger always rides board-consistent: every arm lands at 11/11 here
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            delta: expectedHeal,
            currentHp: 11,
            maxHp: 11,
        }));
    });

    it('a stamped runtime bucket still beats the board row for a monster', async () => {
        allowAbsentBuckets();
        seedStore('Wolf', '5'); // e.g. a healing-block/stash lane stamped it
        getCombatContext.mockResolvedValueOnce(csWolf(9)); // stale row below the bucket
        rollExpression.mockReturnValueOnce({ total: 8, rolls: [4, 1], modifier: 3 });

        const result = await triggerHealingWord(hw5e, { targetName: 'Wolf' }, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(result.healAmount).toBe(6); // 11 − 5, bucket law first tier
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ delta: 6, currentHp: 11 }));
    });

    it('player rows NEVER adopt the board row (1/1 select-baked skeleton trap)', async () => {
        allowAbsentBuckets();
        // The null-cs enter fallback bakes 15 PC rows at HP 1 — a player with
        // no runtime bucket must resolve against the maxHp full-HP arm, never
        // heal 142 phantom HP off the skeleton's currentHp.
        getCombatContext.mockResolvedValueOnce({
            round: 1,
            creatures: [{ name: 'Cleric', type: 'player', currentHp: 1, maxHp: 143 }],
        });
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [2], modifier: 3 });

        const result = await triggerHealingWord(hw5e, { targetName: 'Cleric' }, makePlayerStats({ hitPoints: 143 }), CAMPAIGN, 'testMap');

        expect(result.healAmount).toBe(0);
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ delta: 0, currentHp: 143, maxHp: 143 }));
    });

    it('parse-or-null: blank/non-numeric row currentHp never fabricates a value — falls to maxHp', async () => {
        allowAbsentBuckets();
        getCombatContext.mockResolvedValueOnce(csWolf(''));
        rollExpression.mockReturnValueOnce({ total: 6, rolls: [3], modifier: 3 });

        const result = await triggerHealingWord(hw5e, { targetName: 'Wolf' }, makePlayerStats(), CAMPAIGN, 'testMap');

        expect(result.healAmount).toBe(0); // no row truth → maxHp full-HP arm
        expect(applyHealingToTarget).not.toHaveBeenCalled();
    });
});
