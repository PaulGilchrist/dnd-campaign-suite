// @maintained-by-ai 2026-12-12
// prayerOfHealingService BASE lane (2024 fixture; direct-service trigger).
// Lane split (shared with prayerOfHealingService.results.test.js +
// restRules-longRest.sp091-prayer-latch.test.js):
//   - THIS lane owns: name gate, pre-combat guards (ladder-null, combat-context
//     falsy, requireCreatures throw), heal-expression ladder + casting-mod
//     resolution, target selection (caster exclusion, 2024 disk cap-5, range
//     filter, distance sort with stable ties, placedItems fallback, null-pos
//     ranks-first quirk, unpositioned-caster slice path), 2024 consume-side
//     clamp arithmetic + latch-batch/log bytes, the enforcement case-gate
//     (2024 latch vs inert 5e twin), null-roll per-target skip, and the
//     per-target maxHp resolution law (#1393: caster-fallback DELETED,
//     loud-skip on unresolved ceilings, honest zero-clamp ledger).
//   - .results lane owns: 5e-twin outcome shape/envelope, 5e disk cap-6,
//     maximization routing, Fortified Health consumption — NOT re-pinned here.
//   - sp091 owns the CLEAR side of 'prayerOfHealingAffected'.
//   - prayerOfHealingHandler.test.js owns the modal/handler lane bytes.
// Caller evidence: triggerSpells.js invokes positionally (spell, metaCtx,
// playerStats, campaignName, mapName) — the module's ONLY export; live.
// Disk canon (both rulesets) is pinned by the disk-parity test below: the 2024
// lv2 ladder '2d8' (no MOD) is mutually distinguishable from the 5e '2d8 + MOD';
// Instantaneous + no concentration => NO CLOCK (latchStamp is the round counter,
// '|| 1' fallback pinned in the null-roll phase).
// Harness laws: the strict keyed-store fake THROWS on unknown owner/key/
// campaign/arity and records read order (canonical 'currentHitPoints' + latch
// for every kept target, 'hitPoints' ONLY for type:'player' rows — the caster
// pool is never read); fixed dice-stub queues THROW past the last stub
// (target-count drift cannot hide); fake timers freeze Date.now so log
// timestamps are byte-pinned; spies afterEach-restored.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerPrayerOfHealing } from './prayerOfHealingService.js';

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionMaximized: vi.fn(),
}));

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
    rangeToFeet: vi.fn(),
}));

// rangeCheck kept REAL-FAITHFUL: rangeCheck.js:43-46 passes null distance and
// null range through — the mock mirrors it so the Ghost/null-grid quirks below
// pin production behavior, not mock convenience.
vi.mock('../combat/rangeCheck.js', () => ({
    isDistanceInRange: vi.fn((dist, range) => range == null || dist == null || dist <= range),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
    resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
    markFortifiedHealthUsed: vi.fn(),
    hasHealingMaximization: vi.fn(() => false),
    hasHealingMaximizationForTarget: vi.fn(() => false),
}));

import { rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getDistanceFeet, rangeToFeet } from '../combat/rangeValidation.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximization, hasHealingMaximizationForTarget } from '../../combat/automation/automationService.js';
import { getShortRestResources } from '../effects/restRules-constants.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

const CAMPAIGN_NAME = 'TestCampaign';
const MAP_NAME = 'testMap';
const FIXED_TS = new Date('2026-10-21T12:00:00.000Z').getTime();
const HP = 'currentHitPoints';
const LATCH = 'prayerOfHealingAffected';

// Disk truth (2024): lv2 '2d8' no MOD — mutually distinguishable from the 5e
// disk ladder '2d8 + MOD' (#1348); guarded byte-exact in the disk-parity test.
const SPELL_2024 = spells2024.find(s => s.name === 'Prayer of Healing');
const SPELL_5E = spells5e.find(s => s.name === 'Prayer of Healing');

// 2024 enforcement lane: rules:'2024' => enforcementEnabled()===true (:53-55).
const CLERIC = {
    name: 'Cleric',
    rules: '2024',
    spellAbilities: { spellCastingAbility: 'Wisdom', modifier: 3 },
    proficiency: 3,
    level: 5,
    abilities: [{ name: 'Wisdom', bonus: 3 }],
};

function modSpell(ladder, extra = {}) {
    return { name: 'Prayer of Healing', level: 2, range: '30 feet', heal_at_slot_level: ladder, ...extra };
}

const LADDER_MOD = { 2: '2d8 + MOD', 3: '3d8 + MOD', 4: '4d8 + MOD' };
const LADDER_LOW = { 2: '2d8 + MOD', 3: '3d8 + MOD' };

function buildParty(nameHp, round = 7) {
    // nameHp: [[name, maxHp]] — Cleric first at (1,1), allies one cell apart.
    return {
        players: nameHp.map(([name, _hp], i) => ({ name, gridX: 1 + i, gridY: 1 })),
        creatures: nameHp.map(([name, maxHp]) => ({ name, maxHp })),
        placedItems: [],
        round,
    };
}

// Faithful 5ft/cell Manhattan distance — grid positions become behavioral.
function distanceFeet(a, b) {
    return (Math.abs(a.gridX - b.gridX) + Math.abs(a.gridY - b.gridY)) * 5;
}

