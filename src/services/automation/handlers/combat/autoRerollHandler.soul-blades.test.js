// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-320: manual Soul Blades Reactions row — RAW gates enforced:
// trigger is a missed own Psychic Blade attack, natural 1 refuses,
// already-homed misses refuse (double-dip guard), and the Psionic Energy
// die is expended ONLY when the boosted roll turns the miss into a hit.
// Owns handleHomingStrikes/homingStrikeRefusal in autoRerollHandler.js only;
// hitResolution.soul-blades.test.js owns the automatic resolveHit seam, and
// the main autoRerollHandler.test.js owns the generic psionic_energy_die path
// (empty-pool and default-max checks run BEFORE the homing dispatch, so they
// are main's lane, not this file's) AND the corrupt-die face matrix against
// the shared resolveValidatedPsionicDie helper — this file pins only the
// HOMING-LEG call site (validate-first behind the refusal gates) with the
// single canonical corrupt face. The applyMissTurnedHitDamage payload
// contract lives in autoRerollHandler.damagePaths.test.js (same shared
// helper), so the hit-conversion test below only pins that damage was applied.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle } from './autoRerollHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ creatures: [] })),
    loadCombatSummary: vi.fn(async () => null),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
    rangeToFeet: vi.fn(() => null),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => 12),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 9, rolls: [7, 2], modifier: 0 })),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 9 })),
}));

vi.mock('../../../../services/character/classFeatures.js', () => ({
    getClassFeatures: vi.fn(() => ({})),
}));

const playerName = 'AasimarTest';
const campaignName = 'test-campaign';

// Captured ONCE at module scope — the afterEach restore below re-installs the
// genuine Math.random (a `value: Math.random` restore read after stubbing
// would re-install the stub itself).
const originalRandom = Math.random;

function makeAction() {
    return {
        name: 'Soul Blades',
        description: 'Homing Strikes.',
        automation: {
            type: 'auto_reroll',
            target: 'attack_roll',
            condition: 'psychic_blade_miss',
            trigger: 'psychic_blade_miss',
            bonusExpression: 'psionic_energy_die',
            resourceCost: 'psionic_energy',
        },
    };
}

function makePlayerStats() {
    return {
        name: playerName,
        level: 17,
        proficiency: 6,
        _trackedResources: { psionicEnergy: { max: 12 } },
    };
}

function makeLastAttack(overrides = {}) {
    return {
        rollType: 'attack',
        attackerName: playerName,
        hit: false,
        d20: 8,
        bonus: 8,
        targetAc: 18,
        effectiveAc: 18,
        attackName: 'Psychic Blade',
        isPsychicBlade: true,
        damageFormula: '8d8+2',
        damageType: 'psychic',
        targetName: 'Knight 1',
        ...overrides,
    };
}

function stubRandom(fraction) {
    Object.defineProperty(Math, 'random', { value: () => fraction, configurable: true, writable: true });
}

function seedRuntime(lastAttack, energy = 9) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'lastAttack') return lastAttack;
        if (name === playerName && key === 'psionicEnergy') return energy;
        return null;
    });
}

function energyWrites() {
    return setRuntimeValue.mock.calls.filter(c => c[1] === 'psionicEnergy');
}

function lastAttackStamps() {
    return setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'lastAttack');
}

