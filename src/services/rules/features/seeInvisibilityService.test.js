// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// seeInvisibilityService lane contract — triggerSeeInvisibility is the ONLY export and the
// SOLE production producer of the 'see_invisibility' temp_buff envelope (thirdEyeHandler.js
// is a SEPARATE producer of its own buff rows, owned by thirdEyeHandler.test.js).
// Downstream is cited-not-re-owned: buff write + toggle log -> buffHandler.advanced-
// effects.test.js; initiative-roll clear seam -> useInitiativeEffects.buffClearing.test.js.
// Caller boundary: triggerSpells.js handleSeeInvisibility (:79-85) PRE-GATES the same
// lowercase name, spreads all 5 args, and DISCARDS the result — the service's case-gate
// and its silent name-gate null are drift pins for that double gate; the spellCastService
// specs mock this module away (dispatch only), so all producer behavior is pinned HERE.
// Cast payloads are read from disk (public/data spells.json, both rulesets) — nothing
// invented; the envelope stamps the 5e-form casting_time '1 action' for BOTH rulesets
// (hardcoded honest pin: the 2024 disk row says 'Action', but the service never reads it).
// No clocks (zero Date.now/setTimeout), zero runtime-store writes; the heavy automation
// engine is the only collaborator — the strict fake below records full arg tuples and
// THROWS on any unqueued invocation. console.error is spied AND silenced for the whole
// suite (beforeEach), so "console untouched" assertions are strict and runs are quiet.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';
import { triggerSeeInvisibility } from './seeInvisibilityService.js';

let handlerCalls;
let handlerQueue;

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(async (...args) => {
        handlerCalls.push(args);
        if (handlerQueue.length === 0) {
            throw new Error('unexpected executeHandler invocation: queue empty');
        }
        const outcome = handlerQueue.shift();
        if (outcome instanceof Error) throw outcome;
        return outcome;
    }),
}));

const CAMPAIGN = 'TestCampaign';
const MAP = 'testMap';

// Disk rows are the canonical cast payload: name byte-exact 'See Invisibility' in both
// rulesets — the near-miss gate neighbour is 'Invisibility' (lv2 Illusion, Touch).
const DISK_SEE_5E = spells5e.find((s) => s.name === 'See Invisibility');
const DISK_SEE_2024 = spells2024.find((s) => s.name === 'See Invisibility');

const EXPECTED_AUTOMATION = {
    type: 'temp_buff',
    effect: 'see_invisibility',
    duration: '1_hour',
    action: 'action',
    casting_time: '1 action', // 5e-form byte stamped for BOTH rulesets (honest pin)
};

describe('seeInvisibilityService', () => {
    let consoleSpy;
    let playerStats;

    beforeEach(() => {
        handlerCalls = [];
        handlerQueue = [];
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        playerStats = { name: 'Wizard' };
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    it('disk precondition: a byte-exact "See Invisibility" row exists in both rulesets', () => {
        expect(DISK_SEE_5E, '5e disk row must exist').toBeTruthy();
        expect(DISK_SEE_2024, '2024 disk row must exist').toBeTruthy();
    });

    describe('triggerSeeInvisibility', () => {
        it('golden path: stamps the exact envelope, forwards 4 args, returns the handler result by identity', async () => {
            const spell = { ...DISK_SEE_5E };
            const resultEnvelope = { type: 'popup', payload: { type: 'automation_info' } };
            handlerQueue.push(resultEnvelope);

            const result = await triggerSeeInvisibility(spell, {}, playerStats, CAMPAIGN, MAP);

            expect(handlerCalls).toHaveLength(1);
            const [action, statsArg, campaignArg, mapArg] = handlerCalls[0];
            expect(handlerCalls[0]).toHaveLength(4); // exact 4-arg forwarding
            expect(Object.keys(action)).toEqual(['name', 'automation', 'spell', 'spellSlotLevel']);
            expect(Object.keys(action.automation)).toEqual(['type', 'effect', 'duration', 'action', 'casting_time']);
            expect(action.automation).toEqual(EXPECTED_AUTOMATION);
            expect(action.name).toBe('See Invisibility');
            expect(action.spellSlotLevel).toBe(2); // disk lv2 via spell.level — guarded, no ||2 fabrication
            expect(action.spell).toBe(spell); // passthrough by identity
            expect(statsArg).toBe(playerStats);
            expect(campaignArg).toBe(CAMPAIGN);
            expect(mapArg).toBe(MAP);
            expect(result).toBe(resultEnvelope); // passthrough identity (caller discards it)
            expect(spell).toEqual(DISK_SEE_5E); // input purity: the spell object is not mutated
            expect(consoleSpy).not.toHaveBeenCalled();
        });

        it('accepts any casing of the gate name but always stamps the canonical "See Invisibility"', async () => {
            handlerQueue.push({ type: 'popup' });

            await triggerSeeInvisibility({ name: 'sEe iNvIsIbIlItY', level: 2 }, {}, playerStats, CAMPAIGN, MAP);

            expect(handlerCalls).toHaveLength(1);
            const [action] = handlerCalls[0];
            expect(action.name).toBe('See Invisibility');
            expect(action.automation).toEqual(EXPECTED_AUTOMATION);
        });

        // One row per DISTINCT reject path of `(spell.name || '').toLowerCase() !== 'see invisibility'`:
        // a mismatching string, the no-trim contract, and the nullish `|| ''` swallow
        // (null/''/0 all take the identical swallow path — one representative suffices).
        it.each([
            ['Invisibility', 'near-miss disk name (lv2 Illusion, Touch)'],
            [' See Invisibility ', 'no-trim gate: padded exact name rejected'],
            [undefined, 'nullish name swallowed by (name || "")'],
        ])('name-gate rejects %s: null result, zero handler calls, zero console bytes', async (name) => {
            const result = await triggerSeeInvisibility({ name, level: 2 }, {}, playerStats, CAMPAIGN, MAP);

            expect(result).toBeNull();
            expect(handlerCalls).toHaveLength(0);
            expect(consoleSpy).not.toHaveBeenCalled(); // silent-null guard
        });

        it('spellSlotLevel: level 0 flows through as the real 0 — never fabricated to 2 (no ||2 tail)', async () => {
            handlerQueue.push({ type: 'popup' });

            await triggerSeeInvisibility({ name: 'See Invisibility', level: 0 }, {}, playerStats, CAMPAIGN, MAP);

            expect(handlerCalls).toHaveLength(1);
            expect(handlerCalls[0][0].spellSlotLevel).toBe(0);
        });

        it('missing level: loud refusal — throws with logged prefix, zero handler calls', async () => {
            await expect(triggerSeeInvisibility({ name: 'See Invisibility' }, {}, playerStats, CAMPAIGN, MAP))
                .rejects.toThrow('spell level is required for see invisibility');
            expect(consoleSpy).toHaveBeenCalledWith('[seeInvisibility] triggerSeeInvisibility: spell level is missing');
            expect(handlerCalls).toHaveLength(0);
        });

        it('handler rejection: returns null, logs the exact prefix with the identical Error instance', async () => {
            const err = new Error('Handler failed: see-invisibility-token');
            handlerQueue.push(err);

            const result = await triggerSeeInvisibility({ ...DISK_SEE_2024 }, {}, playerStats, CAMPAIGN, MAP);

            expect(result).toBeNull();
            expect(handlerCalls).toHaveLength(1);
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy.mock.calls[0][0]).toBe('[seeInvisibility] Failed to execute See Invisibility handler:');
            expect(consoleSpy.mock.calls[0][1]).toBe(err);
        });
    });
});