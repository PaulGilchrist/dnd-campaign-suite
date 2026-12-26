// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// attackRiderHandler LOG-HONESTY lane (bug-attack-rider-log-claims-applied-on-
// declined-or-saved): handleRiderSave's ability_use row branches its LEAD on
// the save outcome — "attempted on" on save SUCCESS (descriptor row evicted,
// nothing landed — mirrors the honest 8d818b3bc buildVersatileTricksterDescription
// branch), "applied to" only on save FAILURE. This file owns those two
// primary-path descriptions (cross-ref: save-success-eviction.test.js delegates
// them here and owns the descriptor row lifecycle instead). Owned elsewhere:
// the VT secondary twin row by versatileTricksterHandler.test.js (its own log
// template); Shield Bash save-outcome rows ("Choose an effect." / "succeeded")
// by the full-shape addEntry census in attackRiderHandler.save-flow.test.js;
// the chooser commit/decline rows by services/combat/steps/features/
// shieldBash.test.js; routing/eviction internals by attackRiderHandler.test.js
// / .save-flow.test.js / .save-success-eviction.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyRiderOption } from './attackRiderHandler.js';

// ── Mocks (same set as the sibling save-success-eviction harness) ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({
        creatures: [{ name: 'Goblin', size: 'Medium', position: { x: 1, y: 1 } }],
        round: 1,
        activeCreatureName: 'TestHero',
    })),
    getTargetFromAttacker: vi.fn(() => ({ name: 'Goblin' })),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../common/oncePerTurn.js', () => ({
    checkOncePerTurn: vi.fn(async () => null),
    checkOncePerTurnWithSkip: vi.fn(async () => null),
    markOncePerTurn: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./massFearHandler.js', () => ({
    resolveMassFear: vi.fn(async () => ({ type: 'popup', payload: {} })),
}));

// ── Re-import after mocking ────────────────────────────────────

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';

// ── Helpers ────────────────────────────────────────────────────

// Exact canonical 2024 Cunning Strike Trip option (public/data/2024/classes.json).
const TRIP_OPTION = {
    name: 'Trip',
    cost: '1d6',
    effect: 'prone',
    saveType: 'DEX',
    saveDc: 'ability',
    saveAbility: 'DEX',
    condition: 'prone',
    sizeLimit: 'large_or_smaller',
};

function makeTripAction() {
    return {
        name: 'Cunning Strike',
        description: 'Apply a rider effect on a hit.',
        automation: { type: 'attack_rider', options: [TRIP_OPTION] },
    };
}

function makePlayerStats() {
    return {
        name: 'TestHero',
        proficiency: 3,
        abilities: [{ name: 'Dexterity', bonus: 2 }],
        toolProficiencies: [],
        automation: { passives: [] },
    };
}

// Store-backed runtime mirror so the append → save → evict sequence behaves
// like the real in-memory store (same pattern as the eviction harness).
function installTargetEffectStore() {
    const store = { targetEffects: [], activeConditions: null };
    getRuntimeValue.mockImplementation((scope, key) => {
        if (scope === 'campaign' && key === 'targetEffects') return store.targetEffects;
        if (key === 'activeConditions') return store.activeConditions;
        return null;
    });
    setRuntimeValue.mockImplementation(async (scope, key, value) => {
        if (scope === 'campaign' && key === 'targetEffects') store.targetEffects = value;
        if (key === 'activeConditions') store.activeConditions = value;
    });
    return store;
}

function stubSave(saveResult) {
    createSaveListener.mockReturnValue({
        promptId: 'log-honesty-prompt',
        promise: Promise.resolve(saveResult),
    });
}

function riderAudit() {
    return addEntry.mock.calls.map(c => c[1]).find(r =>
        r.type === 'ability_use' && r.abilityName === 'Cunning Strike' && /save \(DC/.test(r.description || '')
    );
}

// ── Tests ──────────────────────────────────────────────────────

describe('handleRiderSave ability_use row branches its lead on the save outcome', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        {
            face: 'save SUCCESS reads "attempted on … succeeded — no effect" — never "applied to"',
            save: { success: true, roll: 9, total: 11, saveBonus: 2 },
            expected: 'Trip attempted on Goblin — Goblin rolled 9 on DEX save (DC 15), succeeded — no effect',
        },
        {
            face: 'save FAILURE keeps the "applied to … condition applied" bytes (nothing declined here)',
            save: { success: false, roll: 5, total: 7, saveBonus: 2 },
            expected: 'Trip applied to Goblin — Goblin rolled 5 on DEX save (DC 15), failed — prone condition applied',
        },
    ])('$face', async ({ save, expected }) => {
        installTargetEffectStore();
        stubSave(save);

        await applyRiderOption(makeTripAction(), makePlayerStats(), 'test-campaign', 'Goblin', ['Trip']);

        const audit = riderAudit();
        expect(audit).toBeDefined();
        expect(audit.description).toBe(expected);
    });
});
