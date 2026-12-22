// @maintained-by-ai 2026-12-12
// SP-112: Spiritual Weapon force record + combat-scoped expiry (#1420) + later-turn move/attack.
// Producer-vs-forwarder: this lane PRODUCES a persisted force-record buff and an
// attack DESCRIPTOR; dice rolling belongs to the attackCalc lane (consumed via
// CharBonusActions.jsx -> rollAttack). No rolls happen here — envelope pins only.
//
// Disk rows read verbatim (both rulesets, public/data):
//   5e   spells.json spiritual-weapon: level 2, casting_time '1 bonus action',
//        duration '1 minute', concentration false, damage 2: '1d8 + MOD' (Force)
//   2024 spells.json spiritual-weapon: level 2, casting_time 'Bonus Action',
//        duration 'Concentration, up to 1 minute', concentration true,
//        damage 2: '1d8 + MOD' (Force) — the MOD token folds the caster's
//        spellcasting modifier at the roll/bake lane (ledger #7 Shape A,
//        SESSION 34); the retired fabricated '+ 3' disk addend is GONE.
// Case-split casting_time (#1391 class) confirmed on disk.
//
// :0-swallow FIXED (#1420, was #1345-class pinned-as-is) and LANE G4
// (owner ruling D6=A, 2026-11-29): parseDurationRounds is RETIRED — the ONLY
// duration route is the canonical ladder parser clauseDurationClock
// (zoneDurationClock.js:84-90; 1 round = 6 seconds, 1 minute → rounds: 10 +
// the sweepClassForRounds marker 'combat', drained at a new initiative roll,
// short rest, or long rest — owner duration law). The fix#20-era
// rounds:Infinity sentinel stays RETIRED; the retired 0 marker and its
// service-side backfill branch are GONE. Both ruleset disk durations carry a
// minute clause, so the minute arm is the ONLY arm: absent/unparseable text
// (including sub-minute N_rounds — no Spiritual Weapon row authors one on
// disk) is LOUD via console.error with NO expiry armed (no-fallbacks /
// MA-1215 never-fabricate-a-clock).
// Shared-reference law (#1420, fix#1536 family): the move lane CLONES the store-read
// buff before latching lastMoveRound — the live store ref is never mutated in place.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
}));
vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));
vi.mock('../combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(),
}));
vi.mock('../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(),
}));

import {
    activateSpiritualWeaponForce,
    getSpiritualWeaponForce,
    buildSpiritualWeaponForceAttack,
    resolveSpiritualWeaponMoveAndAttack,
} from './spiritualWeaponService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../effects/expirations.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { isWithinRange } from '../combat/rangeCheck.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';
const OWNER = 'Divine_Cleric';
const MARKER = 'Spiritual Weapon (Divine_Cleric)';
const BUFF_NAME = 'Spiritual Weapon';
const FORCE_EFFECT = 'spiritual_weapon_force';
const STAMP_MS = 1700000123456;

const playerStats = {
    name: OWNER,
    level: 17,
    proficiency: 6,
    spellAbilities: { toHit: 9, saveDc: 17, modifier: 3, spellCastingAbility: 'Wisdom' },
    abilities: [{ name: 'Wisdom', bonus: 3 }],
};

// 2024 disk row (public/data/2024/spells.json) — fields the service reads, verbatim.
const spell2024Disk = {
    index: 'spiritual-weapon',
    name: BUFF_NAME,
    level: 2,
    school: 'Evocation',
    concentration: true,
    casting_time: 'Bonus Action',
    duration: 'Concentration, up to 1 minute',
    damage: { damage_type: 'Force', damage_at_slot_level: { 2: '1d8 + MOD', 3: '2d8 + MOD', 4: '3d8 + MOD', 5: '4d8 + MOD', 6: '5d8 + MOD', 7: '6d8 + MOD', 8: '7d8 + MOD', 9: '8d8 + MOD' } },
};
// 5e disk row (public/data/spells.json) — concentration FALSE on disk here.
const spell5eDisk = {
    index: 'spiritual-weapon',
    name: BUFF_NAME,
    level: 2,
    school: 'Evocation',
    concentration: false,
    casting_time: '1 bonus action',
    duration: '1 minute',
    damage: { damage_type: 'Force', damage_at_slot_level: { 2: '1d8 + MOD', 3: '1d8 + MOD', 4: '2d8 + MOD', 5: '2d8 + MOD', 6: '3d8 + MOD', 7: '3d8 + MOD', 8: '4d8 + MOD', 9: '4d8 + MOD' } },
};

