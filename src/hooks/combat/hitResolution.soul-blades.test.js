// @maintained-by-ai 2026-12-23
// CLA-320 hitResolution seam (hitResolution.js runHomingStrikes/attemptHomingStrike):
// Soulknife lv9 Soul Blades "Homing Strikes" — on a Psychic Blade miss, roll the
// psionic die and add it; hit vs EFFECTIVE AC spends 1 Psionic Energy; natural 1
// never converts; still-miss and zero-energy spend nothing; the corrupt psionic
// die refuses the attempt outright (A3b die-guard wave — validate-first on the
// resolver's die face). Data gate: 2024
// classes.json Rogue→Soul Blades level 9, lv17 energy_die_type 12 (d12 — validated
// here through the REAL automationExpressions.getPsionicEnergyDieSize, unmocked).
// Producer/UI seams covered elsewhere: autoRerollHandler.soul-blades.test.js
// (manual reaction row + its own corrupt-die suite against a MOCKED resolver),
// DiceRollResult.homing.test.jsx, attackPostProcessing.js evidence stamps.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { resolveHit } from './hitResolution.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        DEBUG_FORCE_CRIT: false,
        getName: (n) => n || 'Unknown',
        guid: () => 'test-guid',
    },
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

// NOTE: automationExpressions is NOT mocked — the psionic die size must come from
// the real level table (lv17 → d12, matching 2024 classes.json energy data).

const characterName = 'AasimarTest';
const campaignName = 'test-campaign';
const AC = 18;
const BONUS = 8;

function makeContext(overrides) {
    return {
        rollType: 'attack',
        attackerName: characterName,
        targetName: 'Knight 1',
        effectiveBonus: BONUS,
        bonus: BONUS,
        isPsychicBlade: true,
        isWeaponAttack: true,
        playerStats: {
            name: characterName,
            level: 17,
            class: { name: 'Rogue', major: { name: 'Soulknife' } },
            _trackedResources: { psionicEnergy: { max: 12 } },
        },
        ...overrides,
    };
}

function callResolveHit(effectiveD20Roll, contextOverrides) {
    return resolveHit({
        characterName,
        campaignName,
        context: makeContext(contextOverrides),
        bonus: BONUS,
        effectiveD20Roll,
        target: { name: 'Knight 1', ac: AC, type: 'monster' },
        combatSummary: null,
        characters: [],
        logEntry: vi.fn(),
    });
}

const energyWrites = () => setRuntimeValue.mock.calls.filter(c => c[1] === 'psionicEnergy');
const logText = () => addEntry.mock.calls.map(c => c[1].description).join('\n');

