// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-011 lane — applyManeuveringAllyGrant() direct contracts ONLY (the sole
// direct coverage of this function; every other suite mocks it at the caller):
// the exact-key runtime flag writes on the ally (maneuveringStepGranted /
// maneuveringStepNoOA / maneuveringStepNoOASource — the server-first contract
// consumed by ConditionEffectBadges and clearExpirationEffects'
// maneuvering_step_granted handler), the caster-keyed expiration registration,
// the half-speed math (floor on odd speeds) + the ability_use grant log for
// BOTH the stock fallback name and a carried custom maneuver name
// (fixpass#327), the missing-ally speed fallback, and the log-rejection
// resilience guard. Deliberately NOT duplicated here: the
// executeAttackRiderManeuver ally_movement rider text
// (combatSuperiorityAttackRider), the size gate (mn015), save-DC math (mn020),
// caller wiring (useAttackDamageResolution.maneuveringAlly), flag consumption
// (CharReactions.opportunityAttack) and flag clearing (clearExpirationEffects).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyManeuveringAllyGrant } from './executeAttackRider.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatContext } from '../../../../services/rules/combat/damageUtils.js';

// Only the modules applyManeuveringAllyGrant() itself touches are mocked —
// the rest of executeAttackRider.js's import graph loads real (as it does in
// the sibling suites), so a stray new dependency cannot hide behind a stub.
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

describe('applyManeuveringAllyGrant (MN-011)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('writes exactly the three no-OA grant flags and source on the chosen ally', async () => {
        await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign');

        expect(setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(setRuntimeValue).toHaveBeenCalledWith('HeroesFeastBard', 'maneuveringStepGranted', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('HeroesFeastBard', 'maneuveringStepNoOA', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('HeroesFeastBard', 'maneuveringStepNoOASource', 'Animated Rug of Smothering 1', 'test-campaign');
    });

    it('registers exactly one maneuvering_step_granted expiration keyed to the caster', async () => {
        await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign');

        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith({ attackerName: 'GoliathFireGiant', targetName: 'HeroesFeastBard', effects: [{ type: 'maneuvering_step_granted' }], campaignName: 'test-campaign', rounds: undefined, expireOnCreatureName: 'GoliathFireGiant' });
    });

    // fixpass#327 (PP96 deferral): the caller carries the maneuver's own name
    // (result.payload.name = maneuver.name). The stock row passes via the
    // 'Maneuvering Attack' fallback; the custom row proves a carried name
    // reaches BOTH the abilityName field and the description. The custom row
    // also pins the floor half-speed math on an odd ally speed (25 ft → 12,
    // never rounded up to 13).
    it.each([
        { carried: undefined, name: 'Maneuvering Attack', speed: 30, half: 15 },
        { carried: 'Custom Maneuvering', name: 'Custom Maneuvering', speed: 25, half: 12 },
    ])('returns the $name grant ($speed ft ally speed → $half ft) and logs ability_use', async ({ carried, name, speed, half }) => {
        getCombatContext.mockResolvedValueOnce({ creatures: [{ name: 'HeroesFeastBard', type: 'player', speed }] });

        const grant = await applyManeuveringAllyGrant('HeroesFeastBard', 'GoliathFireGiant', 'Animated Rug of Smothering 1', 'test-campaign', carried);

        expect(grant.halfSpeed).toBe(half);
        expect(grant.description).toContain(`${name}: HeroesFeastBard can move up to half their Speed (${half} ft)`);
        expect(grant.description).toContain('without provoking Opportunity Attacks from Animated Rug of Smothering 1');
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'ability_use',
            characterName: 'GoliathFireGiant',
            abilityName: name,
            description: expect.stringContaining(`${name}: HeroesFeastBard can move up to half their Speed`),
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