const baseForce = () => ({
    name: BUFF_NAME,
    effect: FORCE_EFFECT,
    damageFormula: '1d8 + 3',
    forceMarkerName: MARKER,
    attackRangeFt: 5,
    moveRangeFt: 20,
    activatedRound: 1,
});
const armedCs = () => ({ creatures: [{ name: OWNER, targetName: 'Thug 1' }, { name: 'Thug 1', currentHp: 32 }] });

// Argument-keyed STRICT store: unknown owner|key or campaign THROWS (#1375 class),
// arity-3/4 enforced, full write census recorded, state persists across
// calls within a test (stateful compose, #1307).
function makeStore(seed = {}) {
    const state = {
        [`${OWNER}|activeBuffs`]: seed.buffs ?? [],
        [`${OWNER}|pendingExpirations`]: seed.expirations ?? [],
        'campaign|lastAttack': seed.lastAttack ?? null,
    };
    const writes = [];
    return {
        state,
        writes,
        get: (...args) => {
            if (args.length !== 3) throw new Error(`getRuntimeValue arity: ${args.length}`);
            const [owner, key, campaign] = args;
            if (campaign !== campaignName) throw new Error(`unknown campaign: ${campaign}`);
            const id = `${owner}|${key}`;
            if (!(id in state)) throw new Error(`unknown store read: ${id}`);
            return state[id];
        },
        set: (...args) => {
            if (args.length !== 4) throw new Error(`setRuntimeValue arity: ${args.length}`);
            const [owner, key, value, campaign] = args;
            if (campaign !== campaignName) throw new Error(`unknown campaign: ${campaign}`);
            const id = `${owner}|${key}`;
            if (!(id in state)) throw new Error(`unknown store write: ${id}`);
            writes.push({ id, value });
            state[id] = value;
            return Promise.resolve();
        },
    };
}

let store;
function armStore(seed = {}) {
    store = makeStore(seed);
    getRuntimeValue.mockImplementation(store.get);
    setRuntimeValue.mockImplementation(store.set);
    return store;
}

function refusalEnvelope(message) {
    return {
        type: 'automation',
        creatureName: OWNER,
        name: 'Spiritual Weapon: Move & Attack',
        description: `spiritual_weapon_refused — ${message}`,
        timestamp: STAMP_MS,
    };
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.setSystemTime(new Date(STAMP_MS));
    armStore();
    // Explicit re-seed after reset (#1312).
    addEntry.mockResolvedValue(undefined);
    getCombatContext.mockResolvedValue(armedCs());
    isWithinRange.mockResolvedValue(true);
    getCurrentCombatRound.mockReturnValue(1);
});

afterEach(() => {
    vi.useRealTimers();
});