// Strict keyed store fake (#1372): records read order, THROWS on unknown
// owner/key/campaign/arity. 2024 lane touches latch + HP plus
// 'hitPoints' ONLY for type:'player' creature rows (#1393 maxHp resolution).
function seedStore(hpByTarget, { latched = [], allowLatch = true, maxHpByTarget = {} } = {}) {
    const reads = [];
    getRuntimeValue.mockImplementation(function (owner, key, campaign) {
        if (arguments.length !== 3) {
            throw new Error(`getRuntimeValue arity: expected 3, got ${arguments.length}`);
        }
        if (campaign !== CAMPAIGN_NAME) throw new Error(`Unknown campaign: ${campaign}`);
        if (key === LATCH) {
            if (!allowLatch) throw new Error('non-enforce lane must not read the latch key');
            reads.push([owner, key]);
            return latched.includes(owner) ? 1 : undefined;
        }
        if (key === 'hitPoints') {
            if (!(owner in maxHpByTarget)) throw new Error(`unseeded player maxHp '${key}' for ${owner}`);
            reads.push([owner, key]);
            return maxHpByTarget[owner];
        }
        if (key !== HP) throw new Error(`Unknown key '${key}' for ${owner}`);
        if (!(owner in hpByTarget)) throw new Error(`Unknown owner: ${owner}`);
        reads.push([owner, key]);
        return hpByTarget[owner];
    });
    return reads;
}

// Fixed dice-stub queue (#1380): (n+1)th roll THROWS — target-count drift
// cannot hide behind a reused stub.
function seedDice(rolls) {
    let i = 0;
    return (expr) => {
        if (i >= rolls.length) throw new Error(`Unstubbed roll #${i + 1}: ${expr}`);
        return rolls[i++];
    };
}

// Byte builders for the latch automation logs (latch:41-54, :71-78).
const shortRestLog = (name) => ({
    type: 'automation',
    automationType: 'short_rest_benefit_applied',
    characterName: name,
    description: `${name} gains the benefits of a Short Rest from Cleric's Prayer of Healing — short-rest feature uses re-armed (shortRestHitDice pool untouched, no action expended).`,
    timestamp: FIXED_TS,
});
const hpLog = (name, delta, currentHp, maxHp) => ({
    type: 'hp_change',
    targetName: name,
    delta,
    currentHp,
    maxHp,
    // Sign-stamp law (healingRoll.js:88, 2026-11-14 MM): isHealing mirrors the
    // written delta — the honest zero-clamp row never claims healing.
    isHealing: delta > 0,
    sourceName: 'Cleric',
    note: 'Prayer of Healing',
    formula: '2d8',
    bonusDetails: undefined,
    timestamp: FIXED_TS,
});
const refuseLog = (name) => ({
    type: 'automation',
    automationType: 'prayer_of_healing_refused',
    characterName: name,
    description: `${name} refuses Prayer of Healing — already affected since their last Long Rest (no effect until that creature finishes a Long Rest).`,
    timestamp: FIXED_TS,
});
const advisoryLog = (names) => ({
    type: 'automation',
    automationType: 'prayer_of_healing_range_advisory',
    characterName: 'Cleric',
    // Quirk noted: the advisory text hardcodes '30 feet' / '10-minute'
    // regardless of spell.range (latch:76).
    description: `GM confirms ${names.join(', ')} remained within 30 feet of Cleric for the spell's entire 10-minute casting (range/duration not enforced — advisory).`,
    timestamp: FIXED_TS,
});

// Consume-side batch bytes: stamp key first, then every SHORT_REST_RESOURCES
// key nulled (latch:42-45) — built from the REAL constants module (guard-real-
// tables #1352): a CLA drift in the reset list lands here as a byte mismatch.
const batchUpdates = (stamp) => ({
    [LATCH]: stamp,
    ...Object.fromEntries(getShortRestResources().map(k => [k, null])),
});

function seedDefaults() {
    rangeToFeet.mockReturnValue(30);
    getDistanceFeet.mockImplementation(distanceFeet);
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    hasHealingMaximization.mockReturnValue(false);
    hasHealingMaximizationForTarget.mockReturnValue(false);
    applyHealingToTarget.mockReturnValue(undefined);
    setRuntimeValue.mockReturnValue(undefined);
    setRuntimeBatch.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    rollExpressionMaximized.mockImplementation(() => {
        throw new Error('maximized roller must not fire without a maximization flag');
    });
    window.dispatchEvent = vi.fn();
}

function clearCalls() {
    [getCombatContext, rollExpression, rollExpressionMaximized, applyHealingToTarget,
        addEntry, setRuntimeBatch, getRuntimeValue, getDistanceFeet, rangeToFeet]
        .forEach(m => m.mockClear());
}

