// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// fixpass#300 (#22 warMagic trio — ruling A) capability unit pins: the
// 'half_damage' dynamic-heal contract. resolveDynamicHealAmount faces: even /
// odd-floor / zero arithmetic; non-finite finalDamage refuses LOUDLY (never
// fabricates a heal); out-of-contract tokens are never given invented
// semantics (loud); absent tokens stay silently inert. resolveDynamicHealToken:
// the slot-ladder law — highest tier at or below the slot (exact tier + gap
// fallback, never an upward reach); absent / non-object ladders return null.
// applyDynamicHealAfterDamage: the canonical applyHealingToTarget chokepoint +
// exactly one hp_change row; honest-zero faces write nothing; refused faces
// write nothing; a chokepoint with no result (no target row) and a
// seam-blocked heal (actualHeal 0) each ride back as an honest zero; a
// rejected log write is loud WITHOUT losing the heal. Pinned elsewhere, NOT
// duplicated here: the VT disk row's producer transport (spellCastService/
// execution/noSavePath.test.js T1b — exact tier only; the gap-fallback law is
// this file's); the wiring lane — post-damage ordering, byte-inert tokenless
// attacks (which also prove the tokenless dispatch writes nothing
// end-to-end), attackerName identity (hooks/combat/handlers/
// handlePlainDamage.dynamicHeal.test.js); the non-finite refusal end-to-end
// through the War Magic handler (warMagicSpellHandler.test.js). Mocks: the
// applyHealing chokepoint + logService only — the capability's own arithmetic
// is the behavioral core and is never mocked. Campaign lockdown:
// 'test-campaign'. NO-CLOCK: timestamps via expect.any(Number), no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { applyHealingToTarget } from './applyHealing.js';
import { addEntry } from '../../ui/logService.js';
import {
    DYNAMIC_HEAL_HALF_DAMAGE,
    resolveDynamicHealToken,
    resolveDynamicHealAmount,
    applyDynamicHealAfterDamage,
} from './dynamicHeal.js';

const CAMPAIGN = 'test-campaign';