describe('activateSpiritualWeaponForce', () => {
    it('2024 disk row: pins the full-set force buff, expiry envelope, summon log bytes, and read order', async () => {
        const buff = await activateSpiritualWeaponForce(spell2024Disk, playerStats, campaignName, { slotLevel: 3, formula: '2d8 + 3' });

        // Full-set envelope — exact 14 keys; explicit slotLevel/formula pass
        // through (not the || defaults); duration/damageType are disk bytes.
        expect(buff).toEqual({
            name: BUFF_NAME,
            effect: FORCE_EFFECT,
            spell: BUFF_NAME,
            duration: 'Concentration, up to 1 minute',
            concentration: true,
            slotLevel: 3,
            damageFormula: '2d8 + 3',
            damageType: 'Force',
            forceMarkerName: MARKER,
            moveRangeFt: 20,
            attackRangeFt: 5,
            appearsRangeFt: 60,
            appearsInRange: true,
            activatedRound: 1,
        });

        // Exactly one write; the returned buff IS the stored buff (identity).
        expect(store.writes).toHaveLength(1);
        expect(store.writes[0].id).toBe(`${OWNER}|activeBuffs`);
        expect(store.writes[0].value[0]).toBe(buff);

        // #1420 flipped pin (was :0-swallow pinned-as-is), LANE G4 canonical
        // route: the disk duration's minute clause converts through
        // clauseDurationClock (zoneDurationClock.js:84-90) to the
        // FINITE 10-round clock + until: 'combat' sweep marker (the retired
        // parseDurationRounds 0-sentinel and the rounds:Infinity sentinel are
        // both GONE).
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: OWNER,
            targetName: OWNER,
            effects: [{ type: 'remove_active_buff', buffName: BUFF_NAME }],
            campaignName,
            rounds: 10,
            until: 'combat',
        });

        // Exact log bytes incl em-dash and armed-target tail.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'summons',
            characterName: OWNER,
            summonName: BUFF_NAME,
            summonSource: 'spell',
            description: `${OWNER} casts ${BUFF_NAME} (slot level 3) — a floating spectral force appears within 60 feet (${MARKER}). Force lasts 10 rounds (authored 1 minute at 1 round = 6 seconds; a new combat or a rest ends it earlier) or until concentration breaks. Target within 5 ft of the force gate: checked.`,
            summonedCreatures: [MARKER],
            timestamp: STAMP_MS,
        });

        // 60-ft appear gate goes through isWithinRange (repo rule, #1384) —
        // never a hand-rolled distance. (Round consumption is pinned by
        // activatedRound: 1 above; the recast test pins drop-then-write order.)
        expect(isWithinRange).toHaveBeenCalledTimes(1);
        expect(isWithinRange).toHaveBeenCalledWith(OWNER, 'Thug 1', 60);
    });

    it('5e disk row + coercion: slotLevel 0 -> spell.level 2, caller formula passes through verbatim, concentration false from disk; appears gate across armed/out/no-target branches', async () => {
        const rows = [
            { name: 'armed+in', cs: armedCs(), near: true, tail: 'Target within 5 ft of the force gate: checked.', appearsInRange: true, gateCalls: 1 },
            { name: 'armed+out', cs: armedCs(), near: false, tail: 'Target within 5 ft of the force gate: out of range.', appearsInRange: false, gateCalls: 1 },
            { name: 'no-target', cs: { creatures: [{ name: OWNER }] }, near: true, tail: 'No target armed — immediate melee spell attack skipped until a target is armed.', appearsInRange: true, gateCalls: 0 },
        ];
        for (const row of rows) {
            [addEntry, isWithinRange, getCombatContext, getCurrentCombatRound, addExpiration].forEach((m) => m.mockClear());
            armStore();
            getCombatContext.mockResolvedValue(row.cs);
            isWithinRange.mockResolvedValue(row.near);

            const buff = await activateSpiritualWeaponForce(spell5eDisk, playerStats, campaignName, { slotLevel: 0, formula: '1d8 + 3' });

            expect(buff, row.name).toEqual({
                name: BUFF_NAME,
                effect: FORCE_EFFECT,
                spell: BUFF_NAME,
                duration: '1 minute',
                concentration: false,
                slotLevel: 2,
                // Caller-supplied resolved formula (noSavePath finalFormula — the
                // '+ MOD' token folded at the roll/bake lane) passes through
                // verbatim. The service NEVER defaults/fabricates a formula
                // (ledger #7 Shape A — the retired '1d8 + 3' default is GONE).
                damageFormula: '1d8 + 3',
                damageType: 'Force',
                forceMarkerName: MARKER,
                moveRangeFt: 20,
                attackRangeFt: 5,
                appearsRangeFt: 60,
                appearsInRange: row.appearsInRange,
                activatedRound: 1,
            });
            expect(store.writes.map((w) => w.id), row.name).toEqual([`${OWNER}|activeBuffs`]);
            expect(addEntry, row.name).toHaveBeenCalledWith(campaignName, {
                type: 'summons',
                characterName: OWNER,
                summonName: BUFF_NAME,
                summonSource: 'spell',
                description: `${OWNER} casts ${BUFF_NAME} (slot level 2) — a floating spectral force appears within 60 feet (${MARKER}). Force lasts 10 rounds (authored 1 minute at 1 round = 6 seconds; a new combat or a rest ends it earlier) or until concentration breaks. ${row.tail}`,
                summonedCreatures: [MARKER],
                timestamp: STAMP_MS,
            });
            expect(isWithinRange, row.name).toHaveBeenCalledTimes(row.gateCalls);
        }
    });

    it('ledger #7 Shape A: empty/missing formula is a corrupt face — LOUD refusal + honest null damageFormula (no fabricated 1d8 + 3)', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const buff = await activateSpiritualWeaponForce(spell5eDisk, playerStats, campaignName, { slotLevel: 2, formula: '' });
            // The validate-first guard fired, naming the defect.
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[spiritualWeaponService] activateSpiritualWeaponForce received no damage formula'));
            // Honest absence: the buff still lands (full 14-key shape) with NO
            // damage formula — never the fabricated '1d8 + 3' (B5-13 no-fallback).
            expect(buff.damageFormula).toBeNull();
            expect(Object.keys(buff)).toHaveLength(14);
        } finally {
            errSpy.mockRestore();
        }
    });

    it('G4 canonical law: the 5e minute-clause phrasing also arms finite 10+marker; non-clause durations are loud no-stamp', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // Arm 1 — 5e disk phrasing ('1 minute') through the canonical
            // ladder parser: FINITE 10 rounds + until:'combat' marker (the
            // full envelope incl. effects/caster is pinned in the 2024-arm
            // test above; this arm proves the second disk phrasing).
            armStore();
            await activateSpiritualWeaponForce(spell5eDisk, playerStats, campaignName, { slotLevel: 2, formula: '1d8 + 3' });
            expect(addExpiration).toHaveBeenCalledTimes(1);
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 10, until: 'combat' }));

            // Arm 2 — LANE G4 flip (was the retired fn's N_rounds passthrough):
            // sub-minute and absent/unparseable durations arm NOTHING here and
            // are LOUD (D6=A: the retired parseDurationRounds branch is deleted,
            // never kept; no-fallbacks / MA-1215 never-fabricate-a-clock). Both
            // ruleset disk Spiritual Weapon rows author a 1-minute duration, so
            // no live row feeds any other shape through this lane.
            for (const duration of ['3_rounds', 'Instantaneous']) {
                [addExpiration].forEach((m) => m.mockClear());
                armStore();
                await activateSpiritualWeaponForce({ ...spell5eDisk, duration }, playerStats, campaignName, { slotLevel: 2, formula: '1d8 + 3' });
                expect(addExpiration, duration).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalledWith(expect.stringContaining(`[spiritualWeaponService:duration-unparseable] "${duration}"`));
            }
        } finally {
            errSpy.mockRestore();
        }
    });

    it('recast on a stateful store: drops only the queued force expiry (survivor preserved), writes before the buff write, and second recast skips the no-op expiry write', async () => {
        const survivor = { target: 'Thug 1', effects: [{ type: 'remove_condition', condition: 'Prone' }] };
        const forceExpiry = { target: OWNER, effects: [{ type: 'remove_active_buff', buffName: BUFF_NAME }], expiryRounds: 10, until: 'combat' };
        const unrelated = { name: 'Bless', effect: 'bless' };
        armStore({ expirations: [forceExpiry, survivor], buffs: [unrelated] });

        await activateSpiritualWeaponForce(spell2024Disk, playerStats, campaignName, { slotLevel: 2, formula: '1d8 + 3' });

        expect(store.writes.map((w) => w.id)).toEqual([`${OWNER}|pendingExpirations`, `${OWNER}|activeBuffs`]);
        // Survivor kept by identity; force expiry dropped.
        expect(store.writes[0].value).toEqual([survivor]);
        expect(store.writes[0].value[0]).toBe(survivor);
        // Unrelated buff kept; force appended.
        expect(store.writes[1].value).toEqual([unrelated, expect.objectContaining({ effect: FORCE_EFFECT })]);
        expect(store.writes[1].value[0]).toBe(unrelated);

        // Second cast on the SAME stateful store: expirations now hold only the
        // survivor -> kept.length === stored.length -> NO further expiry write,
        // and activeBuffs keeps exactly one force (same-name filter).
        await activateSpiritualWeaponForce(spell2024Disk, playerStats, campaignName, { slotLevel: 2, formula: '1d8 + 3' });

        expect(store.writes.filter((w) => w.id === `${OWNER}|pendingExpirations`)).toHaveLength(1);
        const lastBuffs = store.writes[store.writes.length - 1].value;
        expect(lastBuffs.filter((b) => b.name === BUFF_NAME)).toHaveLength(1);
        expect(addExpiration).toHaveBeenCalledTimes(2);
    });
});

