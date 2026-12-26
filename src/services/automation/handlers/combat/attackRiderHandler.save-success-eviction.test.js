// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// attackRiderHandler.handleRiderSave ROW-LIFECYCLE lane: a SAVE SUCCESS evicts
// the pre-save descriptor row from the campaign-root targetEffects store —
// tuple-scoped (target+source+option+effect) so every other rider's rows
// survive, drain-to-evict (the emptied bucket is DELETEd via
// writeTargetEffectsBucket, never POSTed as an `[]` ghost) — and grants
// nothing. A FAILED save keeps the row byte-identical (this file owns the
// save-leg descriptor byte shape; attackRiderHandler.test.js defers it here)
// and grants the condition on the victim's activeConditions. Owned elsewhere:
// the ability_use log descriptions for both faces by
// attackRiderHandler.log-honesty.test.js; handle()/dispatch routing by
// attackRiderHandler.test.js; Shield Bash save flow by
// attackRiderHandler.save-flow.test.js; VT primary-save threading by
// attackRiderHandler.vt-primary-save.test.js; repeatSave turn-END descriptors by
// attackRiderHandler.repeat-save-descriptor.test.js (the Poison-success eviction
// is owned by THIS file);
// failed-save condition/clock grants by attackRiderHandler.daze-expiry.test.js.
// Deterministic, fully mocked, turn-based.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyRiderOption } from './attackRiderHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
    deleteRuntimeKey: vi.fn(),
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
    checkOncePerTurn: vi.fn().mockResolvedValue(null),
    checkOncePerTurnWithSkip: vi.fn().mockResolvedValue(null),
    markOncePerTurn: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./massFearHandler.js', () => ({
    resolveMassFear: vi.fn(async () => ({ type: 'popup', payload: {} })),
}));

// ── Re-import after mocking ────────────────────────────────────

import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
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

function makeAction() {
    return {
        name: 'Cunning Strike',
        description: 'Apply a rider effect on a hit.',
        automation: {
            type: 'attack_rider',
            options: [TRIP_OPTION],
        },
    };
}

function makePlayerStats() {
    return {
        name: 'TestHero',
        proficiency: 3,
        abilities: [
            { name: 'Dexterity', bonus: 2 },
        ],
        toolProficiencies: [],
        automation: { passives: [] },
    };
}

// Store-backed runtime mirror: setRuntimeValue('campaign','targetEffects',…)
// updates what the NEXT getRuntimeValue reads, so the append → save → evict
// sequence behaves like the real in-memory store.
function installTargetEffectStore(initial = []) {
    const store = { targetEffects: initial, activeConditions: null };
    getRuntimeValue.mockImplementation((scope, key) => {
        if (scope === 'campaign' && key === 'targetEffects') return store.targetEffects;
        if (key === 'activeConditions') return store.activeConditions;
        return null;
    });
    setRuntimeValue.mockImplementation(async (scope, key, value) => {
        if (scope === 'campaign' && key === 'targetEffects') store.targetEffects = value;
        if (key === 'activeConditions') store.activeConditions = value;
    });
    // Drain-to-evict: the shared writer DELETEs the emptied bucket instead of
    // POSTing []; the mirror reads the eviction as absence ([] for every
    // `|| []` reader).
    deleteRuntimeKey.mockImplementation((scope, key) => {
        if (scope === 'campaign' && key === 'targetEffects') store.targetEffects = [];
    });
    return store;
}

function stubSave(saveResult) {
    createSaveListener.mockReturnValue({
        promptId: 'trip-prompt',
        promise: Promise.resolve(saveResult),
    });
}

function teWrites() {
    return setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects');
}

// ── Tests ──────────────────────────────────────────────────────

describe('attackRiderHandler — Trip save-resolution row lifecycle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('save SUCCESS evicts the descriptor row: one append write, then a drain-to-evict DELETE; store ends empty and no condition is granted', async () => {
        const store = installTargetEffectStore([]);
        stubSave({ success: true, roll: 18, total: 20, saveBonus: 2 });

        const result = await applyRiderOption(makeAction(), makePlayerStats(), 'campaign', 'Goblin', ['Trip']);

        // Save legs resolve through handleRiderSave (CLA-376 contract: null).
        expect(result).toBeNull();

        // Exactly ONE targetEffects write — the pre-save append. The eviction
        // is the DELETE lane (no `[]` ghost POST), which the mirror reads as
        // an empty bucket for every `|| []` reader.
        expect(teWrites()).toHaveLength(1);
        expect(deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(store.targetEffects).toEqual([]);

        // Nothing was granted: the success face never touches activeConditions.
        expect(store.activeConditions).toBeNull();
    });

    it('save SUCCESS eviction is tuple-scoped: rows sharing target+source but a different option/effect survive the evict', async () => {
        const foreignHamstring = { target: 'Skeleton', source: 'TestHero', option: 'Hamstring', effect: 'speed_reduction', value: 10 };
        const foreignPoison = { target: 'Goblin', source: 'TestHero', option: 'Poison', effect: 'poisoned', value: null };
        const store = installTargetEffectStore([foreignHamstring, foreignPoison]);
        stubSave({ success: true, roll: 19, total: 21, saveBonus: 2 });

        await applyRiderOption(makeAction(), makePlayerStats(), 'campaign', 'Goblin', ['Trip']);

        // Append, then a whole-bucket POST of the survivors (the bucket is NOT
        // emptied, so no DELETE fires).
        const writes = teWrites();
        expect(writes).toHaveLength(2);
        expect(writes.at(-1)).toEqual(['campaign', 'targetEffects', [foreignHamstring, foreignPoison], 'campaign']);
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(store.targetEffects).toEqual([foreignHamstring, foreignPoison]);
    });

    it('save FAIL keeps the row byte-identical, grants the condition, and never evicts', async () => {
        const store = installTargetEffectStore([]);
        stubSave({ success: false, roll: 5, total: 7, saveBonus: 2 });

        const result = await applyRiderOption(makeAction(), makePlayerStats(), 'campaign', 'Goblin', ['Trip']);

        expect(result).toBeNull();

        // Exactly one write — the append; NO eviction on the fail face.
        expect(teWrites()).toHaveLength(1);
        expect(deleteRuntimeKey).not.toHaveBeenCalled();

        // The stored row carries the full save-leg descriptor byte shape
        // (exact equality — this file owns that shape; the sibling routing
        // suite defers it here).
        expect(store.targetEffects[0]).toEqual({
            target: 'Goblin',
            source: 'TestHero',
            option: 'Trip',
            effect: 'prone',
            value: null,
            noOpportunityAttacks: false,
            duration: 'until_start_of_next_turn',
            saveType: 'DEX',
            saveDc: 'ability',
            saveAbility: 'DEX',
            condition: 'prone',
            repeatingSave: false,
            requires: null,
            sizeLimit: 'large_or_smaller',
            movement: null,
            cost: '1d6',
            ignoreResistance: false,
            restoreCost: null,
            damageDoubled: false,
            damageExpression: null,
            damageType: null,
            label: 'Cunning Strike',
        });

        // Prone granted via the victim's activeConditions (the live-truth lane).
        expect(store.activeConditions).toEqual(['prone']);
    });
});