describe('autoRerollHandler — Soul Blades Homing Strikes manual row (CLA-320)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        evaluateAutoExpression.mockReturnValue(12);
        rollExpression.mockReturnValue({ total: 9, rolls: [7, 2], modifier: 0 });
        applyDamageToTarget.mockReturnValue({ finalDamage: 9 });
        getCombatContext.mockResolvedValue({ creatures: [] });
    });

    afterEach(() => {
        Object.defineProperty(Math, 'random', { value: originalRandom, configurable: true, writable: true });
    });

    // homingStrikeRefusal contract — one row per refusal branch (each negates
    // one gate: non-Psychic-Blade attack, natural 1, then the three terms of
    // the freshness predicate rollType/hit/attackerName). Every refusal must
    // be an honest popup with ZERO psionic spend.
    it.each([
        ['a non-Psychic Blade miss', { isPsychicBlade: false, attackName: 'Shortsword' }, 'only works with Psychic Blade attacks'],
        ['a natural 1', { d20: 1 }, 'natural 1'],
        ['an attack that already hit', { hit: true }, 'No recent missed attack'],
        ["another creature's miss", { attackerName: 'Rogue Ally' }, 'No recent missed attack'],
        ['a recent saving throw', { rollType: 'save', saveType: 'Wisdom' }, 'No recent missed attack'],
    ])('refuses the homing attempt on %s — pool intact', async (_label, overrides, expected) => {
        seedRuntime(makeLastAttack(overrides));
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.description).toContain(expected);
        expect(energyWrites()).toHaveLength(0);
    });

    // Double-dip guard: `homingStrikesAttempted || homingStrikesUsed` — both
    // terms pinned (either flag alone already resolves the attack).
    it.each([
        ['homingStrikesAttempted', { homingStrikesAttempted: true }],
        ['homingStrikesUsed', { homingStrikesUsed: true }],
    ])('refuses an already-homed miss (%s) — double-dip guard, pool intact', async (_flag, stamps) => {
        seedRuntime(makeLastAttack(stamps));
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.description).toContain('already resolved this attack');
        expect(energyWrites()).toHaveLength(0);
    });

    // The dispatch is `trigger === 'psychic_blade_miss' || condition === …` —
    // each row keeps one key and deletes the other, pinning BOTH directions
    // of the OR (a rows requiring both keys would fail here: the generic
    // psionic lane would roll + consume on the natural-1 miss instead).
    it.each([
        ['trigger only', 'condition'],
        ['condition only', 'trigger'],
    ])('routes to the Homing Strikes branch on %s (natural 1 refuses — generic psionic lane would consume)', async (_kept, removed) => {
        const auto = makeAction().automation;
        delete auto[removed];
        seedRuntime(makeLastAttack({ d20: 1 }));
        const result = await handle({ ...makeAction(), automation: auto }, makePlayerStats(), campaignName, null);

        expect(result.payload.description).toContain('natural 1');
        expect(energyWrites()).toHaveLength(0);
        expect(rollExpression).not.toHaveBeenCalled();
    });

    it('converts to hit: expends exactly 1 die, applies damage, stamps lastAttack', async () => {
        stubRandom(0.41); // d12 → 5; 8+8+5 = 21 ≥ 18
        seedRuntime(makeLastAttack());
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(energyWrites()).toEqual([[playerName, 'psionicEnergy', 8, campaignName]]);
        expect(rollExpression).toHaveBeenCalledWith('8d8+2');
        expect(applyDamageToTarget).toHaveBeenCalled();
        expect(result.payload.description).toContain('Miss turned into a hit');
        expect(lastAttackStamps().map(c => c[2])).toEqual([
            expect.objectContaining({ hit: true, homingStrikesAttempted: true, homingStrikesUsed: true, homingStrikesBonus: 5 }),
        ]);
        const logs = addEntry.mock.calls.map(c => c[1].description).join('\n');
        expect(logs).toContain('Miss turned into a hit — 1 Psionic Energy expended');
    });

    it('still-miss: expends NOTHING but stamps the resolved attempt', async () => {
        stubRandom(0); // d12 → 1; 8+8+1 = 17 < 18
        seedRuntime(makeLastAttack());
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.description).toContain('Still a miss');
        expect(energyWrites()).toHaveLength(0);
        expect(rollExpression).not.toHaveBeenCalled();
        expect(lastAttackStamps().map(c => c[2])).toEqual([
            expect.objectContaining({ hit: false, homingStrikesAttempted: true, homingStrikesUsed: false }),
        ]);
        const logs = addEntry.mock.calls.map(c => c[1].description).join('\n');
        expect(logs).toContain('Psionic Energy die NOT expended');
        expect(logs).toContain('Psionic Energy: 9/12');
    });

    // No-fallback law (B5-13 family / charter Class A): the homing leg
    // validates the resolver's die face BEFORE rolling (behind the
    // homingStrikeRefusal gates) — a corrupt face refuses LOUDLY with zero
    // writes: no spend, no lastAttack stamp, no log row, no damage roll. The
    // full corrupt-face matrix is pinned by the main autoRerollHandler.test.js
    // generic-leg suite against the SAME shared resolveValidatedPsionicDie
    // helper; this canonical token face pins the HOMING-LEG call site only.
    it('corrupt psionic die refuses the homing attempt — pool intact, no stamp, no log row', async () => {
        seedRuntime(makeLastAttack());
        evaluateAutoExpression.mockReturnValue('psionic_energy_die');
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result.payload.description).toBe('Soul Blades could not be used — its Psionic Energy die is invalid. Nothing was spent.');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[autoRerollHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:',
                playerName, 'psionic_energy_die',
            );
            expect(energyWrites()).toHaveLength(0);
            expect(lastAttackStamps()).toHaveLength(0);
            expect(addEntry).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });
});