describe('dynamicHeal capability', () => {
    let errorSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('resolveDynamicHealAmount — floor(finalDamage/2) faces', () => {
        it.each([
            ['even damage', 8, 4],
            ['odd damage floors down (never rounds up)', 7, 3],
            ['zero damage (immune/resistance floor)', 0, 0],
        ])('%s: %i → %i', (_label, finalDamage, expected) => {
            expect(resolveDynamicHealAmount(DYNAMIC_HEAL_HALF_DAMAGE, finalDamage)).toBe(expected);
        });

        it.each([
            ['NaN', NaN],
            ['a numeric string', '7'],
        ])('refuses LOUDLY on non-finite finalDamage (%s) — never fabricates a heal', (_label, finalDamage) => {
            expect(resolveDynamicHealAmount(DYNAMIC_HEAL_HALF_DAMAGE, finalDamage)).toBeNull();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('not finite'));
        });

        it.each([
            ['max', 'max'],
            ['a dice ladder', '1d8 + MOD'],
        ])('never gives invented semantics to an out-of-contract token (%s) — loud refusal', (_label, token) => {
            expect(resolveDynamicHealAmount(token, 10)).toBeNull();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out of the dynamic-heal contract'));
        });

        it.each([['null', null], ['an empty string (a data-reachable empty rung)', '']])(
            'is a silent no-op for an absent token (%s) — every non-heal row stays inert', (_label, token) => {
                expect(resolveDynamicHealAmount(token, 10)).toBeNull();
                expect(errorSpy).not.toHaveBeenCalled();
            });
    });

    describe('resolveDynamicHealToken — slot-ladder law', () => {
        it('reads the highest tier at or below the slot (exact tier + gap fallback)', () => {
            const spell = { heal_at_slot_level: { 2: 'half_damage', 5: 'other' } };
            expect(resolveDynamicHealToken(spell, 2)).toBe('half_damage'); // exact tier
            expect(resolveDynamicHealToken(spell, 4)).toBe('half_damage'); // highest below 5
            expect(resolveDynamicHealToken(spell, 5)).toBe('other');       // exact tier at the top
        });

        it.each([
            ['no heal ladder', { name: 'Fire Bolt' }],
            ['a non-object ladder', { heal_at_slot_level: 'half_damage' }],
            ['a null spell', null],
        ])('returns null for %s', (_label, spell) => {
            expect(resolveDynamicHealToken(spell, 3)).toBeNull();
        });

        it('returns null when the slot sits below every authored tier — never reaches UP', () => {
            expect(resolveDynamicHealToken({ heal_at_slot_level: { 3: 'half_damage' } }, 1)).toBeNull();
        });
    });

    describe('applyDynamicHealAfterDamage — the ONE dispatch', () => {
        const COMBAT_SUMMARY = { creatures: [{ name: 'TestWizard', type: 'player', currentHp: 20, maxHp: 30 }] };
        const dispatchArgs = (over = {}) => ({
            spellName: 'Vampiric Touch',
            token: DYNAMIC_HEAL_HALF_DAMAGE,
            finalDamage: 7,
            casterName: 'TestWizard',
            combatSummary: COMBAT_SUMMARY,
            campaignName: CAMPAIGN,
            ...over,
        });

        it('heals the caster floor(7/2)=3 — never up — through the canonical chokepoint + one hp_change row', () => {
            applyHealingToTarget.mockReturnValue({ actualHeal: 3, oldHp: 20, newHp: 23, maxHp: 30 });

            const result = applyDynamicHealAfterDamage(dispatchArgs());

            expect(result).toEqual({ healAmount: 3 });
            expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
            expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_SUMMARY, 'TestWizard', 3, CAMPAIGN);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
            expect(addEntry.mock.calls[0][1]).toEqual({
                type: 'hp_change',
                targetName: 'TestWizard',
                delta: 3,
                currentHp: 23,
                maxHp: 30,
                isHealing: true,
                sourceName: 'TestWizard',
                note: 'Vampiric Touch',
                formula: 'half_damage',
                timestamp: expect.any(Number),
            });
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('writes NOTHING for an honest zero heal (immune-floor damage 0) — no chokepoint call, no hp_change row, no refusal noise', () => {
            const result = applyDynamicHealAfterDamage(dispatchArgs({ finalDamage: 0 }));
            expect(result).toEqual({ healAmount: 0 });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('never writes for a refused face (out-of-contract token) — healAmount null, loud exactly when the resolver refuses', () => {
            const result = applyDynamicHealAfterDamage(dispatchArgs({ token: 'max' }));
            expect(result).toEqual({ healAmount: null });
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out of the dynamic-heal contract'));
        });

        it('console.errors and reports zero when the chokepoint resolves no result (no target row)', () => {
            applyHealingToTarget.mockReturnValue(null);
            const result = applyDynamicHealAfterDamage(dispatchArgs());
            expect(result).toEqual({ healAmount: 0 });
            expect(addEntry).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('resolved no result'));
        });

        it('rides a seam-blocked heal back as an honest zero (no_healing / dead target)', () => {
            applyHealingToTarget.mockReturnValue({ actualHeal: 0, oldHp: 20, newHp: 20, maxHp: 30 });
            const result = applyDynamicHealAfterDamage(dispatchArgs());
            expect(result).toEqual({ healAmount: 0 });
            // the fleet idiom: one hp_change row per successful chokepoint call
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][1].delta).toBe(0);
        });

        it('reports a rejected log write loudly WITHOUT losing the heal — the chokepoint already applied', async () => {
            applyHealingToTarget.mockReturnValue({ actualHeal: 3, oldHp: 20, newHp: 23, maxHp: 30 });
            addEntry.mockReturnValueOnce(Promise.reject(new Error('log lane locked')));

            const result = applyDynamicHealAfterDamage(dispatchArgs());

            expect(result).toEqual({ healAmount: 3 });
            expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledTimes(1); // the row WAS attempted; the failure is the log lane's
            await Promise.resolve(); // flush the .catch microtask the source attached to the rejected row
            expect(errorSpy).toHaveBeenCalledWith('[dynamicHeal:log-error]', expect.any(Error));
        });
    });
});