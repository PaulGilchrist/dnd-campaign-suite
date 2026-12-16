// @maintained-by-ai 2026-10-15: 2026-12-16
// MN-011 lane — applyManeuveringAllyGrant() direct contracts ONLY (the sole
// direct coverage of this function; every other suite mocks it at the caller):
// exact-key runtime flag writes on the ally (maneuveringStepGranted /
// maneuveringStepNoOA / maneuveringStepNoOASource — the server-first contract
// consumed by ConditionEffectBadges and clearExpirationEffects'
// maneuvering_step_granted handler), the caster-keyed expiration registration,
// the ability_use grant log entry + half-speed math, the carried custom
// maneuver name (fixpass#327 — stock 4-arg pins pass via the fallback), the
// missing-ally speed fallback, and the log-rejection resilience guard.
// Deliberately NOT duplicated here: the executeAttackRiderManeuver ally_movement
// rider text (combatSuperiorityAttackRider), the size gate (mn015), save-DC
// math (mn020), and caller wiring (useAttackDamageResolution.maneuveringAlly).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyManeuveringAllyGrant } from './executeAttackRider.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatContext } from '../../../../services/rules/combat/damageUtils.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({
        creatures: [
            { name: 'GoliathFireGiant', type: 'player', speed: 30 },
            { name: 'HeroesFeastBard', type: 'player', speed: 30 },
            { name: 'Animated Rug of Smothering 1', type: 'npc', speed: 30 },
        ],
    })),
}));

vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 10),
    createSaveListener: vi.fn(() => ({ promise: Promise.resolve({ success: false }) })),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 0 })),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 4 })),
}));

describe('applyManeuveringAllyGrant (MN-011)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('writes no-OA grant flags and source on the chosen ally', async () => {
        await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign');

        expect(setRuntimeValue).toHaveBeenCalledWith('HeroesFeastBard', 'maneuveringStepGranted', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('HeroesFeastBard', 'maneuveringStepNoOA', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('HeroesFeastBard', 'maneuveringStepNoOASource', 'Animated Rug of Smothering 1', 'test-campaign');
    });

    it('registers a maneuvering_step_granted expiration keyed to the caster', async () => {
        await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign');

        expect(addExpiration).toHaveBeenCalledWith({ attackerName: 'GoliathFireGiant', targetName: 'HeroesFeastBard', effects: [{ type: 'maneuvering_step_granted' }], campaignName: 'test-campaign', rounds: undefined, expireOnCreatureName: 'GoliathFireGiant' });
    });

    it('logs a named ability_use grant entry with half-speed and protection source', async () => {
        const grant = await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign');

        expect(grant.halfSpeed).toBe(15);
        expect(grant.description).toContain('HeroesFeastBard can move up to half their Speed (15 ft)');
        expect(grant.description).toContain('without provoking Opportunity Attacks from Animated Rug of Smothering 1');
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            characterName: 'GoliathFireGiant',
            abilityName: 'Maneuvering Attack',
            description: expect.stringContaining('Maneuvering Attack: HeroesFeastBard can move up to half their Speed'),
        }));
    });

    // fixpass#327 (PP96 deferral): the caller carries the maneuver's own name
    // (result.payload.name = maneuver.name). The stock 4-arg pins above pass
    // via the 'Maneuvering Attack' fallback — this row proves a CUSTOM name
    // reaches BOTH the abilityName field and the description, per the pin law.
    it('logs the carried custom maneuver name in the grant log', async () => {
        const grant = await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign', 'Custom Maneuvering');

        expect(grant.halfSpeed).toBe(15);
        expect(grant.description).toContain('Custom Maneuvering: HeroesFeastBard can move up to half their Speed (15 ft)');
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            characterName: 'GoliathFireGiant',
            abilityName: 'Custom Maneuvering',
            description: expect.stringContaining('Custom Maneuvering: HeroesFeastBard can move up to half their Speed'),
        }));
    });

    it('falls back to 30 ft speed when the combat summary lacks the ally', async () => {
        getCombatContext.mockResolvedValueOnce({ creatures: [] });
        const grant = await applyManeuveringAllyGrant('UnknownAlly', 'GoliathFireGiant', 'Goblin', 'test-campaign');
        expect(grant.halfSpeed).toBe(15);
        expect(setRuntimeValue).toHaveBeenCalledWith('UnknownAlly', 'maneuveringStepNoOASource', 'Goblin', 'test-campaign');
    });

    it('resolves the grant and logs the error when the log write rejects', async () => {
        addEntry.mockRejectedValueOnce(new Error('log down'));
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const grant = await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign');

        expect(grant.halfSpeed).toBe(15);
        expect(setRuntimeValue).toHaveBeenCalledWith('HeroesFeastBard', 'maneuveringStepNoOA', true, 'test-campaign');
        expect(consoleSpy).toHaveBeenCalledWith('[maneuveringAttack:grant-log-error]', expect.any(Error));
        consoleSpy.mockRestore();
    });
});
