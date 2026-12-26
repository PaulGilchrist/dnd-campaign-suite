// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// smiteOfProtectionService lane — post-cast DISPATCHER for Oath of Devotion's
// Smite of Protection. Sole real-body owner: every spellCastService lane vi.mocks
// this module, so this file pins all behavior of the service itself. Sole production
// caller: spellCastService/execution/index.js — fire-and-forget with .catch, so the
// rethrow on handler rejection is the only failure signal that lane sees (pinned
// below with the IDENTICAL Error instance + loop-stop). spellUtils.isDivineSmite
// stays REAL (unmocked): the case-insensitive exact-name gate is proven through the
// real comparison with real near-miss names.
// Disk row (public/data/2024/classes.json, Paladin > Oath of Devotion): class feature
// 'Smite of Protection' (level 15, passive) — "Whenever you cast Divine Smite, you and
// your allies have Half Cover while in your Aura of Protection until start of next
// turn." No dice/damage in this lane; the half-cover buff and the 'until start of next
// turn' expiry live in smiteOfProtectionHandler (its own test file). This lane
// dispatches one envelope per post_cast_smite_cover passive:
// { name, automation: { type, casting_time } } — casting_time passes through or
// ||-coerces to 'passive' (the disk byte). NO-CLOCK clean: no Date.now/setTimeout in
// the body.
// Strict fake: executeHandler records FULL arg tuples and THROWS when dispatched beyond
// its explicit stub budget — 'never dispatches' claims are load-bearing, not count-zero
// vacuity.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const CAMPAIGN = 'test-campaign';
const MAP = 'testMap';

vi.mock('../../automation/index.js', () => ({ executeHandler: vi.fn() }));

import { executeHandler } from '../../automation/index.js';
import {
    triggerSmiteOfProtection,
} from './smiteOfProtectionService.js';

// ── Recorder state (re-seeded explicitly every test; vitest-4 retains impls) ──
let calls;   // full executeHandler arg tuples [action, stats, campaign, map]
let budget;  // stub queue: { value } | { reject: true, error }

function strictExecuteHandler(...args) {
    calls.push(args);
    if (budget.length === 0) {
        throw new Error('executeHandler dispatched beyond stubbed budget');
    }
    const next = budget.shift();
    if (next.reject) return Promise.reject(next.error);
    return Promise.resolve(next.value);
}

function cover(name, castingTime) {
    const passive = { type: 'post_cast_smite_cover', name, casting_time: castingTime, hasAutomation: true };
    if (castingTime === undefined) delete passive.casting_time;
    return passive;
}

let consoleError;