describe('getSpiritualWeaponForce', () => {
    it('selects by name AND effect identity — null on partial match, malformed store; exact object on match', () => {
        armStore({ buffs: [] });
        expect(getSpiritualWeaponForce(playerStats, campaignName)).toBeNull();

        store.state[`${OWNER}|activeBuffs`] = 'not-an-array';
        expect(getSpiritualWeaponForce(playerStats, campaignName)).toBeNull();

        store.state[`${OWNER}|activeBuffs`] = [
            { name: BUFF_NAME, effect: 'other_effect' },
            { name: 'Other', effect: FORCE_EFFECT },
        ];
        expect(getSpiritualWeaponForce(playerStats, campaignName)).toBeNull();

        const force = { name: BUFF_NAME, effect: FORCE_EFFECT, damageFormula: '1d8 + 3' };
        store.state[`${OWNER}|activeBuffs`] = [{ name: 'Bless' }, force];
        expect(getSpiritualWeaponForce(playerStats, campaignName)).toBe(force);
    });
});

describe('buildSpiritualWeaponForceAttack', () => {
    it('builds the exact full-set spell-attack descriptor consumed by the rollAttack/normalizeAutoDamage lanes', () => {
        const atk = buildSpiritualWeaponForceAttack(playerStats, { damageFormula: '2d8 + 3' });
        expect(atk).toEqual({
            name: 'Spiritual Weapon: Move & Attack',
            attackType: 'spell',
            school: 'Evocation',
            isRanged: false,
            range: '5_ft',
            toHit: 9,
            hitBonus: 9,
            hitBonusFormula: 'To Hit Bonus = Wisdom Modifier (3) + Proficiency (6)',
            damage: '2d8 + 3',
            damageType: 'Force',
            damageFormula: 'Damage Formula = 2d8 + 3 (Force)',
            autoDamageFormula: '2d8 + 3',
            autoDamageName: BUFF_NAME,
            abilityName: 'Wisdom',
            actionType: 'Bonus Action',
            isSpiritualWeapon: true,
        });
    });

    it('coerces missing spellAbilities/proficiency to 0 on frozen bare inputs (force carries a formula)', () => {
        // Full-set descriptor shape is pinned in the test above; this arm
        // proves only the || coercion defaults survive frozen bare inputs.
        // Ledger #7 (Shape A): the force NOW carries a formula — the retired
        // '1d8 + 3' default is GONE, so the coercion arm supplies one.
        const atk = buildSpiritualWeaponForceAttack(Object.freeze({ name: OWNER }), Object.freeze({ damageFormula: '1d8 + 3' }));
        expect(atk.toHit).toBe(0);
        expect(atk.hitBonus).toBe(0);
        expect(atk.hitBonusFormula).toBe('To Hit Bonus = Wisdom Modifier (0) + Proficiency (0)');
        expect(atk.damage).toBe('1d8 + 3');
        expect(atk.damageFormula).toBe('Damage Formula = 1d8 + 3 (Force)');
    });

    it('ledger #7 Shape A: a force with no damage formula refuses LOUDLY — null, never a fabricated 1d8 + 3', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const atk = buildSpiritualWeaponForceAttack(Object.freeze({ name: OWNER }), Object.freeze({}));
            expect(atk).toBeNull();
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('buildSpiritualWeaponForceAttack: the force carries no damageFormula'));
        } finally {
            errSpy.mockRestore();
        }
    });
});

