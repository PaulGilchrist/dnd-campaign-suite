// Lane: DEBUG_FORCE_CRIT named-export consumption in computeIsCrit
// (hitResolution.js:476). Regression pin for the 2026-12-29 source defect
// (test-maintain-bugs Batch #501, filed by the run#501-8 utils.test.js lane):
// computeIsCrit read the debug flag via the DEFAULT import
// (`utils.DEBUG_FORCE_CRIT`) but utils.js:39 exports it NAMED — the read was
// always undefined and the force-crit toggle silently no-oped on the primary
// crit path, while the three handler siblings (bonusAttacksHandler.js:943,
// concentrationBonusAttackHandler.js:286, warMagicSpellHandler.js:276)
// consumed the named export correctly, so flipping the flag yielded divergent
// crit behavior. The FALSE arm (named export false + non-20 roll → no forced
// crit) is pinned by the suite's utils mocks; this file pins the TRUE arm
// that used to no-op. Harness mirrors hitResolution.slow.test.js.
import { describe, it, expect, vi } from 'vitest';

import { resolveHit } from './hitResolution.js';

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: (n) => n || 'Unknown',
        guid: () => 'test-guid',
    },
    DEBUG_FORCE_CRIT: true,
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    hasAttackerTriggeredMajesty: vi.fn(() => false),
    markAttackerTriggeredMajesty: vi.fn(),
    getUnbreakableMajestySaveDc: vi.fn(),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    dispatchUnbreakableMajestySave: vi.fn(),
}));

vi.mock('../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationDefense: vi.fn(() => false),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => null),
    getTargetFromAttacker: vi.fn(() => null),
}));

vi.mock('../../services/combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(() => 6),
}));

const attackerName = 'Thug 1';
const campaignName = 'test-campaign';
const sorcerer = { name: 'AberrantSorcerer', type: 'player' };
const characters = [{ name: 'AberrantSorcerer', armorClass: 9 }];

// Attack roll with +5 bonus against base AC 9.
function resolveAttack(effectiveD20Roll) {
    return resolveHit({
        characterName: attackerName,
        campaignName,
        context: {
            rollType: 'attack',
            attackerName,
            targetName: sorcerer.name,
            effectiveBonus: 5,
            bonus: 5,
            isWeaponAttack: true,
            playerStats: { name: attackerName, level: 5, proficiency: 3 },
        },
        bonus: 5,
        effectiveD20Roll,
        target: sorcerer,
        combatSummary: { creatures: [] },
        characters,
        logEntry: vi.fn(),
    });
}

describe('resolveHit — DEBUG_FORCE_CRIT named-export consumption', () => {
    it('forces a critical on a NON-20 hit while the named debug export is true', async () => {
        // The regression arm: d20 15 (+5 → total 20 vs AC 9) is neither a
        // natural 20 nor in any critical range — with the flag true the ONLY
        // path to isCrit is the named-export read at hitResolution.js:476.
        // Pre-fix (default-import read → undefined) this returned false.
        const result = await resolveAttack(15);
        expect(result.effectiveD20Roll).toBe(15); // the roll is NOT a 20
        expect(result.hit).toBe(true);
        expect(result.isCrit).toBe(true);
    });

    it('does not fabricate a critical on a miss — the hit gate still holds with the flag true', async () => {
        // d20 1 (+5 → total 6 vs AC 9) misses; computeIsCrit's
        // (state.hit || rollsInCriticalRange) conjunct keeps the forced crit
        // from inventing a critical out of a miss.
        const result = await resolveAttack(1);
        expect(result.hit).toBe(false);
        expect(result.isCrit).toBe(false);
    });
});