describe('prayerOfHealingService (base, 2024 lane)', () => {
    let consoleSpy;

    beforeEach(() => {
        vi.resetAllMocks(); // #1312: full reset, then explicit re-seed
        seedDefaults();
        vi.useFakeTimers(); // #1388: freeze Date.now so log timestamps are byte-pinned
        vi.setSystemTime(FIXED_TS);
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        consoleSpy.mockRestore();
    });

    it('disk canon (both rulesets): lv2 gates the two distinguishable ladders, Instantaneous => no clock', () => {
        expect(SPELL_2024).toBeDefined();
        expect(SPELL_5E).toBeDefined();
        expect(SPELL_2024.level).toBe(2);
        expect(SPELL_5E.level).toBe(2);
        expect(SPELL_2024.range).toBe('30 feet');
        expect(SPELL_2024.duration).toBe('Instantaneous');
        expect(SPELL_2024.concentration).toBe(false);
        // Tiers mutually distinguishable (#1348): 2024 verbatim d8s, 5e '+ MOD'.
        expect(SPELL_2024.heal_at_slot_level['2']).toBe('2d8');
        expect(SPELL_5E.heal_at_slot_level['2']).toBe('2d8 + MOD');
        // Disk truth for the two cap + latch pins below / in .results lane.
        expect(SPELL_2024.description[0]).toContain('Up to five creatures');
        expect(SPELL_2024.description[0]).toContain("can't be affected by this spell again until that creature finishes a Long Rest");
        expect(SPELL_5E.description[0]).toContain('Up to six creatures');
        // Gate-drift tripwire: the service constant must equal the disk name or
        // every cast silently returns null (#1357 zero-producer drift).
        expect(modSpell(LADDER_MOD).name).toBe(SPELL_2024.name);
    });

    // fix#349 family (#1385): the gate folds case on BOTH sides, so the reject
    // rows are TRUE near-misses only — a different name, a missing name, or
    // trailing whitespace (the fold is case-only, never a trim). The old honest
    // case-drift row ('prayer of healing') flipped per the MHW playbook: every
    // casing the dispatcher admits must LAND (admit table below).
    it('name gate: case-folded exact match — true near-miss names return null before ANY downstream call', async () => {
        const nearMisses = [
            { name: 'Cure Wounds', level: 1 },
            { level: 1 },
            { name: '', level: 2 },
            { name: 'Prayer of Healing ', level: 2 }, // trailing space: the case-fold is not a trim
        ];
        for (const spell of nearMisses) {
            clearCalls();
            const result = await triggerPrayerOfHealing(spell, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);
            expect(result).toBeNull();
        }
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // fix#349 family (#1385): handlePrayerOfHealing (triggerSpells.js:449-455)
    // admits ANY casing (spell.name.toLowerCase() === 'prayer of healing') and
    // forwards the RAW spell bytes; strict equality at the service gate then
    // silently nulled the service while the dispatcher still reported
    // { handled: true } — slot paid, heal lost. Every admitted casing must
    // LAND the service, not silently null (the old honest reject row for the
    // case-drifted name flipped here per the MHW playbook). Canonical +
    // drifted casings pin the constant; the canonical face stays
    // byte-identical to the main-path pins below.
    it.each(['prayer of healing', 'PRAYER OF HEALING', 'Prayer of Healing'])(
        'admitted casing %s reaches the engine and heals (folded gate parity with dispatcher)',
        async (name) => {
            const ctx = buildParty([['Cleric', 60], ['Ally1', 50]], 1);
            getCombatContext.mockResolvedValue(ctx);
            seedStore({ Ally1: 40 });
            rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }]));

            const result = await triggerPrayerOfHealing(modSpell(LADDER_LOW, { name }), {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

            expect(result).not.toBeNull();
            expect(result.formula).toBe('2d8 + 3');
            expect(result.totalHealed).toBe(8);
            expect(applyHealingToTarget).toHaveBeenCalledWith(ctx, 'Ally1', 8, CAMPAIGN_NAME);
            expect(rollExpression).toHaveBeenCalledTimes(1);
        });

    it('returns null before combat when no heal expression resolves (:33/:38/:43)', async () => {
        const rows = [
            { name: 'Prayer of Healing', level: 2, range: '30 feet' },
            { name: 'Prayer of Healing', level: 2, range: '30 feet', heal_at_slot_level: {} },
            { name: 'Prayer of Healing', level: 1, range: '30 feet', heal_at_slot_level: { 2: '2d8 + MOD' } },
        ];
        for (const spell of rows) {
            clearCalls();
            const result = await triggerPrayerOfHealing(spell, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);
            expect(result).toBeNull();
        }
        // Ladder resolves BEFORE combat context is fetched.
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
    });

    it('guards the combat context: falsy resolves null; requireCreatures throws with a console.error on nullish creatures', async () => {
        for (const falsy of [null, undefined, false]) {
            clearCalls();
            getCombatContext.mockResolvedValue(falsy);
            const result = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);
            expect(result).toBeNull();
        }
        expect(rollExpression).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeBatch).not.toHaveBeenCalled();

        consoleSpy.mockClear();
        getCombatContext.mockResolvedValueOnce({ players: [], creatures: null, placedItems: [] });
        await expect(triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME))
            .rejects.toThrow('Expected array, got null');
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[prayerOfHealingService] Missing array:', null);

        getCombatContext.mockResolvedValueOnce({ players: [], creatures: undefined, placedItems: [] });
        await expect(triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME))
            .rejects.toThrow('Expected array, got undefined');
        expect(consoleSpy).toHaveBeenCalledTimes(2);
    });

    it('resolves the heal expression: slot ladder and casting-mod priority', async () => {
        const singleParty = buildParty([['Cleric', 60], ['Ally1', 50]]);
        const charismaSpell = modSpell(LADDER_LOW, { spellCastingAbility: 'Charisma' });
        const rows = [
            // Disk 2024 lv2 verbatim — no MOD token to substitute.
            { spell: SPELL_2024, metaCtx: {}, stats: CLERIC, expr: '2d8' },
            // metaCtx.slotLevel beats spell.level.
            { spell: modSpell(LADDER_MOD), metaCtx: { slotLevel: 4 }, stats: CLERIC, expr: '4d8 + 3' },
            // undefined metaCtx exercises the optional chain -> spell.level 2.
            { spell: modSpell(LADDER_MOD), metaCtx: undefined, stats: CLERIC, expr: '2d8 + 3' },
            // Class C #1223 (S199): the row 'slotLevel above every rung clamps
            // to the HIGHEST rung below' REMOVED per the family's landed idiom
            // (fabrication-pinning rows removed, replaced by the refusal pin
            // below): the retired highestBelow adjacent read laundered rung '3'
            // as slot 9's expression on LADDER_LOW {2,3} → '3d8 + 3'.
            // Quirk: slotLevel 0 is falsy and falls through to spell.level.
            { spell: modSpell(LADDER_MOD), metaCtx: { slotLevel: 0 }, stats: CLERIC, expr: '2d8 + 3' },
            // spell.spellCastingAbility outranks playerStats.spellAbilities (:18).
            { spell: charismaSpell, metaCtx: {}, stats: { ...CLERIC, abilities: [{ name: 'Wisdom', bonus: 3 }, { name: 'Charisma', bonus: 5 }] }, expr: '2d8 + 5' },
            // No abilities at all -> mod 0 substituted (:28).
            { spell: modSpell(LADDER_LOW), metaCtx: {}, stats: { ...CLERIC, spellAbilities: undefined, abilities: undefined }, expr: '2d8 + 0' },
        ];
        for (const { spell, metaCtx, stats, expr } of rows) {
            clearCalls();
            getCombatContext.mockResolvedValue(singleParty);
            seedStore({ Ally1: 10 });
            rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }]));

            const result = await triggerPrayerOfHealing(spell, metaCtx, stats, CAMPAIGN_NAME, MAP_NAME);

            expect(rollExpression).toHaveBeenCalledTimes(1);
            expect(rollExpression).toHaveBeenCalledWith(expr);
            expect(result.formula).toBe(expr);
        }
    });

    // Class C #1223 (S199 — heal-ladder family completion phase 2; S197/#1221 +
    // S132/#1219 precedent): the retired highestBelow adjacent read laundered a
    // below-rung the book does not grant for the cast slot. Book-verified
    // census: both editions author the COMPLETE Prayer of Healing ladder
    // (5e [244] higher_level "+1d8 for each slot level above 2nd" → rungs 2-9;
    // 2024 [273] 2-9) and a spell is never cast below its level — corrupt-only
    // face. FLIPPED to the refusal (strongest form — exact-message toBe + zero
    // census, per the family's landed #1221/#1219 pin idiom): no rung → null +
    // one loud console.error (this file's own landed loudness placement — the
    // MOD guard), no combat read, no roll, no write, no log row.
    it('Class C #1223: a slot with no rung refuses the cast — null, loud console.error, no roll (no highestBelow adjacent read)', async () => {
        clearCalls();
        getCombatContext.mockResolvedValue(buildParty([['Cleric', 60], ['Ally1', 50]]));
        seedStore({ Ally1: 10 });

        expect(await triggerPrayerOfHealing(modSpell(LADDER_LOW), { slotLevel: 9 }, CLERIC, CAMPAIGN_NAME, MAP_NAME)).toBeNull();

        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy.mock.calls[0][0]).toBe('[prayerOfHealingService] Refusing Prayer of Healing heal — heal_at_slot_level[9] carries no usable rung (authored keys: 2, 3); a fabricated adjacent rung is forbidden (developer/data issue — console-only per family law). No roll, no write, no log.');
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(rollExpressionMaximized).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // fixpass#394 (PP159 faces 1+2): the retired "literal-MOD survivor" quirk
    // AND the NaN-bonus leak are now LOUD refusals. A bonus-less ability row
    // (the RAW stored shape — getAbilities computes `bonus`, the stored JSON
    // does not carry it) returns undefined; a corrupt ability input returns NaN.
    // Both used to reach the dice as an unrollable literal ('2d8 + MOD' /
    // '2d8 + NaN') → parseExpression NULL → the per-target silent skip. The
    // validate-first guard refuses both: null result, NO roll, NO log row,
    // console.error naming the defect (the #388/#393 real-parser contract: both
    // pre-fix literals are unrollable — the cause of the silent skip).
    it('refuses an unresolvable casting mod loudly — bonus-less (undefined) and NaN, no roll, no silent skip (PP159)', async () => {
        const { rollExpression: realRollExpression } = await vi.importActual('../../dice/diceRoller.js');
        expect(realRollExpression('2d8 + MOD')).toBeNull(); // the pre-fix literal — unrollable (the defect)
        expect(realRollExpression('2d8 + NaN')).toBeNull(); // the pre-fix NaN concat — unrollable (the defect)
        const singleParty = buildParty([['Cleric', 60], ['Ally1', 50]]);
        const spell = modSpell(LADDER_LOW, { spellCastingAbility: 'Charisma' });
        for (const bonus of [undefined, NaN]) {
            clearCalls();
            getCombatContext.mockResolvedValue(singleParty);
            seedStore({ Ally1: 10 });
            rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }]));
            const stats = { ...CLERIC, abilities: [{ name: 'Charisma', bonus }] };
            expect(await triggerPrayerOfHealing(spell, {}, stats, CAMPAIGN_NAME, MAP_NAME)).toBeNull();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalledWith(
                expect.stringContaining('spellCastingMod is not a finite number'));
        }
    });

    // fixpass#393 regression (PP158 census face 1) — the #387 probe AS CONTRACT
    // (#388 model, massCureWoundsService.test.js:388): the mocked lane above
    // pins the BUILT string; this pins the ROLLABILITY contract through the
    // REAL parser (vi.importActual past this file's diceRoller mock). RNG is
    // page-stubbed (0.5 → d8=5); parse + arithmetic are the live diceRoller.
    // The pre-fix face is pinned NULL — the per-target silent skip's cause:
    // '2d8 + -3' strips to '2d8+-3', whose '+-' can never match the
    // ([+-]\d+)+ tail (diceRoller.js:82-87) → NULL → :181 skips the target.
    it('negative-mod cast rolls the sign-aware formula through the REAL parser: heal total correct, formula carries the fold', async () => {
        const { rollExpression: realRollExpression } = await vi.importActual('../../dice/diceRoller.js');
        expect(realRollExpression('2d8 + -3')).toBeNull(); // the pre-fix concat — unrollable (the defect)
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5); // d8 → 5 deterministically
        rollExpression.mockImplementation(realRollExpression);
        getCombatContext.mockResolvedValue(buildParty([['Cleric', 60], ['Ally1', 50]], 1));
        seedStore({ Ally1: 40 }); // headroom 10 ≥ 2d8−3 total → no clamp

        const result = await triggerPrayerOfHealing(modSpell(LADDER_MOD), {},
            { ...CLERIC, abilities: [{ name: 'Wisdom', bonus: -3 }] }, CAMPAIGN_NAME, MAP_NAME);

        expect(rollExpression).toHaveBeenCalledWith('2d8 - 3');
        expect(result.formula).toBe('2d8 - 3');
        expect(result.targets).toEqual([{ targetName: 'Ally1', healAmount: 7, rolls: [5, 5], rawTotal: 7 }]);
        expect(result.totalHealed).toBe(7); // 2×5 − 3, applied in full
        randomSpy.mockRestore();
    });

    it('selects targets: caster excluded, cap 5 by disk truth, distance-sorted with stable ties, placedItems fallback, null pos ranks first, affiliation-blind', async () => {
        const ctx = {
            players: [
                { name: 'Cleric', gridX: 1, gridY: 1 },
                { name: 'Ogre', gridX: 2, gridY: 2 }, // affiliation-blind: still a valid target
                { name: 'Ally1', gridX: 2, gridY: 1 },
                { name: 'Ally2', gridX: 2, gridY: 2 },
                { name: 'Ally4', gridX: 4, gridY: 1 },
                { name: 'Ally5', gridX: 5, gridY: 1 },
                { name: 'Ally6', gridX: 6, gridY: 1 },
                { name: 'Ally7', gridX: 10, gridY: 1 }, // 45ft > 30ft => range-filtered (:94)
            ],
            creatures: [
                { name: 'Cleric', maxHp: 60 }, // excluded by name (:82)
                { name: 'Ogre', maxHp: 50 },
                { name: 'Ally1', maxHp: 50 },
                { name: 'Ally2', maxHp: 50 },
                { name: 'Ally3', maxHp: 50 }, // no player row — placedItems fallback (:73)
                { name: 'Ally4', maxHp: 50 },
                { name: 'Ally5', maxHp: 50 },
                { name: 'Ally6', maxHp: 50 },
                { name: 'Ally7', maxHp: 50 },
                { name: 'Ghost', maxHp: 50 }, // no position anywhere — quirk row
            ],
            placedItems: [{ name: 'Ally3', gridX: 3, gridY: 1 }],
            round: 7,
        };
        getCombatContext.mockResolvedValue(ctx);
        const reads = seedStore(Object.fromEntries(
            ['Ogre', 'Ally1', 'Ally2', 'Ally3', 'Ally4', 'Ally5', 'Ally6', 'Ghost'].map(n => [n, 10]),
        ));
        rollExpression.mockImplementation(seedDice(Array.from({ length: 5 }, () => ({ total: 8, rolls: [4, 4] }))));

        const result = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        // Ghost sorts FIRST: null dist coerces to 0 by :95's numeric comparator.
        expect(result.targets.map(t => t.targetName)).toEqual(['Ghost', 'Ally1', 'Ogre', 'Ally2', 'Ally3']);
        expect(result.totalHealed).toBe(40);
        // 2024 disk cap of FIVE (.results lane pins the 5e twin's six).
        expect(result.targets).toHaveLength(5);
        expect(rollExpression).toHaveBeenCalledTimes(5); // dice queue drained — a 6th would THROW
        // Read order census: the latch check precedes the HP read per kept target.
        expect(reads).toEqual([
            ['Ghost', LATCH], ['Ghost', HP],
            ['Ally1', LATCH], ['Ally1', HP],
            ['Ogre', LATCH], ['Ogre', HP],
            ['Ally2', LATCH], ['Ally2', HP],
            ['Ally3', LATCH], ['Ally3', HP],
        ]);
        expect(setRuntimeBatch).toHaveBeenCalledTimes(5);
        expect(setRuntimeBatch.mock.calls.every(c => c[1][LATCH] === 7)).toBe(true);

        // Caster WITHOUT a grid position: range filter + sort are bypassed
        // entirely (:83-84) — first five creatures in list order, and
        // getDistanceFeet must never fire.
        clearCalls();
        getDistanceFeet.mockImplementation(() => {
            throw new Error('distance must not be measured for an unpositioned caster');
        });
        getCombatContext.mockResolvedValue({
            players: [{ name: 'Cleric' }],
            creatures: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].map(n => ({ name: n, maxHp: 50 })),
            placedItems: [],
            round: 1,
        });
        seedStore(Object.fromEntries(['A1', 'A2', 'A3', 'A4', 'A5'].map(n => [n, 10])));
        rollExpression.mockImplementation(seedDice(Array.from({ length: 5 }, () => ({ total: 8, rolls: [4, 4] }))));

        const unpositioned = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);
        expect(unpositioned.targets.map(t => t.targetName)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5']);
        expect(getDistanceFeet).not.toHaveBeenCalled();
    });

    it('measures range from the spell: explicit range keeps a 50ft ally, absent range defaults to 30ft and empties the board', async () => {
        const farParty = {
            players: [{ name: 'Cleric', gridX: 1, gridY: 1 }, { name: 'FarAlly', gridX: 11, gridY: 1 }],
            creatures: [{ name: 'FarAlly', maxHp: 50 }],
            placedItems: [],
            round: 1,
        };
        // '60 feet' honored: FarAlly sits at exactly 50ft (10 cells x 5ft).
        clearCalls();
        rangeToFeet.mockReturnValue(60);
        getCombatContext.mockResolvedValue(farParty);
        seedStore({ FarAlly: 10 });
        rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }]));

        const wide = await triggerPrayerOfHealing(modSpell(LADDER_LOW, { range: '60 feet' }), {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);
        expect(rangeToFeet).toHaveBeenCalledWith('60 feet');
        expect(wide.targets.map(t => t.targetName)).toEqual(['FarAlly']);

        // No range field -> '30 feet' default and the same ally falls off.
        clearCalls();
        rangeToFeet.mockReturnValue(30);
        getCombatContext.mockResolvedValue(farParty);

        const dry = await triggerPrayerOfHealing(modSpell(LADDER_LOW, { range: undefined }), {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);
        expect(rangeToFeet).toHaveBeenCalledWith('30 feet');
        expect(dry).toEqual({ noTargets: true });
        expect(rollExpression).not.toHaveBeenCalled();
    });

    it('2024 consume side: clamp arithmetic + byte-exact latch batch, short-rest logs, hp rows and advisory', async () => {
        // Ally1 clamped (room 5), Ally2 full-HP (heal 0 but STILL latched —
        // the zero-heal stamp is not gated on actualHeal), Ally3 raw.
        const ctx = buildParty([['Cleric', 60], ['Ally1', 50], ['Ally2', 30], ['Ally3', 40]], 7);
        getCombatContext.mockResolvedValue(ctx);
        seedStore({ Ally1: 45, Ally2: 30, Ally3: 10 });
        rollExpression.mockImplementation(seedDice([
            { total: 8, rolls: [3, 5] },
            { total: 8, rolls: [4, 4] },
            { total: 8, rolls: [2, 6] },
        ]));

        const result = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        expect(Object.keys(result)).toEqual(['targets', 'formula', 'totalHealed', 'rolls', 'rawTotal']);
        expect(result).toEqual({
            targets: [
                { targetName: 'Ally1', healAmount: 5, rolls: [3, 5], rawTotal: 8 },
                { targetName: 'Ally2', healAmount: 0, rolls: [4, 4], rawTotal: 8 },
                { targetName: 'Ally3', healAmount: 8, rolls: [2, 6], rawTotal: 8 },
            ],
            formula: '2d8',
            totalHealed: 13,
            rolls: [3, 5, 4, 4, 2, 6],
            rawTotal: 24,
        });
        // min(roll+bonus, maxHp-current): zero-heal skips apply.
        expect(applyHealingToTarget.mock.calls).toEqual([
            [ctx, 'Ally1', 5, CAMPAIGN_NAME],
            [ctx, 'Ally3', 8, CAMPAIGN_NAME],
        ]);
        // ONE merged batch per enforced target incl. full-HP Ally2; stamp is the
        // round counter (7, never a wall clock); every SHORT_REST_RESOURCES key
        // re-armed to null — consume-side stamp bytes (#1311 pair).
        expect(setRuntimeBatch.mock.calls).toEqual([
            ['Ally1', batchUpdates(7), CAMPAIGN_NAME],
            ['Ally2', batchUpdates(7), CAMPAIGN_NAME],
            ['Ally3', batchUpdates(7), CAMPAIGN_NAME],
        ]);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Full log-call-set: per target short-rest byte BEFORE hp byte,
        // then one range advisory from finalizePrayerPostCast.
        expect(addEntry.mock.calls).toEqual([
            [CAMPAIGN_NAME, shortRestLog('Ally1')],
            [CAMPAIGN_NAME, hpLog('Ally1', 5, 50, 50)],
            [CAMPAIGN_NAME, shortRestLog('Ally2')],
            [CAMPAIGN_NAME, hpLog('Ally2', 0, 30, 30)],
            [CAMPAIGN_NAME, shortRestLog('Ally3')],
            [CAMPAIGN_NAME, hpLog('Ally3', 8, 18, 40)],
            [CAMPAIGN_NAME, advisoryLog(['Ally1', 'Ally2', 'Ally3'])],
        ]);
        expect(window.dispatchEvent).toHaveBeenCalledTimes(1);
        expect(window.dispatchEvent.mock.calls[0][0].type).toBe('combat-summary-updated');
    });

    it('enforcement case-gate splits the twins, and skipped targets roll-and-stamp nothing', async () => {
        // Phase A — 2024, Ally1 latched: refused BEFORE maxHp/HP reads (the
        // strict store has NO Ally1 HP seed: reaching the HP read would THROW).
        const ctx = buildParty([['Cleric', 60], ['Ally1', 50], ['Ally2', 50], ['Ally3', 50]], 1);
        clearCalls();
        getCombatContext.mockResolvedValue(ctx);
        const reads = seedStore({ Ally2: 10, Ally3: 10 }, { latched: ['Ally1'] });
        rollExpression.mockImplementation(seedDice([
            { total: 8, rolls: [4, 4] },
            { total: 8, rolls: [2, 6] },
        ]));

        const refused = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        expect(refused.targets.map(t => t.targetName)).toEqual(['Ally2', 'Ally3']);
        expect(reads).toEqual([
            ['Ally1', LATCH],
            ['Ally2', LATCH], ['Ally2', HP],
            ['Ally3', LATCH], ['Ally3', HP],
        ]);
        expect(rollExpression).toHaveBeenCalledTimes(2);
        expect(addEntry.mock.calls).toEqual([
            [CAMPAIGN_NAME, refuseLog('Ally1')],
            [CAMPAIGN_NAME, shortRestLog('Ally2')],
            [CAMPAIGN_NAME, hpLog('Ally2', 8, 18, 50)],
            [CAMPAIGN_NAME, shortRestLog('Ally3')],
            [CAMPAIGN_NAME, hpLog('Ally3', 8, 18, 50)],
            [CAMPAIGN_NAME, advisoryLog(['Ally2', 'Ally3'])],
        ]);
        expect(setRuntimeBatch.mock.calls.map(c => c[0])).toEqual(['Ally2', 'Ally3']);

        // Phase B — same board, 5e twin: the strict store now THROWS on any
        // latch read, so a clean pass proves enforcementEnabled()===false.
        // (Outcome-shape/FH bytes stay with .results — gate direction only.)
        clearCalls();
        seedStore({ Ally1: 10, Ally2: 10, Ally3: 10 }, { allowLatch: false });
        rollExpression.mockImplementation(seedDice(Array.from({ length: 3 }, () => ({ total: 8, rolls: [4, 4] }))));

        const twin = await triggerPrayerOfHealing(SPELL_5E, {}, { ...CLERIC, rules: '5e' }, CAMPAIGN_NAME, MAP_NAME);

        expect(twin.targets.map(t => t.targetName)).toEqual(['Ally1', 'Ally2', 'Ally3']);
        expect(setRuntimeBatch).not.toHaveBeenCalled();
        expect(addEntry.mock.calls.every(c => c[1].type === 'hp_change')).toBe(true);

        // Phase C — a null roll skips the target with ZERO stamp; missing
        // round falls back to '|| 1' (still a round counter, never a clock).
        clearCalls();
        getCombatContext.mockResolvedValue({
            players: [{ name: 'Cleric', gridX: 1, gridY: 1 }, { name: 'Ally1', gridX: 2, gridY: 1 }, { name: 'Ally2', gridX: 3, gridY: 1 }],
            creatures: [{ name: 'Ally1', maxHp: 50 }, { name: 'Ally2', maxHp: 50 }],
            placedItems: [],
        });
        seedStore({ Ally1: 10, Ally2: 10 });
        rollExpression.mockImplementation(seedDice([null, { total: 8, rolls: [4, 4] }]));

        const rolled = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        expect(rollExpression).toHaveBeenCalledTimes(2); // per-target skip, loop continues
        expect(rolled.targets.map(t => t.targetName)).toEqual(['Ally2']);
        expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
        expect(setRuntimeBatch).toHaveBeenCalledWith('Ally2', batchUpdates(1), CAMPAIGN_NAME);
        expect(addEntry.mock.calls.map(c => c[1].type === 'automation' ? c[1].automationType : c[1].type)).toEqual([
            'short_rest_benefit_applied', 'hp_change', 'prayer_of_healing_range_advisory',
        ]);
        expect(addEntry.mock.calls.every(c => c[1].characterName !== 'Ally1' && c[1].targetName !== 'Ally1')).toBe(true);
    });

    it('#1393 maxHp law: caster-fallback DELETED — per-target ceilings, loud-skip on unresolved, honest zero ledger', async () => {
        // Phase A — caster-substitution capture-to-flip (#1348 independent caps):
        // a 5-HP cleric prays on a player-type ally (runtime hitPoints 30, current
        // 15). PRE-FIX bytes (captured via service.orig.js probe, 2026-10-22):
        // maxHp fell back to caster hitPoints 5 -> actualHeal min(16, 5-15) = -10,
        // hp row { delta: -10, currentHp: -5, maxHp: 5 }, totalHealed -10.
        // POST-FIX: ceiling is the ally's OWN 30 — clamped there, never at the
        // caster's pool, and the caster's hitPoints field is never read.
        const ctxA = {
            players: [{ name: 'Cleric', gridX: 1, gridY: 1 }, { name: 'AllyMax30', gridX: 2, gridY: 1 }],
            creatures: [{ name: 'Cleric', maxHp: 60 }, { name: 'AllyMax30', type: 'player' }], // player rows are placeholders (pitfall 37) — no maxHp on the row
            placedItems: [],
            round: 1,
        };
        clearCalls();
        getCombatContext.mockResolvedValue(ctxA);
        const readsA = seedStore({ AllyMax30: 15 }, { maxHpByTarget: { AllyMax30: 30 } });
        rollExpression.mockImplementation(seedDice([{ total: 16, rolls: [8, 8] }]));

        const healed = await triggerPrayerOfHealing(SPELL_2024, {}, { ...CLERIC, hitPoints: 5 }, CAMPAIGN_NAME, MAP_NAME);

        // 15 room at 30, roll 16 -> clamped to 30 by the TARGET's own ceiling.
        expect(healed.targets).toEqual([{ targetName: 'AllyMax30', healAmount: 15, rolls: [8, 8], rawTotal: 16 }]);
        expect(healed.totalHealed).toBe(15);
        expect(readsA).toEqual([
            ['AllyMax30', LATCH],
            ['AllyMax30', 'hitPoints'], // maxHp resolved from the target's store row BEFORE HP
            ['AllyMax30', HP],
        ]);
        expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledWith(ctxA, 'AllyMax30', 15, CAMPAIGN_NAME);
        expect(addEntry.mock.calls).toEqual([
            [CAMPAIGN_NAME, shortRestLog('AllyMax30')],
            [CAMPAIGN_NAME, hpLog('AllyMax30', 15, 30, 30)],
            [CAMPAIGN_NAME, advisoryLog(['AllyMax30'])],
        ]);
        expect(setRuntimeBatch).toHaveBeenCalledWith('AllyMax30', batchUpdates(1), CAMPAIGN_NAME);
        expect(consoleSpy).not.toHaveBeenCalled();

        // Phase B — loud-skip arm: maxHp-less non-player row cannot be resolved.
        // console.error + SKIP (no roll, no write, no log row, NO latch stamp —
        // the skipped target stays eligible for a later cast); the healthy ally
        // still heals (party spell must not die on one bad row). The strict
        // store has NO BrokenAlly seed: any HP/maxHp read would THROW.
        const ctxB = {
            players: [{ name: 'Cleric', gridX: 1, gridY: 1 }, { name: 'BrokenAlly', gridX: 2, gridY: 1 }, { name: 'Ally1', gridX: 3, gridY: 1 }],
            creatures: [{ name: 'BrokenAlly' }, { name: 'Ally1', maxHp: 50 }],
            placedItems: [],
            round: 2,
        };
        clearCalls();
        consoleSpy.mockClear();
        getCombatContext.mockResolvedValue(ctxB);
        const readsB = seedStore({ Ally1: 10 });
        rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }])); // one roll only — a rolled skip would THROW past the queue

        const partial = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[prayerOfHealingService] Skipping BrokenAlly: unresolved maxHp (target.maxHp=undefined, type=undefined). No roll, no write, no latch.');
        expect(partial.targets.map(t => t.targetName)).toEqual(['Ally1']);
        expect(partial.totalHealed).toBe(8);
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(readsB).toEqual([
            ['BrokenAlly', LATCH], // the refuse check precedes maxHp resolution
            ['Ally1', LATCH], ['Ally1', HP],
        ]);
        expect(applyHealingToTarget.mock.calls).toEqual([[ctxB, 'Ally1', 8, CAMPAIGN_NAME]]);
        expect(setRuntimeBatch.mock.calls.map(c => c[0])).toEqual(['Ally1']); // skip stamps NOTHING
        expect(addEntry.mock.calls).toEqual([
            [CAMPAIGN_NAME, shortRestLog('Ally1')],
            [CAMPAIGN_NAME, hpLog('Ally1', 8, 18, 50)],
            [CAMPAIGN_NAME, advisoryLog(['Ally1'])],
        ]);

        // Phase C — stored '' (dead-side): treated as "at max" => heal 0,
        // no apply, latch still stamped (zero-heal-stamp quirk again).
        clearCalls();
        getCombatContext.mockResolvedValue(buildParty([['Cleric', 60], ['Ally1', 50]], 1));
        seedStore({ Ally1: '' });
        rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }]));

        const empty = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        expect(empty.targets).toEqual([{ targetName: 'Ally1', healAmount: 0, rolls: [4, 4], rawTotal: 8 }]);
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(setRuntimeBatch).toHaveBeenCalledWith('Ally1', batchUpdates(1), CAMPAIGN_NAME);

        // Phase D — #1393(b) over-cap ledger guard: a stored currentHp ABOVE the
        // resolved ceiling yields zero-clamp headroom. PRE-FIX this emitted a
        // NEGATIVE actualHeal (min(8, 50-55) = -5) straight into the hp_change
        // delta byte and totalHealed. POST-FIX: honest 0 row, currentHp reported
        // as-is (never silently downgraded), zero apply, latch still stamped.
        clearCalls();
        getCombatContext.mockResolvedValue(buildParty([['Cleric', 60], ['AllyOver', 50]], 3));
        seedStore({ AllyOver: 55 });
        rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }]));

        const over = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        expect(over.targets).toEqual([{ targetName: 'AllyOver', healAmount: 0, rolls: [4, 4], rawTotal: 8 }]);
        expect(over.totalHealed).toBe(0);
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry.mock.calls.filter(c => c[1].type === 'hp_change').map(c => c[1])).toEqual([hpLog('AllyOver', 0, 55, 50)]);
        expect(setRuntimeBatch).toHaveBeenCalledWith('AllyOver', batchUpdates(3), CAMPAIGN_NAME);
    });

    it('NaN-GATE corrupt currentHitPoints bucket: loud-skip — no roll, no write, no log row, NO latch (skipped target stays eligible); healthy ally still heals', async () => {
        // #1393 loud-skip twin for the corrupt-BUCKET face (that arm covers the
        // unresolved-ceiling face): a non-numeric currentHitPoints coerces to
        // NaN, Math.max(0, Math.min(...)) RETURNS NaN — pre-fix the hp_change
        // row stamped delta/currentHp NaN prose, totalHealed went NaN, and the
        // enforce latch/benefit leg (which does NOT fail closed) still stamped.
        // POST-FIX (log-accuracy dispatch 2026-12-16): the guard skips the
        // target before the roll — exactly like the #1393 arm: "No roll, no
        // write, no log row, no latch: the skipped target stays eligible."
        // The healthy ally still heals. Finiteness, not typeof.
        const ctx = {
            players: [{ name: 'Cleric', gridX: 1, gridY: 1 }, { name: 'CorruptAlly', gridX: 2, gridY: 1 }, { name: 'Ally1', gridX: 3, gridY: 1 }],
            creatures: [{ name: 'CorruptAlly', maxHp: 50 }, { name: 'Ally1', maxHp: 50 }],
            placedItems: [],
            round: 3,
        };
        clearCalls();
        getCombatContext.mockResolvedValue(ctx);
        const reads = seedStore({ CorruptAlly: 'abc', Ally1: 10 });
        rollExpression.mockImplementation(seedDice([{ total: 8, rolls: [4, 4] }])); // one roll only — a rolled skip would THROW past the queue

        const partial = await triggerPrayerOfHealing(SPELL_2024, {}, CLERIC, CAMPAIGN_NAME, MAP_NAME);

        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[prayerOfHealingService] Skipping CorruptAlly: corrupt currentHitPoints bucket (stored="abc"). No roll, no write, no log row, no latch: the skipped target stays eligible.');
        expect(partial.targets.map(t => t.targetName)).toEqual(['Ally1']);
        expect(partial.totalHealed).toBe(8); // never NaN — the corrupt target contributes nothing
        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(reads).toEqual([
            ['CorruptAlly', LATCH], // the refuse check precedes the HP read
            ['CorruptAlly', HP],    // the corrupt bucket IS read — then the guard skips
            ['Ally1', LATCH], ['Ally1', HP],
        ]);
        expect(applyHealingToTarget.mock.calls).toEqual([[ctx, 'Ally1', 8, CAMPAIGN_NAME]]);
        // The skip stamps NOTHING — the corrupt target's latch stays clear (it
        // remains eligible for a later cast; pre-fix the enforce leg stamped
        // it despite the NaN heal).
        expect(setRuntimeBatch.mock.calls.map(c => c[0])).toEqual(['Ally1']);
        expect(setRuntimeBatch).toHaveBeenCalledWith('Ally1', batchUpdates(3), CAMPAIGN_NAME);
        expect(addEntry.mock.calls).toEqual([
            [CAMPAIGN_NAME, shortRestLog('Ally1')],
            [CAMPAIGN_NAME, hpLog('Ally1', 8, 18, 50)],
            [CAMPAIGN_NAME, advisoryLog(['Ally1'])],
        ]);
    });
});