describe('resolveSpiritualWeaponMoveAndAttack', () => {
    it('refuses every gate with exact spiritual_weapon_refused bytes and writes nothing', async () => {
        const rows = [
            { name: 'no-force', buffs: [], cs: armedCs(), round: 2, near: true, message: `${OWNER} has no active Spiritual Weapon force — cast Spiritual Weapon first.` },
            { name: 'already-moved', buffs: [baseForce()], cs: armedCs(), round: 2, near: true, latch: 2, message: `The Spiritual Weapon force has already moved and attacked this turn (2).` },
            { name: 'no-target', buffs: [baseForce()], cs: { creatures: [{ name: OWNER, targetName: null }] }, round: 2, near: true, message: `${OWNER} has no target armed for the Spiritual Weapon attack — arm a target on the initiative card first.` },
            { name: 'out-of-range', buffs: [baseForce()], cs: armedCs(), round: 2, near: false, message: `Thug 1 is not within 5 feet of the Spiritual Weapon force.`, gateArgs: ['Thug 1', MARKER, 5] },
            { name: 'marker-coercion', buffs: [{ name: BUFF_NAME, effect: FORCE_EFFECT, activatedRound: 1 }], cs: armedCs(), round: 2, near: false, message: `Thug 1 is not within 5 feet of the Spiritual Weapon force.`, gateArgs: ['Thug 1', BUFF_NAME, 5] },
            { name: 'dead-target', buffs: [baseForce()], cs: { creatures: [{ name: OWNER, targetName: 'Thug 1' }, { name: 'Thug 1', currentHp: 0 }] }, round: 2, near: true, message: `Thug 1 is dead — choose a living target within 5 feet of the force.` },
        ];
        for (const row of rows) {
            [addEntry, isWithinRange, getCombatContext, getCurrentCombatRound].forEach((m) => m.mockClear());
            const buffs = row.buffs.map((b) => ({ ...b }));
            if (row.latch) buffs[0].lastMoveRound = row.latch;
            armStore({ buffs });
            getCombatContext.mockResolvedValue(row.cs);
            isWithinRange.mockResolvedValue(row.near);
            getCurrentCombatRound.mockReturnValue(row.round);

            const res = await resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName);

            expect(res, row.name).toEqual({ refused: true, message: row.message });
            expect(addEntry, row.name).toHaveBeenCalledWith(campaignName, refusalEnvelope(row.message));
            expect(store.writes, row.name).toEqual([]);
            if (row.gateArgs) expect(isWithinRange, row.name).toHaveBeenCalledWith(...row.gateArgs);
        }
    });

    // Class C #1081 (the #1076 guardian HP-gate family extension — the
    // NaN-GATE W2(c) sibling, HP truth §2: PC = runtime currentHitPoints,
    // monster = combat-summary currentHp): the retired `?? 1` alive-gate tail
    // fabricated an ALIVE verdict for a target row with no currentHp face
    // (the old :507 "keeps it attackable" pin) — the repeat attack proceeded
    // on the fabrication (latch + move log + attack). Now validate-first:
    // unresolved ⇒ loud console.error + the lane's pinned refusal channel,
    // ZERO state writes.
    it('Class C #1081: a target row with NO currentHp face refuses LOUDLY — refusal row, no latch, never a fabricated alive verdict', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            armStore({ buffs: [baseForce()] });
            getCombatContext.mockResolvedValue({ creatures: [{ name: OWNER, targetName: 'Thug 1' }, { name: 'Thug 1' }] });
            getCurrentCombatRound.mockReturnValue(2);

            const res = await resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName);

            expect(errSpy).toHaveBeenCalledWith(
                '[spiritualWeaponService] Refusing Move & Attack — target HP face unresolved (HP truth §2: PC = runtime currentHitPoints, monster = combat-summary currentHp; never fabricate an alive verdict):',
                'Thug 1', { name: 'Thug 1' },
            );
            const message = `Thug 1's hit points could not be resolved — the repeat attack is refused rather than fabricate whether the target lives (GM repair the target's HP, then press again).`;
            expect(res).toEqual({ refused: true, message });
            expect(addEntry).toHaveBeenCalledWith(campaignName, refusalEnvelope(message));
            // The refusal precedes the latch write AND the move log — zero writes.
            expect(store.writes).toEqual([]);
        } finally {
            errSpy.mockRestore();
        }
    });

    it('ledger #7 Shape A: a force that passes every gate but carries NO damage formula refuses the repeat attack LOUDLY — no latch, no move log, no fabricated attack', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // A force with no damageFormula (corrupt record) — passes the
            // no-force / already-moved / no-target / dead-target / range gates,
            // then the attack build refuses.
            armStore({ buffs: [{ name: BUFF_NAME, effect: FORCE_EFFECT, forceMarkerName: MARKER, attackRangeFt: 5, moveRangeFt: 20, activatedRound: 1 }] });
            getCombatContext.mockResolvedValue(armedCs());
            getCurrentCombatRound.mockReturnValue(2);

            const res = await resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName);

            const message = `${OWNER}'s Spiritual Weapon force carries no damage formula — the repeat attack is refused (investigate the force record).`;
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('buildSpiritualWeaponForceAttack: the force carries no damageFormula'));
            expect(res).toEqual({ refused: true, message });
            expect(addEntry).toHaveBeenCalledWith(campaignName, refusalEnvelope(message));
            // The refusal precedes the latch write AND the move log — zero writes.
            expect(store.writes).toEqual([]);
        } finally {
            errSpy.mockRestore();
        }
    });

    it('resolves the armed target from campaign lastAttack when the card target is empty, and refuses a self-armed lastAttack', async () => {
        armStore({ buffs: [baseForce()], lastAttack: { targetName: 'Thug 1' } });
        getCombatContext.mockResolvedValue({ creatures: [{ name: OWNER, targetName: null }] });
        getCurrentCombatRound.mockReturnValue(2);

        const res = await resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName);
        expect(res.targetName).toBe('Thug 1');
        expect(res.attack.hitBonus).toBe(9);
        expect(isWithinRange).toHaveBeenCalledWith('Thug 1', MARKER, 5);

        // Self-armed lastAttack must not enable a self-attack (targetName === caster).
        store.state['campaign|lastAttack'] = { targetName: OWNER };
        getCurrentCombatRound.mockReturnValue(3);
        const res2 = await resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName);
        expect(res2).toEqual({ refused: true, message: `${OWNER} has no target armed for the Spiritual Weapon attack — arm a target on the initiative card first.` });
    });

    it('success latches lastMoveRound in the store payload (clone, not the read ref), logs the 20-ft move exactly, and never re-stamps expiry', async () => {
        const unrelated = { name: 'Bless', effect: 'bless' };
        const force = baseForce();
        armStore({ buffs: [unrelated, force] });
        // Target carries an honest currentHp face — the retired `?? 1`
        // no-currentHp fabrication ("keeps it attackable", the old :507 pin)
        // is a LOUD refusal now (Class C #1081, pinned in the
        // target-HP-gate test below).
        getCombatContext.mockResolvedValue({ creatures: [{ name: OWNER, targetName: 'Thug 1' }, { name: 'Thug 1', currentHp: 32 }] });
        getCurrentCombatRound.mockReturnValue(2);

        const res = await resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName);

        // Success envelope; the attack descriptor full-set is pinned in the
        // buildSpiritualWeaponForceAttack lane — here we pin only that the
        // success path wires the builder with the force's formula.
        expect(res.targetName).toBe('Thug 1');
        expect(res.attack).toMatchObject({
            name: 'Spiritual Weapon: Move & Attack',
            toHit: 9,
            hitBonus: 9,
            damage: '1d8 + 3',
            damageType: 'Force',
            isSpiritualWeapon: true,
        });

        // Write census: exactly one latch write, full-set buff map.
        expect(store.writes.map((w) => w.id)).toEqual([`${OWNER}|activeBuffs`]);
        const written = store.writes[0].value;
        expect(written).toEqual([unrelated, { ...force, lastMoveRound: 2 }]);
        expect(written[0]).toBe(unrelated);
        expect(written[1]).not.toBe(force);

        // #1420 flipped pin (shared-reference law, fix#1536 family): the service
        // used to mutate the store-read buff object in place pre-clone (old :179).
        // It now clones FIRST — the live store ref (strict store.get hands back
        // state[id] by identity) stays UNTOUCHED, and the latch lands only on the
        // cloned object persisted via the setRuntimeValue map write.
        expect(force.lastMoveRound).toBeUndefined();
        expect(store.state[`${OWNER}|activeBuffs`][1]).not.toBe(force);
        expect(store.state[`${OWNER}|activeBuffs`][1]).toEqual({ ...force, lastMoveRound: 2 });

        expect(isWithinRange).toHaveBeenCalledTimes(1);
        expect(isWithinRange).toHaveBeenCalledWith('Thug 1', MARKER, 5);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: OWNER,
            abilityName: 'Spiritual Weapon: Move & Attack',
            description: `${OWNER} moved the Spiritual Weapon force up to 20 feet and repeated the melee spell attack against Thug 1 (within 5 ft of the force; range gate pass).`,
            targetName: 'Thug 1',
            timestamp: STAMP_MS,
        });
        // Move lane never touches the expiration queue.
        expect(addExpiration).not.toHaveBeenCalled();
    });
});

