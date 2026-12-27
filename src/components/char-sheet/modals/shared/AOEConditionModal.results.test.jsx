// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:17:14
// Results lane for AOEConditionModal: (1) activeConditions deduplication on fail-apply,
// (2) trap-blocking exclusion WIRING — the modal applies the SHARED trap core
// (TRAP_BLOCKING_EFFECTS / trapEffectBlocksAttack imported from
// AreaEffectTargetModalBase.jsx) through its own isTargetExcludedByTraps →
// eligibleTargets → CreatureSelectionModal gate. The core's own logic (same-source
// cage semantics, per-key membership) is owned by AreaEffectTargetModalBase.targets.test.jsx
// — this lane must NOT re-test it. Save resolution/prompts/logging lives in save-flow,
// overlay seams in overlay, SP-024 clocks in expiry, Heightened Spell in integration,
// render/selection in test.jsx.

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AOEConditionModal from './AOEConditionModal.jsx';

// ── Mocked modules ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// SP-024: fail grants stamp ONE addExpiration clock per failing target;
// the real expirationQueue stays inert in this harness.
vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// Re-import mocked modules
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';

// ── Test fixtures ──

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: 'Blinding Darkness',
};

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { con: 0 } },
        { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 22, saveBonuses: { con: 2 } },
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 } },
    ],
};

const baseEffects = [{ type: 'blinded', condition: 'blinded' }];

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'CON',
        saveDc: 12,
        effects: baseEffects,
        conditionLabel: 'Blinded',
        onClose: vi.fn(),
        ...overrides,
    };
}

// Route getRuntimeValue so only campaign targetEffects (trap lane) and per-target
// activeConditions (dedup lane) return what each test needs; everything else []
function mockRuntime({ targetEffects = [], activeConditions = [] } = {}) {
    getRuntimeValue.mockImplementation((_scope, key) => {
        if (key === 'targetEffects') return targetEffects;
        if (key === 'activeConditions') return activeConditions;
        return [];
    });
}

function selectTarget(name) {
    fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(name) }));
}

// ── Tests ──

describe('AOEConditionModal - Results & Behavior', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getCombatSummary.mockReturnValue(baseCombatSummary);
        addEntry.mockResolvedValue(undefined);
        getAllyList.mockReturnValue(null);
        mockRuntime();
    });

    // ── Condition deduplication ──

    it('does not duplicate an active condition and preserves unrelated conditions on a failed save', async () => {
        mockRuntime({ activeConditions: ['blinded', 'restrained'] });
        vi.spyOn(Math, 'random').mockReturnValue(0.01); // roll 1 + 0 < DC 12 → fail
        try {
            render(<AOEConditionModal {...makeProps()} />);
            selectTarget('Goblin');
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Blinding Darkness/ }));
            });

            await waitFor(() => {
                const writes = setRuntimeValue.mock.calls.filter(
                    call => call[0] === 'Goblin' && call[1] === 'activeConditions'
                );
                expect(writes.length).toBe(1);
                const conditions = writes[0][2].map(c => String(c).toLowerCase());
                expect(conditions.filter(c => c === 'blinded')).toHaveLength(1);
                expect(conditions).toContain('restrained');
                // Exact deduped set — nothing extra written alongside the survivors.
                expect(conditions).toHaveLength(2);
            });
        } finally {
            vi.restoreAllMocks();
        }
    });

    // ── Trap blocking exclusion (wiring-only: the shared core is owned by AreaEffectTargetModalBase.targets.test.jsx) ──

    describe('blocking effects exclude creatures from eligible targets', () => {
        it('excludes every target trapped by any trap effect; untrapped and non-trap-effect creatures stay selectable', () => {
            // One creature per TRAP_BLOCKING_EFFECTS entry (forcecage/maze/banishment/imprisonment)
            // plus a non-trap effect holder and a free creature as selectable negatives.
            getCombatSummary.mockReturnValue({
                creatures: [
                    { name: 'Goblin A', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { con: 0 } },
                    { name: 'Goblin B', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { con: 0 } },
                    { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 22, saveBonuses: { con: 2 } },
                    { name: 'Ogre', type: 'npc', currentHp: 20, maxHp: 23, saveBonuses: { con: 0 } },
                    { name: 'Zombie', type: 'npc', currentHp: 11, maxHp: 22, saveBonuses: { con: 0 } },
                    { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 } },
                ],
            });
            mockRuntime({
                targetEffects: [
                    { effect: 'forcecage', target: 'Goblin A', source: 'Wizard2' },
                    { effect: 'maze', target: 'Goblin B', source: 'Wizard2' },
                    { effect: 'banishment', target: 'Orc', source: 'Wizard2' },
                    { effect: 'imprisonment', target: 'Ogre', source: 'Wizard2' },
                    { effect: 'restrained', target: 'Zombie', source: 'Wizard2' },
                ],
            });

            render(<AOEConditionModal {...makeProps()} />);

            expect(screen.queryByText('Goblin A')).not.toBeInTheDocument();
            expect(screen.queryByText('Goblin B')).not.toBeInTheDocument();
            expect(screen.queryByText('Orc')).not.toBeInTheDocument();
            expect(screen.queryByText('Ogre')).not.toBeInTheDocument();
            expect(screen.getByText('Zombie')).toBeInTheDocument();
            expect(screen.getByText('PlayerAlly')).toBeInTheDocument();
        });
    });
});
