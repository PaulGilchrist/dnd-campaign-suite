// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// S252 F1 — declared-maneuver die hygiene (attackPostProcessing.js
// clearDeclaredManeuverDieOnMiss). BOOK: 2014 Lunging Attack — "If you hit,
// you add the superiority die to the attack's damage roll." The declared die
// folds ONLY on the attack that consumed the declaration: a resolution that
// lands WITHOUT a hit (miss / auto-miss) clears the armed sticky (the expended
// die bought reach only — the face never phantom-folds into a later attack);
// a HIT leaves it armed for the damage-pipeline fold. Family map: the
// MN-017 riposte miss cleanup owns pendingRiposteDieValue; the 2024 dash
// sticky's persist envelope (manifest MN-010) is untouched by this lane.
// Falsified by dropping the hygiene leg (miss leaves the sticky armed) and by
// gating wrongly (hit clears the sticky before the fold).
// NOTE: auto-miss needs no separate case here — this lane branches ONLY on
// finalHit (an auto-miss arrives upstream as hit:false, pinned in the
// useLoggedDiceRollAttack lane); isAutoMiss never reaches clearDeclaredManeuverDieOnMiss.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
    // battleMaster.js (the real, un-mocked holder check) imports this binding.
    addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 5, rolls: [5], modifier: 0 })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(async () => null),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 0, newHp: 0 })),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    hasPotentCantrip: vi.fn(() => false),
    applyMinDamageAdjustment: vi.fn((t) => t),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { processAttackAfterResult } from './attackPostProcessing.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'Goblin';
const ATTACKER = 'TestFighter';
const DIE_KEY = 'declaredManeuverDieValue';

// Faithful in-memory store fake (the superiorityGate sibling's lesson): reads
// serve the seeded state, writes mutate it — the hit face proves the sticky
// was NEVER touched, not merely "no matching clear call".
let store;

function seedStore(attackerSeed = {}) {
    store = { [ATTACKER]: { ...attackerSeed }, [TARGET]: {}, campaign: {} };
}

function makeContext() {
    return {
        rollType: 'attack',
        name: 'Longsword',
        damageType: 'Slashing',
        autoDamageFormula: '1d8+3',
    };
}

function makeState(hit) {
    return {
        effectiveD20: hit ? 17 : 3,
        r1: hit ? 17 : 3,
        r2: hit ? 17 : 3,
        bonus: 4,
        effectiveD20Roll: hit ? 17 : 3,
        isCrit: false,
        targetAc: 16,
        effectiveAc: 16,
        homingStrikesUsed: false,
        homingStrikesBonus: 0,
        hit,
        isAutoMiss: false,
    };
}

function dieWrites() {
    return setRuntimeValue.mock.calls.filter(c => c[1] === DIE_KEY);
}

function lapseRows() {
    return addEntry.mock.calls.filter(c => c[1]?.automationType === 'declared_maneuver_die_lapsed');
}

async function resolveAttack(hit) {
    await processAttackAfterResult({
        hit,
        targetName: TARGET,
        characterName: ATTACKER,
        campaignName: CAMPAIGN,
        context: makeContext(),
        combatSummary: null,
        characters: [],
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
        state: makeState(hit),
    });
}

describe('S252 F1 — clearDeclaredManeuverDieOnMiss (resolution-seam hygiene)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        seedStore();
        getRuntimeValue.mockImplementation((owner, key) => store[owner]?.[key]);
        setRuntimeValue.mockImplementation((owner, key, value) => {
            if (store[owner]) store[owner][key] = value;
            return Promise.resolve();
        });
    });

    it('a MISS (incl. auto-miss, which arrives as hit:false) clears the armed declared die and logs the lapse row', async () => {
        seedStore({ [DIE_KEY]: 4 });

        await resolveAttack(false);

        expect(dieWrites()).toEqual([[ATTACKER, DIE_KEY, null, CAMPAIGN]]);
        expect(store[ATTACKER][DIE_KEY]).toBeNull();
        expect(lapseRows()).toHaveLength(1);
        expect(lapseRows()[0][0]).toBe(CAMPAIGN);
        expect(lapseRows()[0][1].description).toContain('bought reach only');
        expect(lapseRows()[0][1].description).toContain(TARGET);
    });

    it('a HIT leaves the armed declared die armed (the damage-pipeline fold consumes it)', async () => {
        seedStore({ [DIE_KEY]: 4 });

        await resolveAttack(true);

        expect(dieWrites()).toHaveLength(0);
        expect(store[ATTACKER][DIE_KEY]).toBe(4);
        expect(lapseRows()).toHaveLength(0);
    });

    it('a MISS with no armed die: zero die writes, zero lapse rows', async () => {
        await resolveAttack(false);

        expect(dieWrites()).toHaveLength(0);
        expect(lapseRows()).toHaveLength(0);
    });
});
