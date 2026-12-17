// @maintained-by-ai 2026-12-12
/**
 * massHealingWordService lane — AoE PRODUCER (bonus-action, multi-target,
 * per-target d4 dice). The service is a THIN CONFIG WRAPPER over the shared
 * massHealSpellFactory.js (createMassHealSpellTrigger); ALL shared factory
 * behavior is pinned comprehensively in the twin massCureWoundsService.test.js
 * (same factory, same mock lanes, identical execution paths). This file pins
 * ONLY what is unique to the Mass Healing Word lane:
 *
 *  1. Gate config string 'Mass Healing Word': near-misses/twin rejected
 *     before any engine work; the dispatcher casing ('mass healing word')
 *     lands the service (folded gate parity, fix#349).
 *  2. defaultSlotLevel 3 (twin is ||5): metaCtx > spell.level > 3 default;
 *     no heal ladder -> null before combat fetch.
 *  3. Config prefixes: serviceTag '[massHealingWordService]' (requireCreatures
 *     throw console pair) and logTag '[massHealingWord]' (floating addEntry
 *     rejection catch — NOT pinned in the twin at all).
 *  4. MHW disk rows (imported below; data authority public/data/spells.json):
 *     5e lv3-9 '1d4 + MOD'..'7d4 + MOD'; 2024 lv3-9 '2d4 + MOD'..'8d4 + MOD'
 *     (cross-ruleset divergence at lv3: 1d4 vs 2d4); range '60 feet' enforced
 *     caster-centric via canonical isWithinRange; automation.maxTargets 6
 *     read off the row (disk-truth byte).
 *  5. Mass-heal-lane isHealing sign arms: delta 0 (full-HP over-log) and
 *     negative (stored > max) stamp isHealing:false — the twin pins only the
 *     isHealing:true arm; the sign-stamp law (healingRoll.js:88 MM) keeps the
 *     delta-0/negative over-log quirk bytes. Stored '' means full HP; numeric
 *     strings coerce via Number.
 *
 * CLA-038: this lane imports NO postCastHealService — the blessed-healer
 * rider fires only from the twin's config callback. Structural fact (no
 * import, no config key), deliberately not mocked/tested beyond absence.
 *
 * Trimmed 2026-12-12 as twin-redundant (near-identical factory pins live in
 * massCureWoundsService.test.js): MOD-source arms (negative byte,
 * spellAbilities path, modifier fallback, zero, unresolved-MOD leak), bonus-ctx
 * coercion census (prof||0/level||1, once-per-cast), dice routing (global/
 * per-target maximization, null-roll skip), Fortified-Health latch arming,
 * cap-6 slice on lawful pool, maxHp resolution (row max for monster rows /
 * runtime 'hitPoints' for player rows — fixpass#470 retired the
 * playerStats.hitPoints healer-frame tail), single-target out-of-range
 * noTargets edge, maxTargets override-vs-default.
 *
 * LIVE export: triggerMassHealingWord — sole export; live caller
 * triggerSpells.js handleMassHealingWord (imports this module; caller lanes
 * aoeHealingSpecial/aoeSpells/noformula-* mock this module and own routing —
 * not re-pinned here).
 *
 * Store audit: getRuntimeValue reads 'currentHitPoints' per target at CAMPAIGN
 * — strict fake throws on any other key/campaign (the shared factory also
 * reads 'hitPoints' on player-type rows, fixpass#470; these pins exercise
 * monster rows only). ZERO writes: the
 * mocked useRuntimeState exports getRuntimeValue ONLY, so any
 * setRuntimeValue/setRuntimeObject attempt is a machine-checked TypeError.
 * Dice is a fixed-stub single queue asserting routing order; unstubbed dice
 * THROWS. NO-CLOCK: heals are instantaneous; Date.now() stamps log payloads
 * only, frozen at 0 by fake timers; no expiry stored, no timers started.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerMassHealingWord } from './massHealingWordService.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

// ── Mocks (module boundaries only) ────────────────────────────

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

// getRuntimeValue ONLY: any store WRITE in this lane is a TypeError.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
    resolveHealingBonusesWithDetails: vi.fn(),
    hasHealingMaximization: vi.fn(),
    hasHealingMaximizationForTarget: vi.fn(),
    markFortifiedHealthUsed: vi.fn(),
}));

// #1385 range boundary: canonical isWithinRange (rules/combat/rangeCheck.js).
// Every candidate must pass this seam; rangeValidation.js links through this
// mock via its own isDistanceInRange import, so provide both exports.
let outOfRange; // names the fixture map places beyond the disk range
vi.mock('../combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async (_source, targetName, ft) => {
        if (ft == null) return true; // canonical null = unrestricted
        return !outOfRange.has(targetName);
    }),
    isDistanceInRange: vi.fn((dist, rangeFt) => rangeFt == null || dist == null || dist <= rangeFt),
}));

import { getCombatContext } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { resolveHealingBonusesWithDetails } from '../../combat/automation/automationService.js';
import { isWithinRange } from '../combat/rangeCheck.js';

// ── Canon helpers ─────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

function diskRow(spells, name) {
    const spell = spells.find(s => s.name === name);
    if (!spell) throw new Error(`spell missing from disk: ${name}`);
    return spell;
}
const mhw5e = diskRow(spells5e, 'Mass Healing Word');
const mhw2024 = diskRow(spells2024, 'Mass Healing Word');

function stats(overrides = {}) {
    return {
        name: 'Cleric',
        hitPoints: 50,
        abilities: [{ name: 'Wisdom', bonus: 4 }],
        spellAbilities: { spellCastingAbility: 'Wisdom', modifier: 4 },
        proficiency: 3,
        level: 8,
        ...overrides,
    };
}

// ── Shared fakes: single dice queue + strict store ────────────

let diceQ;      // [{ mode: 'normal'|'max', value: {total, rolls} | null }]
let store;      // 'entity|campaign' -> stored currentHitPoints
let reads;      // ordered store reads
let dispatchSpy;
let consoleSpy;

function roll(mode, total, rolls) {
    diceQ.push({ mode, value: { total, rolls } });
}
function seedHp(entity, value, campaign = CAMPAIGN) {
    store.set(`${entity}|${campaign}`, value);
}
function cs(creatures) {
    return { creatures };
}
function trigger(spell = mhw5e, metaCtx = { slotLevel: 3 }, casterStats = stats()) {
    return triggerMassHealingWord(spell, metaCtx, casterStats, CAMPAIGN, MAP);
}

function lastRollArg(mock) {
    return mock.mock.calls[mock.mock.calls.length - 1][0];
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(0);
    dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // explicit re-seed after reset (vitest-4 retains impls otherwise — #1312)
    diceQ = [];
    reads = [];
    store = new Map();
    outOfRange = new Set();
    const pop = (mode) => {
        const e = diceQ.shift();
        if (!e) throw new Error(`unstubbed dice: ${mode} roll has no queued entry`);
        if (e.mode !== mode) throw new Error(`dice routing drift: ${mode} called, queued ${e.mode}`);
        return e.value;
    };
    rollExpression.mockImplementation(() => pop('normal'));
    rollExpressionMaximized.mockImplementation(() => pop('max'));
    getRuntimeValue.mockImplementation((entity, key, campaign) => {
        if (key !== 'currentHitPoints') {
            throw new Error(`unexpected store key read: ${key} (massHealingWord reads only currentHitPoints)`);
        }
        if (campaign !== CAMPAIGN) {
            throw new Error(`unexpected store read campaign: ${campaign}`);
        }
        reads.push(`${entity}|${key}`);
        return store.get(`${entity}|${campaign}`);
    });
    getCombatContext.mockImplementation(() => { throw new Error('unseeded combat context'); });
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    addEntry.mockReturnValue(Promise.resolve());
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

// ── Tests ─────────────────────────────────────────────────────

describe('massHealingWordService.triggerMassHealingWord — lane config', () => {
    it.each([
        ['real-disk family twin Mass Cure Wounds', diskRow(spells5e, 'Mass Cure Wounds')],
        ['real-disk near-miss Healing Word (same 1d4 ladder family)', diskRow(spells5e, 'Healing Word')],
        ['real-disk near-miss Mass Heal', diskRow(spells5e, 'Mass Heal')],
        ['missing name', { level: 3, heal_at_slot_level: mhw5e.heal_at_slot_level }],
        ['null name', { name: null, level: 3 }],
    ])('name gate rejects %s before any engine work', async (_label, spell) => {
        expect(await trigger(spell)).toBeNull();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(rollExpressionMaximized).not.toHaveBeenCalled();
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    // fix#349: the triggerSpells.js dispatcher admits any casing
    // (`spell.name.toLowerCase() === 'mass healing word'`); the gate folds case
    // on BOTH sides, so every casing the dispatcher admits must land the
    // service, not silently null. Canonical + lowercase pin the config string.
    it.each(['mass healing word', 'Mass Healing Word'])(
        'name %s reaches the engine and heals (folded gate parity with dispatcher)', async (name) => {
            getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
            seedHp('Ally', 50);
            roll('normal', 20, [4, 4, 4, 4, 4]);

            const result = await trigger({ ...mhw5e, name });

            expect(result).not.toBeNull();
            expect(result.formula).toBe(mhw5e.heal_at_slot_level[3].replace('MOD', '4'));
            expect(applyHealingToTarget).toHaveBeenLastCalledWith(expect.anything(), 'Ally', 20, CAMPAIGN);
            expect(rollExpression).toHaveBeenCalledTimes(1);
        });

    it('defaults to slot 3 when metaCtx and spell.level are absent (twin default is 5); no heal ladder -> null before combat fetch', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 50);
        const base = { name: 'Mass Healing Word', spellCastingAbility: 'Wisdom' };
        const full = { ...base, level: 3, heal_at_slot_level: { 3: '1d4 + MOD', 4: '2d4 + MOD', 5: '3d4 + MOD' } };

        roll('normal', 20, [20]);
        // slot 3 tier; a ||5 default would resolve tier 5 ('3d4 + 4') instead
        expect((await trigger({ ...full, level: undefined }, {})).formula).toBe('1d4 + 4');
        expect(await trigger({ ...base, level: 3, heal_at_slot_level: null }, {})).toBeNull();
        expect(rollExpression).toHaveBeenCalledTimes(1);
    });

    it('disk ladder, both rulesets: reached tiers substituted and mutually distinguishable (5e lv3 1d4 vs 2024 lv3 2d4)', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Ally', maxHp: 100 }]));
        seedHp('Ally', 50);
        for (const [slot, expr] of Object.entries(mhw5e.heal_at_slot_level)) {
            roll('normal', 20, [4, 4, 4, 4, 4]);
            const result = await trigger(mhw5e, { slotLevel: Number(slot) });
            expect(lastRollArg(rollExpression)).toBe(expr.replace('MOD', '4'));
            expect(result.formula).toBe(expr.replace('MOD', '4'));
        }
        // 2024 divergence at the same lv3 slot, plus its top tier
        for (const [slot, expr] of [[3, '2d4 + 4'], [9, '8d4 + 4']]) {
            roll('normal', 20, [4, 4, 4, 4, 4]);
            const result = await trigger(mhw2024, { slotLevel: slot });
            expect(lastRollArg(rollExpression)).toBe(expr);
            expect(result.formula).toBe(expr);
        }
        expect(rollExpression).toHaveBeenCalledTimes(9);
        expect(rollExpressionMaximized).not.toHaveBeenCalled();
    });

    it('short-circuits combat context: null context, missing creatures array (serviceTag throw + log), empty creatures', async () => {
        getCombatContext.mockResolvedValueOnce(null);
        expect(await trigger()).toBeNull();
        expect(rollExpression).not.toHaveBeenCalled();

        // creatures absent: requireCreatures throws identically-shaped Error + exact console pair
        getCombatContext.mockResolvedValueOnce({});
        await expect(trigger()).rejects.toThrowError(new Error('Expected array, got undefined'));
        expect(consoleSpy).toHaveBeenCalledWith('[massHealingWordService] Missing array:', undefined);
        expect(rollExpression).not.toHaveBeenCalled();

        // empty creatures: exact noTargets envelope, nothing downstream
        getCombatContext.mockResolvedValueOnce(cs([]));
        expect(await trigger()).toEqual({ noTargets: true });
        expect(applyHealingToTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('log rejection swallowed by floating catch with lane-unique logTag prefix; cast completes', async () => {
        getCombatContext.mockResolvedValue(cs([{ name: 'Goblin', maxHp: 7 }]));
        seedHp('Goblin', 1);
        roll('normal', 6, [2, 4]);
        addEntry.mockRejectedValueOnce(new Error('boom'));
        const r = await trigger(mhw5e, { slotLevel: 3 });
        await Promise.resolve(); // let the floating .catch run
        expect(r.totalHealed).toBe(6);
        expect(dispatchSpy).toHaveBeenCalledTimes(1);
        // prefix '[massHealingWord]' (no 'Service') is this lane's logTag config
        expect(consoleSpy).toHaveBeenCalledWith('[massHealingWord] Error:', new Error('boom'));
    });
});

describe('massHealingWordService shared behavior (lane-unique arms only)', () => {
    it('clamp, stored-HP canon, over-log and isHealing sign arms: clamped heal logs true; stored "" (full HP) over-logs delta 0 false; stored above max logs negative delta false, no apply; exact result envelope; single dispatch', async () => {
        const combatCtx = cs([
            { name: 'Goblin', maxHp: 7 },    // stored 5 -> clamp(6, 7-5) = 2
            { name: 'Ally', maxHp: 20 },     // stored '' -> treated as full HP -> delta 0
            { name: 'Titan', maxHp: 50 },    // stored '60' (string coerced) -> delta -10
        ]);
        getCombatContext.mockResolvedValue(combatCtx);
        seedHp('Goblin', 5);
        seedHp('Ally', '');
        seedHp('Titan', '60');

        roll('normal', 6, [2, 4]);
        roll('normal', 3, [3]);
        roll('normal', 10, [10]);
        const result = await trigger(mhw5e, { slotLevel: 3 });

        expect(rollExpression).toHaveBeenCalledTimes(3); // one fixed roll per target
        expect(rollExpression).toHaveBeenCalledWith('1d4 + 4');
        expect(reads).toEqual(['Goblin|currentHitPoints', 'Ally|currentHitPoints', 'Titan|currentHitPoints']);
        // only the positive heal applies; heal-apply precedes the log
        expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
        expect(applyHealingToTarget).toHaveBeenCalledWith(combatCtx, 'Goblin', 2, CAMPAIGN);

        // sign-stamp law: delta 0/negative over-log keeps its bytes but never
        // claims healing; note is the lane's config spell name
        expect(addEntry.mock.calls.map(c => [c[1].targetName, c[1].delta, c[1].isHealing]))
            .toEqual([['Goblin', 2, true], ['Ally', 0, false], ['Titan', -10, false]]);
        expect(addEntry.mock.calls[0][1]).toMatchObject({
            type: 'hp_change',
            currentHp: 7,
            maxHp: 7,
            sourceName: 'Cleric',
            note: 'Mass Healing Word',
            formula: '1d4 + 4',
            bonusDetails: undefined,
            timestamp: 0,
        });

        expect(result).toEqual({
            targets: [
                { targetName: 'Goblin', healAmount: 2, rolls: [2, 4], rawTotal: 6 },
                { targetName: 'Ally', healAmount: 0, rolls: [3], rawTotal: 3 },
                { targetName: 'Titan', healAmount: -10, rolls: [10], rawTotal: 10 },
            ],
            formula: '1d4 + 4',
            totalHealed: -8,
            rolls: [2, 4, 3, 10],
            rawTotal: 19,
        });
        const events = dispatchSpy.mock.calls.map(c => c[0]);
        expect(events.map(e => e.type)).toEqual(['combat-summary-updated']);
    });

    // DISK (public/data/spells.json 'Mass Healing Word'): 'up to six creatures
    // of your choice that you can see within range' — choice clause with no
    // friendly/allies wording, so hostile selection is RAW-legal; affiliation
    // deliberately unfiltered. Range '60 feet' enforced caster-centric.
    it('selection law on MHW disk bytes: far ally beyond the 60ft disk range is never selected; hostile in range stays eligible; automation.maxTargets 6 read off the row', async () => {
        expect(mhw5e.automation.maxTargets).toBe(6); // disk-truth byte
        getCombatContext.mockResolvedValue(cs([
            { name: 'Goblin', maxHp: 7 },   // hostile, in range
            { name: 'FarAlly', maxHp: 50 }, // ally, 100ft out (beyond disk 60ft)
            { name: 'Cleric', maxHp: 50 },  // caster
        ]));
        seedHp('Goblin', 5);
        seedHp('FarAlly', 40);
        seedHp('Cleric', 10);
        outOfRange.add('FarAlly');
        roll('normal', 20, [20]);
        roll('normal', 20, [20]);
        const result = await trigger(mhw5e, { slotLevel: 3 });
        expect(result.targets.map(t => t.targetName)).toEqual(['Goblin', 'Cleric']);
        // range seam consulted per candidate with the disk feet value, caster-centric
        expect(isWithinRange).toHaveBeenCalledTimes(3);
        expect(isWithinRange).toHaveBeenCalledWith('Cleric', 'FarAlly', 60);
        // affiliation arm: hostile in range stays eligible (disk-verdict lawful)
        expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 2, CAMPAIGN);
    });
});