// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// resolveAppliedDamage (damageHandlerUtils.js) — the fleet consumption contract
// (fixpass#463 fleet idiom; HurlThroughHellModal.jsx landed the same shape):
// intercepted → damageDealt (stamped on EVERY intercept row, applyDamage.js:852),
// else finalDamage (stamped on every result, buildDamageResult). A null/absent
// applyResult — the engine's null contract (applyDamage.js:1287/:1288/:1290/:1324)
// or a caller-side null (no target row, handlePlainDamage.js:1317/:200) — returns
// honest null + a loud console.error, NEVER a fabricated 0. A legitimate
// engine-resolved 0 (immunity/resistance floor) stays the number 0. The silent-zero
// `?? 0` tails this file's "refusal" legs pin against are revert-RED: the mutant
// returns 0 (and logs nothing) for every refused result.
import { describe, it, expect, vi, afterEach } from 'vitest';

// Pure helper; stub the runtime/automation edges the module imports so the lane
// stays a shape unit-test (mirrors damageHandlerUtils.featReduction.test.js).
vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => 0),
}));
vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn(rolls => rolls),
}));

import { resolveAppliedDamage } from './damageHandlerUtils.js';

describe('resolveAppliedDamage (fleet consumption contract)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('passes finalDamage through verbatim — a legitimate engine-resolved 0 stays the number 0, never null', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(resolveAppliedDamage({ finalDamage: 12, newHp: 3 }, false)).toBe(12);
        // Immunity/resistance floor: the engine RESOLVED the hit at zero — the
        // claim is honest; the old `?? 0` could not tell this apart from a refusal.
        expect(resolveAppliedDamage({ finalDamage: 0, newHp: 7 }, false)).toBe(0);

        expect(errSpy).not.toHaveBeenCalled();
    });

    it('reads damageDealt on the intercepted leg — the interceptor row finalDamage: 0 is death-save framing, not the damage number', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        // Sync intercepts (the applyDamage.js:852 spread) carry finalDamage: 0.
        expect(resolveAppliedDamage({ intercepted: true, damageDealt: 9, finalDamage: 0 }, true)).toBe(9);
        // Relentless Rage's awaitingSave shape lacks the key entirely (#463 legs d/e).
        expect(resolveAppliedDamage({ intercepted: true, damageDealt: 4, awaitingSave: true }, true)).toBe(4);

        expect(errSpy).not.toHaveBeenCalled();
    });

    it('returns honest null + a loud console.error when applyResult is null (engine refusal) — never a fabricated 0', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        // The real caller shape: isIntercepted derives from applyResult?.intercepted,
        // so it is undefined on a null result.
        expect(resolveAppliedDamage(null, undefined)).toBeNull();
        // Totality: the early refusal also shields the intercepted leg, whose old
        // unguarded `applyResult.damageDealt ?? 0` read would have thrown (TypeError).
        expect(resolveAppliedDamage(null, true)).toBeNull();

        expect(errSpy).toHaveBeenCalledTimes(2);
        expect(errSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
    });

    it('returns honest null + a loud console.error for an absent (undefined) applyResult', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(resolveAppliedDamage(undefined, false)).toBeNull();

        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
    });
});