// ── A12 edition-lens sweep (2026-12-20) — corrupt/missing duration faces ──
// The Spiritual Weapon rows are EDITION-DIVERGENT (5e '1 minute'/concentration
// FALSE vs 2024 'Concentration, up to 1 minute'/concentration TRUE — PHB 2024
// p.319, book-verified; the disk rows match the books). The retired
// `spell.duration || 'Concentration, up to 1 minute'` default launders the
// 2024 claim onto a 5e-shaped corrupt row — the barkskin/forcecage defect
// class (A7/A9-w2). resolveSpiritualWeaponDuration validates first: LOUD +
// honest absence (null claim, no clock); the concentration flag rides its OWN
// byte and is never laundered either way (forcecage FACET-3 law).
describe('A12 corrupt/missing duration faces (B5-13 validate-first)', () => {
    const corruptFaces = [
        ['undefined', undefined],
        ['null', null],
        ['non-string number', 3600],
        ['empty string', ''],
        ['whitespace string', '   '],
    ];

    it.each(corruptFaces)('duration %s: NO claim + NO clock + loud; buff still lands; log rides the honest-absence note', async (_label, duration) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            armStore();
            // 5e-shaped corrupt row: concentration FALSE — the fabricated
            // default would have claimed 'Concentration, ...' on this face.
            const buff = await activateSpiritualWeaponForce(
                { ...spell5eDisk, duration },
                playerStats, campaignName, { slotLevel: 2, formula: '1d8 + 3' }
            );

            // The validate-first guard fired, naming the raw face.
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[spiritualWeaponService] Missing/invalid spell.duration'));
            // Honest absence: the buff still lands (full 14-key shape) with NO
            // duration claim; the concentration flag rides its OWN byte (false
            // here — never laundered to true by the fabricated label).
            expect(buff.duration).toBeNull();
            expect(buff.concentration).toBe(false);
            expect(Object.keys(buff)).toHaveLength(14);
            // NO clock armed + exactly ONE console.error (the gate prevents a
            // double-log under "Unparseable" — the forcecage A9-w2 shape).
            expect(addExpiration).not.toHaveBeenCalled();
            expect(errSpy).toHaveBeenCalledTimes(1);
            // The cast still logs, riding the honest-absence note — never a
            // fabricated duration claim, never "null".
            expect(addEntry).toHaveBeenCalledTimes(1);
            const note = addEntry.mock.calls[0][1].description;
            expect(note).toContain('Force lasts until concentration breaks or the next initiative roll.');
            expect(note).not.toContain('Concentration, up to 1 minute');
            expect(note).not.toContain('null');
        } finally {
            errSpy.mockRestore();
        }
    });

    it('healthy data is byte-identical: the validated label IS the disk byte (claim + clock unchanged)', async () => {
        // Non-regression guard for the A12 fix: a VALID authored duration
        // passes through verbatim — the 5e row's '1 minute' claim stamps as
        // authored and arms the finite 10+marker clock (the full envelope is
        // pinned by the 2024-arm test above).
        const buff = await activateSpiritualWeaponForce(spell5eDisk, playerStats, campaignName, { slotLevel: 2, formula: '1d8' });
        expect(buff.duration).toBe('1 minute');
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 10, until: 'combat' }));
    });
});