describe('resolveHit — Homing Strikes (CLA-320 Soul Blades)', () => {
    let randomSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        randomSpy = vi.spyOn(Math, 'random');
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === characterName && key === 'psionicEnergy') return 12;
            return null;
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // Conversion + real-die-size in one pin: random 0.99 yields bonus 12, which
    // only a real d12 produces (floor(0.99·face)+1 over d6/d8/d10/d20 gives
    // 6/8/10/20) — no fabricated fallback die can pass, and the log ties the
    // bonus into the converted total (8 + 8 + 12 = 28).
    it('converts a miss into a hit on the real lv17 d12, expends 1 Psionic Energy, and reports the bonus in the total', async () => {
        randomSpy.mockReturnValue(0.99); // d12 → 12; 8 + 8 + 12 = 28 ≥ AC 18
        const result = await callResolveHit(8);

        expect(result.hit).toBe(true);
        expect(result.homingStrikesAttempted).toBe(true);
        expect(result.homingStrikesUsed).toBe(true);
        expect(result.homingStrikesBonus).toBe(12);
        expect(setRuntimeValue).toHaveBeenCalledWith(characterName, 'psionicEnergy', 11, campaignName);
        expect(logText()).toContain('turn a miss into a hit');
        expect(logText()).toContain('total: 28 vs AC: 18');
        expect(logText()).toContain('Psionic Energy: 11/12');
    });

    // The boosted total is compared against EFFECTIVE AC (cover folded in), and
    // a still-miss expends nothing. Half-cover lifts AC 18 → effective 20:
    // total 19 would convert if the resolver wrongly compared against base AC
    // 18 — it must still miss and spend nothing.
    it('compares the boosted total against effective AC, not base AC (cover folded in) — still miss spends nothing', async () => {
        randomSpy.mockReturnValue(0.2); // d12 → 3; 8 + 8 + 3 = 19 < effective AC 20
        const result = await callResolveHit(8, { coverAcBonus: 2 });

        expect(result.effectiveAc).toBe(20);
        expect(result.hit).toBe(false);
        expect(result.homingStrikesAttempted).toBe(true);
        expect(result.homingStrikesUsed).toBe(false);
        expect(energyWrites()).toHaveLength(0);
        expect(logText()).toContain('still missed (total: 19 vs AC: 20)');
    });

    it('natural 1 never converts — no die rolled, no energy spent', async () => {
        const result = await callResolveHit(1);

        expect(result.hit).toBe(false);
        expect(result.homingStrikesAttempted).toBe(false);
        expect(result.homingStrikesUsed).toBe(false);
        expect(randomSpy).not.toHaveBeenCalled();
        expect(energyWrites()).toHaveLength(0);
        expect(logText()).toContain('natural 1');
        expect(logText()).toContain('Homing Strikes was not attempted');
    });

    it('spends nothing and stays a miss when the psionic pool is empty (even if the die would convert)', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === characterName && key === 'psionicEnergy') return 0;
            return null;
        });
        randomSpy.mockReturnValue(0.99); // d12 → 12; 8 + 8 + 12 = 28 ≥ AC 18 (would convert if spendable)
        const result = await callResolveHit(8);

        expect(result.hit).toBe(false);
        expect(result.homingStrikesAttempted).toBe(true); // the die rolls; only the SPEND is refused
        expect(result.homingStrikesUsed).toBe(false);
        expect(energyWrites()).toHaveLength(0);
    });

    // NaN-GATE family PART 2(5) (fixpass⚠#371 census — hitResolution.js coercion
    // feeds the spend): the guard is finiteness, not typeof. Two DISTINCT faces
    // cover the whole refusal class: a coercion-NaN face ('abc' → Number() →
    // NaN; an object face or a literal NaN ride the identical path) and
    // +Infinity — the fail-OPEN face (a naive `> 0` check admits Infinity, and
    // pre-fix the write would stamp Infinity − 1 = Infinity permanently).
    // Truncated from the 4-face census: {}, NaN and 'abc' are indistinguishable
    // through Number().
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('corrupt psionicEnergy (%s) refuses the spend — zero writes, stays a miss', async (_label, corrupt) => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === characterName && key === 'psionicEnergy') return corrupt;
            return null;
        });
        randomSpy.mockReturnValue(0.99); // d12 → 12; 8 + 8 + 12 = 28 ≥ AC 18 (would convert)
        const guard = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await callResolveHit(8);

            expect(result.hit).toBe(false);
            expect(result.homingStrikesUsed).toBe(false);
            expect(energyWrites()).toHaveLength(0);
            expect(guard).toHaveBeenCalledWith(
                '[hitResolution] Refusing Homing Strikes spend — stored psionicEnergy is not a finite number:',
                characterName, corrupt,
            );
            expect(logText()).not.toContain('turn a miss into a hit');
        } finally {
            guard.mockRestore();
        }
    });

    // No-fallback law (B5-13 family / charter Class A — A3b die-guard wave):
    // the resolver refuses a corrupt energy_die_type at the REAL resolver
    // (getPsionicEnergyDieSize, unmocked here — the token survives verbatim, so
    // the consumer gate sees 'psionic_energy_die'). Both faces hit the same
    // integer-and-positive guard: a non-numeric token ('d12' — pre-fix the
    // inline `Number(…) || 6` fabricated a d6 for falsy faces) and a fractional
    // face (1.5 → '1d1.5' junk, fixpass#1006). Validate-first: loud refusal, no
    // roll, no spend, no hit-mark, no log rows, zero writes — the miss stands
    // and the result keeps its 'nothing attempted' defaults (developer guard:
    // corrupt data is not a feature face, so no refusal row).
    it.each([
        ['a non-numeric token face', 'd12'],
        ['a fractional face', 1.5],
    ])('corrupt psionic die (%s) refuses the homing attempt — zero writes, stays a miss, nothing attempted', async (_label, dieFace) => {
        randomSpy.mockReturnValue(0.99); // a valid d12 would convert — the die must never roll
        const corruptPlayerStats = {
            name: characterName,
            level: 17,
            class: {
                name: 'Rogue',
                major: { name: 'Soulknife' },
                class_levels: [{ level: 17, energy: { energy_die_type: dieFace } }],
            },
            _trackedResources: { psionicEnergy: { max: 12 } },
        };
        const guard = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await callResolveHit(8, { playerStats: corruptPlayerStats });

            expect(guard).toHaveBeenCalledWith(
                '[hitResolution] psionic energy die is missing or corrupt — refusing to fabricate a die:',
                characterName,
                'psionic_energy_die',
            );
            expect(result.hit).toBe(false);
            expect(result.homingStrikesAttempted).toBe(false);
            expect(result.homingStrikesUsed).toBe(false);
            expect(energyWrites()).toHaveLength(0);
            expect(randomSpy).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            guard.mockRestore();
        }
    });
});