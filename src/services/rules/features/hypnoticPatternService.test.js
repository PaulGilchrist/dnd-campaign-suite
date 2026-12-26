// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// hypnoticPatternService lane — damage-break internals (SP-069).
// fixpass#1278 (S250 Class E, #1273 F8 cascade): the triggerHypnoticPattern
// PRODUCER export + its T1-T9 suite are DELETED — the sole production caller
// (the triggerSpells.js handleHypnoticPattern forwarder) was deleted in
// #1273 F8, orphaning the trigger; the live Hypnotic Pattern cast lane is
// modalSpells.handleHypnoticPatternEarly + HypnoticPatternModal (self-
// contained — #1273 F8 verified it imports no services). The LIVE export
// breakHypnoticPatternOnDamage stays — the damage-break wiring
// (applyDamage.js:18,902 + createCreatureHandlers.js:17,364) and this file
// remains its internals owner (cited by applyDamage.hypnotic-break.test.js
// + createCreatureHandlers.sp069.test.js).
//
// ZONE BOUNDARY (this spell is AREA 30-ft cube): the break lane stamps NO
// zone, NO te, NO duration/round/minute bytes — condition-strip only.
// Round-counter zone maturation (roundToSet/appliedRound+expiryRounds) is
// owned by zoneDurationClock #1332; trio WRITE + addExpiration +
// concentration by hypnoticPatternHandler.test.js (its header: 'we are the
// trio producer'); multi-target AoE picker lanes by the HypnoticPatternModal
// lanes (save-parity GOLD precedent #1365; picker boundary precedent
// cockatrice #1345). Expiry clears: shake lane is hypnotic_pattern_shake
// (SEPARATE module, sibling #1926 map); damage-break owns per-creature
// clear — tested HERE (internals) per applyDamage.hypnotic-break.test.js
// and createCreatureHandlers.sp069.test.js which cite this file.
//
// STANDARDS: argument-keyed strict store fake throws unknown reads + wrong
// campaign (#1372); exact write-budget tuples full-set incl arity —
// setRuntimeValue is 4-positional, no setRuntimeObject/skipSync touch in
// this lane (#1341 audit method); vi.resetAllMocks + explicit re-seed every
// beforeEach (#1312, vitest-4 clears factory impls — addEntry MUST be
// re-seedable or the fire-and-forget '.catch' in break derefs undefined);
// identical-instance console.error in the catch lane; console spy restored
// in afterEach; Date.now stubbed for log envelopes; marker exactly line 1
// (#1361).
//
// EXPORT MAP / caller evidence: breakHypnoticPatternOnDamage LIVE
// (applyDamage.js:18,902 + createCreatureHandlers.js:17,364).
// Dead exports: none (triggerHypnoticPattern DELETED #1278 — orphan after
// the #1273 F8 forwarder deletion).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { breakHypnoticPatternOnDamage } from './hypnoticPatternService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

