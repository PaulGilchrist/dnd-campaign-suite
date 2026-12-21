// @maintained-by-ai 2026-10-19
// CLA-315 falling te chip producer lane (createEffectAdderHandlers, effects tab).
// Contract pinned here: 'falling' is a ONE-SHOT chip — the chip IS the event.
// It delegates once to produceFallDamage with the exact payload and performs ZERO
// persistence or handler-side logging; the modal still closes.
//
// Lane split (owners cited, not duplicated here):
// - Registry definition of te 'falling' → targetEffectDefinitions.test.js
//   (getEffectDefinition golden-once, #820); definition lives at
//   targetEffectDefinitions.js:1375.
// - Producer internals (2d10/10ft dice, trigger:'falling' stamp, applyDamageToTarget
//   write, fall_damage log) → services/combat/fallDamage.test.js.
// - Generic base lane (early-return no-combatSummary guard above tab dispatch,
//   conditions/concentration tabs, te field builder incl. optional fields, filtered
//   append with pre-existing entries, target-effect-applied log shape) →
//   createEffectAdderHandlers.test.jsx. The guard covers the falling chip too:
//   it returns before applyEffectTabEntry, so the producer is unreachable without
//   a combatSummary.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createEffectAdderHandlers } from './createEffectAdderHandlers.js';
import * as fallDamage from '../../services/combat/fallDamage.js';
import * as useRuntimeState from '../../hooks/runtime/useRuntimeState.js';
import * as combatLoggingService from '../../services/encounters/combatLoggingService.js';
import storage from '../../services/ui/storage.js';

vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));
vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));
vi.mock('../../services/combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn().mockResolvedValue({ immunities: [], immunitySources: {} }),
}));
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));
vi.mock('../../services/combat/fallDamage.js', () => ({
    produceFallDamage: vi.fn().mockResolvedValue(null),
}));

describe('createEffectAdderHandlers — CLA-315 falling chip', () => {
    let handlers, setEffectAdderTarget, setCombatSummary, combatSummary, characters;

    beforeEach(() => {
        vi.clearAllMocks(); // does NOT reset mockReturnValue (getRuntimeValue below, fallDamage in factory)
        combatSummary = { round: 1, creatures: [{ name: 'Disciplined_Monk', type: 'player' }] };
        characters = [{ name: 'Disciplined_Monk', computedStats: {} }];
        setEffectAdderTarget = vi.fn();
        setCombatSummary = vi.fn();
        useRuntimeState.getRuntimeValue.mockReturnValue([]);
        handlers = createEffectAdderHandlers({
            campaignName: 'test-campaign',
            characters,
            combatSummary,
            setEffectAdderTarget,
            setCombatSummary,
        });
    });

    it('falling chip delegates once to produceFallDamage with the exact payload, persists nothing, and closes the modal', async () => {
        await handlers.handleApplyEffect('effects', { target: 'Disciplined_Monk', effectKey: 'falling', value: 60 });

        expect(fallDamage.produceFallDamage).toHaveBeenCalledTimes(1);
        expect(fallDamage.produceFallDamage).toHaveBeenCalledWith({
            combatSummary,
            targetName: 'Disciplined_Monk',
            feet: 60,
            campaignName: 'test-campaign',
            characters,
        });
        // the chip IS the event: no te read, no te write, no summary write,
        // no handler-side log (the producer owns the fall_damage log entry)
        expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(combatLoggingService.logConditionEvent).not.toHaveBeenCalled();
        expect(setEffectAdderTarget).toHaveBeenCalledWith(null);
    });

    // FLIPPED with the #8A Class-C fix (fixpass#902 census): this witness used
    // to pin the OLD dodge manual-add behavior (a display-only te row). The
    // fixed routing writes the cast-lane buff shape into the target's
    // activeBuffs instead — the full routing regression (sourceCharacter
    // conditional, no-op re-application, te-leg retirement) lives in
    // createEffectAdderHandlers.test.jsx ("dodge enforcement-bucket routing");
    // this row keeps the falling-boundary angle: dodge skips the producer AND
    // lands on the enforcement bucket, zero te legs.
    it('non-falling chips skip the producer — the dodge twin (#8A sibling) takes its routed enforcement-bucket lane, not the te persist lane', async () => {
        await handlers.handleApplyEffect('effects', { target: 'Disciplined_Monk', effectKey: 'dodge' });

        expect(fallDamage.produceFallDamage).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Disciplined_Monk', 'activeBuffs',
            [{ name: 'Dodge', effect: 'dodge' }],
            'test-campaign',
        );
        // the display-only te lane is retired for dodge — no te read either
        expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
    });
});