beforeEach(() => {
    vi.resetAllMocks();
    calls = [];
    budget = [];
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    executeHandler.mockImplementation(strictExecuteHandler);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('smiteOfProtectionService', () => {
    it('filter keeps exactly the post_cast_smite_cover rows in array order; casting_time passes through or ||-coerces to passive; full envelope, identity pass-through, input unpolluted, results by identity', async () => {
        const A = { seq: 'a' };
        const B = { seq: 'b' };
        const C = { seq: 'c' };
        const D = { seq: 'd' };
        budget.push({ value: A }, { value: B }, { value: C }, { value: D });
        const passives = [
            { type: 'passive_buff', name: 'Aura of Protection' },
            cover('Smite of Protection', 'passive'),
            { type: 'post_cast_inspiring_smite', name: 'Inspiring Smite' },
            cover('Reaction Cover', '1 reaction'),
            cover('NoTime Cover'),
            cover('EmptyTime Cover', ''),
        ];
        const playerStats = { name: 'Paladin', automation: { passives } };

        const result = await triggerSmiteOfProtection(
            { name: 'Divine Smite', level: 1 }, { slotLevel: 3 }, playerStats, CAMPAIGN, MAP,
        );

        // the four covers ONLY, in array order; casting_time passthrough + coercion
        expect(calls.map(c => [c[0].name, c[0].automation.type, c[0].automation.casting_time])).toEqual([
            ['Smite of Protection', 'post_cast_smite_cover', 'passive'],
            ['Reaction Cover', 'post_cast_smite_cover', '1 reaction'],
            ['NoTime Cover', 'post_cast_smite_cover', 'passive'],
            ['EmptyTime Cover', 'post_cast_smite_cover', 'passive'],
        ]);
        // envelope contract — toEqual pins the exact key set (extra defined keys fail)
        expect(calls[0][0]).toEqual({
            name: 'Smite of Protection',
            automation: { type: 'post_cast_smite_cover', casting_time: 'passive' },
        });
        // caller arguments pass through by identity — no clone
        expect(calls[0][1]).toBe(playerStats);
        expect(calls[0][2]).toBe(CAMPAIGN);
        expect(calls[0][3]).toBe(MAP);
        // results returned by identity, in dispatch order
        expect(result).toHaveLength(4);
        expect(result[0]).toBe(A);
        expect(result[1]).toBe(B);
        expect(result[2]).toBe(C);
        expect(result[3]).toBe(D);
        // input purity: the passives array is byte-identical after dispatch
        expect(passives).toEqual([
            { type: 'passive_buff', name: 'Aura of Protection' },
            { type: 'post_cast_smite_cover', name: 'Smite of Protection', casting_time: 'passive', hasAutomation: true },
            { type: 'post_cast_inspiring_smite', name: 'Inspiring Smite' },
            { type: 'post_cast_smite_cover', name: 'Reaction Cover', casting_time: '1 reaction', hasAutomation: true },
            { type: 'post_cast_smite_cover', name: 'NoTime Cover', hasAutomation: true },
            { type: 'post_cast_smite_cover', name: 'EmptyTime Cover', casting_time: '', hasAutomation: true },
        ]);
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('nullish playerStats apex or missing/nullish passives take the loud arm — exact console bytes + throw, never a fabricated [], zero dispatch; non-array object slips the nullish guard to the native TypeError', async () => {
        const spell = { name: 'Divine Smite', level: 1 };
        const faces = [
            [null, 'Expected array, got undefined'],                     // nullish apex via `?.`
            [{ automation: { passives: null } }, 'Expected array, got null'],
            [{}, 'Expected array, got undefined'],                        // automation missing entirely
        ];
        for (const [playerStats, message] of faces) {
            await expect(triggerSmiteOfProtection(spell, { slotLevel: 1 }, playerStats, CAMPAIGN, MAP))
                .rejects.toThrow(message);
        }
        expect(consoleError.mock.calls).toEqual([
            ['[smiteOfProtectionService] Missing array:', undefined],
            ['[smiteOfProtectionService] Missing array:', null],
            ['[smiteOfProtectionService] Missing array:', undefined],
        ]);
        expect(calls).toHaveLength(0); // the getPassives call is OUTSIDE any try — throw precedes dispatch

        // Guard is nullish-only: a non-array object slips past it to the native .filter
        // TypeError, console untouched.
        consoleError.mockClear();
        await expect(triggerSmiteOfProtection(spell, { slotLevel: 1 }, { automation: { passives: {} } }, CAMPAIGN, MAP))
            .rejects.toThrow(TypeError);
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('name+slot gate: near-miss names, unspent slots and empty cover rosters return null with zero dispatch; the case-insensitive exact name fires on either slot face alone', async () => {
        const A = { seq: 'a' };
        const B = { seq: 'b' };
        budget.push({ value: A }, { value: B });
        const armedStats = () => ({ name: 'Paladin', automation: { passives: [cover('Smite of Protection', 'passive')] } });

        const nullFaces = [
            [{ name: 'Improved Divine Smite', level: 1 }, { slotLevel: 2 }, armedStats()], // name near-miss
            [{ name: 'Searing Smite', level: 2 }, { slotLevel: 2 }, armedStats()],          // name near-miss
            [{ name: 'Divine Smite ', level: 1 }, { slotLevel: 1 }, armedStats()],          // exact equality: trailing space fails
            [{ level: 1 }, { slotLevel: 1 }, armedStats()],                                 // missing name
            [{ name: 'Divine Smite', level: 0 }, { slotLevel: 0 }, armedStats()],            // both slot faces unspent
            [{ name: 'Divine Smite', level: 0 }, undefined, armedStats()],                   // metaCtx absent entirely
            [{ name: 'Divine Smite', level: 0 }, { slotLevel: -1 }, armedStats()],           // negative slot
            [{ name: 'Divine Smite', level: 1 }, { slotLevel: 1 }, { name: 'Paladin', automation: { passives: [] } }], // no covers → null collapse
        ];
        for (const [spell, metaCtx, playerStats] of nullFaces) {
            expect(await triggerSmiteOfProtection(spell, metaCtx, playerStats, CAMPAIGN, MAP)).toBeNull();
        }
        expect(calls).toHaveLength(0);

        // Positive faces — each OR arm fires independently
        expect(await triggerSmiteOfProtection({ name: 'divine smite', level: 0 }, { slotLevel: 3 }, armedStats(), CAMPAIGN, MAP)).toEqual([A]); // lowercase name + slot face alone
        expect(await triggerSmiteOfProtection({ name: 'Divine Smite', level: 1 }, undefined, armedStats(), CAMPAIGN, null)).toEqual([B]);       // spell-level face alone; null map passes through

        expect(calls).toHaveLength(2);
        expect(calls[1][3]).toBeNull();
        expect(consoleError).not.toHaveBeenCalled();
    });

    it('handler rejection: identical Error rethrown with exact console bytes, loop stops before the next cover', async () => {
        const ERR = new Error('handler exploded');
        budget.push({ reject: true, error: ERR });
        const playerStats = {
            name: 'Paladin',
            automation: { passives: [cover('First Cover', 'passive'), cover('Second Cover', 'passive')] },
        };

        await expect(triggerSmiteOfProtection(
            { name: 'Divine Smite', level: 1 },
            { slotLevel: 1 },
            playerStats,
            CAMPAIGN,
            MAP,
        )).rejects.toBe(ERR);

        expect(calls).toHaveLength(1); // second cover never dispatched
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(consoleError.mock.calls[0][0]).toBe('[smiteOfProtection] Failed to execute smite cover for First Cover:');
        expect(consoleError.mock.calls[0][1]).toBe(ERR);
    });

    it('null handler results are swallowed: all-null pool collapses to null, survivors kept by identity', async () => {
        const stats = () => ({ name: 'Paladin', automation: { passives: [cover('Smite of Protection', 'passive')] } });
        budget.push({ value: null });

        expect(await triggerSmiteOfProtection({ name: 'Divine Smite', level: 1 }, { slotLevel: 1 }, stats(), CAMPAIGN, MAP)).toBeNull();
        expect(calls).toHaveLength(1);

        const POPUP = { type: 'popup' };
        budget.push({ value: null }, { value: POPUP });
        const twoCoverStats = {
            name: 'Paladin',
            automation: { passives: [cover('Null Cover', 'passive'), cover('Popup Cover', 'passive')] },
        };
        const result = await triggerSmiteOfProtection({ name: 'Divine Smite', level: 1 }, { slotLevel: 1 }, twoCoverStats, CAMPAIGN, MAP);

        expect(result).toHaveLength(1);
        expect(result[0]).toBe(POPUP);
        expect(calls).toHaveLength(3);
    });
});