describe('breakHypnoticPatternOnDamage (SP-069 damage-break internals)', () => {
    const CAMPAIGN = 'test-campaign';
    const FIXED_TS = 1735689600000;

    // #1372 form: argument-keyed strict store fake — unknown key/target or wrong-campaign
    // reads THROW instead of silently returning fixtures.
    const armStore = (targetName, stored) => {
        getRuntimeValue.mockImplementation((key, storeKey, campaign) => {
            if (campaign !== CAMPAIGN) throw new Error(`test-guard: unexpected campaign read '${campaign}'`);
            if (key !== targetName || storeKey !== 'activeConditions') throw new Error(`test-guard: unexpected store read '${key}.${storeKey}'`);
            return stored;
        });
    };

    let consoleSpy;

    beforeEach(() => {
        vi.resetAllMocks(); // #1312: reset + explicit re-seed so addEntry STILL returns a
        addEntry.mockResolvedValue(undefined); // Promise (the service .catch-es each result)
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(Date, 'now').mockReturnValue(FIXED_TS);
    });

    afterEach(() => {
        consoleSpy.mockRestore();
        Date.now.mockRestore();
    });

    // B1 full break: trio fingerprint (case-insensitive read, originals preserved byte-exact),
    // exact write-budget tuple (4-positional setRuntimeValue, arity incl.), and the EXACT
    // 4-entry addEntry budget (3 condition-removed in registry order + 1 automation row),
    // each entry deep-equal with fixed timestamp (#1341 audit method).
    it('strips exactly the hypno trio, preserves others, writes and logs exact budget', () => {
        armStore('Bandit 1', ['prone', 'Charmed', 'incapacitated', 'Poisoned', 'speed_zero']);

        const broke = breakHypnoticPatternOnDamage('Bandit 1', CAMPAIGN);

        expect(broke).toBe(true);
        expect(getRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('Bandit 1', 'activeConditions', ['prone', 'Poisoned'], CAMPAIGN);
        expect(addEntry).toHaveBeenCalledTimes(4);
        expect(addEntry.mock.calls).toEqual([
            [CAMPAIGN, { type: 'condition', action: 'removed', characterName: 'Bandit 1', condition: 'Charmed', reason: 'Took damage (Hypnotic Pattern)', timestamp: FIXED_TS }],
            [CAMPAIGN, { type: 'condition', action: 'removed', characterName: 'Bandit 1', condition: 'Incapacitated', reason: 'Took damage (Hypnotic Pattern)', timestamp: FIXED_TS }],
            [CAMPAIGN, { type: 'condition', action: 'removed', characterName: 'Bandit 1', condition: 'Speed_zero', reason: 'Took damage (Hypnotic Pattern)', timestamp: FIXED_TS }],
            [CAMPAIGN, { type: 'automation', automation: 'hypnotic_pattern_broken', characterName: 'Bandit 1', description: 'Bandit 1 took damage — Hypnotic Pattern ends for it.', timestamp: FIXED_TS }],
        ]);
        expect(consoleSpy).toHaveBeenCalledTimes(0);
    });

    // B2 fingerprint refusal + store-shape guards (:16-21): partial trios (Confusion stamps
    // Incapacitated+Speed 0 WITHOUT charmed — owner ruling 4.3; Otto's 2024 charms WITHOUT
    // incapacitated — its own repeat-save lane owns those; domination rides its own
    // lane), empty/non-array stores, and unshakeable case variants return false with a
    // ZERO write/log budget.
    it('refuses non-hypno shapes and guards null/undefined/non-array stores with zero writes', () => {
        const refusals = [
            ['charmed', 'speed_zero'],      // Otto's 2024 shape (no incapacitated)
            ['charmed'],                    // plain Charm Person
            ['incapacitated', 'speed_zero'], // Confusion shape (4.3) — trio minus charmed
            [],                             // empty store
            null,                           // `|| []` fallback (:16)
            undefined,
            'charmed',                      // non-array store (Array.isArray guard :17)
            ['PRONE'],                      // unrelated, untouched
        ];
        for (const stored of refusals) {
            armStore('Goblin', stored);
            expect(breakHypnoticPatternOnDamage('Goblin', CAMPAIGN)).toBe(false);
        }
        expect(setRuntimeValue).toHaveBeenCalledTimes(0);
        expect(addEntry).toHaveBeenCalledTimes(0);
    });

    // B3 fire-and-forget logging: addEntry rejection never corrupts the break — the
    // condition write stands and every failed log is console.error'd with exact bytes.
    it('still breaks and writes once when every log rejects', async () => {
        armStore('Bandit 1', ['charmed', 'incapacitated', 'speed_zero']);
        addEntry.mockRejectedValue(new Error('log down'));

        const broke = breakHypnoticPatternOnDamage('Bandit 1', CAMPAIGN);
        await new Promise((resolve) => setTimeout(resolve, 0)); // flush the .catch microtasks (harness-only, not a game timer)

        expect(broke).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('Bandit 1', 'activeConditions', [], CAMPAIGN);
        expect(consoleSpy).toHaveBeenCalledTimes(4);
        expect(consoleSpy.mock.calls.map(c => c[0])).toEqual([
            '[hypnoticPatternService:log-error]',
            '[hypnoticPatternService:log-error]',
            '[hypnoticPatternService:log-error]',
            '[hypnoticPatternService:log-error]',
        ]);
    });
});