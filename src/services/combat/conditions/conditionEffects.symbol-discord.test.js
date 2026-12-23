// @maintained-by-ai 2026-12-21
import { describe, it, expect } from 'vitest';
import { computeConditionEffects, combineAttackModes } from './conditionEffects.js';

// F-991-1 lane (Class C — #991's deferred follow-on, dispatchable now #987's
// conditionEffects lane has settled): the Symbol: Discord ABILITY-CHECK leg in
// conditionEffects.js EARLY_TARGET_EFFECT_HANDLERS (the pesky_swarm twin).
// The registry copy ("Disadvantage on attack rolls and ability checks" —
// targetEffectDefinitions.js symbol_discord) splits across TWO lanes exactly
// like pesky_swarm: the ATTACK-roll face is enforced in contextBuilder-sync.js
// accumulateStoredEffectCounts (#991 landed — pinned
// contextBuilder-sync.symbol.test.js:151); THIS seam owns the ability-check
// face (the pesky_swarm `abilityCheckDisadvantage` mechanism — the verified
// CharAbilities/useCharActionsBaseActions check-roll consumer chain). Registry
// truth is golden-once in targetEffectDefinitions.test.js; the bare-te census
// row (expectation flipped to the honest face) is
// conditionEffectsCompute.test.js OVERRIDE.
describe('F-991-1 Symbol: Discord ability-check leg', () => {
    // Exact producer stamp: symbolHandler.js registerTargetEffect for the
    // failed-save target (symbol_discord teKey — CON save 2014 / WIS 2024,
    // dc + 1-minute duration). The te carries saveType but NO condition — and
    // since fixpass#1239 the saveType&&condition generic gate itself is
    // DELETED (save-bundle family, zero readers), so the row's saveType/dc/
    // duration stamp nothing by construction.
    const discordTe = {
        target: 'Goblin',
        effect: 'symbol_discord',
        source: 'Wizard1',
        dc: 17,
        saveType: 'CON',
        duration: '1 minute',
    };

    it('the holder\'s ability checks roll at Disadvantage — the pesky_swarm mechanism, no save bundle', () => {
        const holderEffects = computeConditionEffects({ targetEffects: [discordTe] });
        expect(holderEffects.abilityCheckDisadvantage).toBe(true);
        // The Discord clause is a Disadvantage, not a save-and-apply: this
        // lane moves ZERO save-bundle bytes. fixpass#1239: the bundle fields
        // themselves are DELETED from the engine (family removed — zero
        // readers), so the pin asserts the fields' ABSENCE (stronger than the
        // old toBeNull default-existence pin).
        expect(holderEffects).not.toHaveProperty('saveType');
        expect(holderEffects).not.toHaveProperty('conditionToApply');
    });

    // Coexistence with the #991 attack-leg enforcement: the ATTACK face stays
    // contextBuilder-sync's alone — this lane must NOT double-enforce it. The
    // fold moves ZERO attack bytes, so the PC attack context's stored-count
    // path (dis++ at contextBuilder-sync.js:123, pinned
    // contextBuilder-sync.symbol.test.js:151-158) keeps enforcing the attack
    // leg byte-identically; the two legs coexist, each lane owning one.
    it('coexists with the #991 attack leg: this lane moves zero attack-face bytes', () => {
        const holderEffects = computeConditionEffects({ targetEffects: [discordTe] });
        expect(holderEffects.attackDisadvantageCount).toBe(0);
        expect(combineAttackModes(holderEffects, computeConditionEffects({}), null)).toBe('normal');
    });
});