// ── fixpass#1085 — corrupt/missing slot-level face (B5-13 validate-first) ──
// The retired `slotLevel || spell.level || 2` tail fabricated a literal slot
// level 2 (the spell's book level) for a corrupt row/caller with no slot
// face — the owner's 2026-12-22 shape ruling applied the file's OWN #1063
// idiom (the ledger #7 formula / A12 duration twins above): validate-first
// ⇒ LOUD console.error + honest null. The falsy-0 coercion to spell.level is
// the PINNED family contract and stays (pinned in the coercion test above:
// slotLevel 0 -> spell.level 2); only the `|| 2` fabrication is gone.
describe('corrupt/missing slot-level face (B5-13 validate-first, fixpass#1085)', () => {
    const corruptSlotFaces = [
        ['slotLevel undefined + spell.level undefined', undefined, undefined],
        ['slotLevel null + spell.level null', null, null],
        // The falsy-0 coercion resolves to nothing when the row ALSO lacks a
        // level — unresolved (the primalCompanion 'equally unresolvable'
        // precedent), never a silent null and never the fabricated 2.
        ['slotLevel 0 + spell.level missing (unresolved after the falsy-0 coercion)', 0, undefined],
    ];

    it.each(corruptSlotFaces)('%s: LOUD refusal + honest null slotLevel (no fabricated 2); the buff still lands; the log rides the honest-absence claim', async (_label, slotLevel, spellLevel) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            armStore();
            const buff = await activateSpiritualWeaponForce(
                { ...spell5eDisk, level: spellLevel },
                playerStats, campaignName, { slotLevel, formula: '1d8 + 3' }
            );

            // The validate-first guard fired, naming the raw faces.
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('activateSpiritualWeaponForce received no slot level'));
            expect(errSpy).toHaveBeenCalledTimes(1);
            // Honest absence: the buff still lands (full 14-key shape) with NO
            // slot level — never the fabricated 2 (B5-13 no-fallback).
            expect(buff.slotLevel).toBeNull();
            expect(Object.keys(buff)).toHaveLength(14);
            // The cast still logs, riding the honest-absence claim — never a
            // bare "null", never the fabricated "(slot level 2)".
            expect(addEntry).toHaveBeenCalledTimes(1);
            const note = addEntry.mock.calls[0][1].description;
            expect(note).toContain('slot level unresolved');
            expect(note).not.toContain('null');
            expect(note).not.toContain('(slot level 2)');
        } finally {
            errSpy.mockRestore();
        }
    });
});
