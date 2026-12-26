// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// HypnoticPatternModal condition-immunity gate lane (ledger #35 — ruling 5.7,
// owner ruling 2026-12-21): the modal-inline resolution face consults the SAME
// oracle the registered handler enforces (isConditionImmune2024 —
// hypnoticPatternHandler.js hypnoticPatternImmuneCondition), so a 2024
// creature immune to Charmed OR Incapacitated AUTOMATICALLY SUCCEEDS on the
// modal path too — no roll, no prompt, null-roll success ledger + immune
// save_result row naming the matched condition, zero condition writes. BOOK:
// condition immunity applies REGARDLESS of the resolution lane; auto-success
// is ALL-OR-NOTHING (#34(iv) — no partial application). The oracle is mocked
// wholesale here — this file owns the modal's CONSULTATION of the gate, not
// the oracle's two faces (charmImmunity.test.js owns those). The roster
// reaches the oracle BY REFERENCE (the #34(ii)/#1002 transport: hub →
// payload → prop — the #1034 massSuggestion pin shape). NPC auto-roll
// adjudication lives in .npc-saves.test.jsx, player prompt resolution in
// .player-saves.test.jsx — not repeated here.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HypnoticPatternModal from './HypnoticPatternModal.jsx';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

// Ruling 5.7 oracle mocked wholesale — this file owns the modal's CONSULTATION
// of the gate (immune → auto-succeeds), not the oracle's faces
// (charmImmunity.test.js owns those). beforeEach re-stubs it to false so a
// gate test's true never leaks — the #1034 massSuggestion idiom.
vi.mock('../../../../services/rules/features/charmImmunity.js', () => ({
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// Stub rollNpcSave at its seam (the .npc-saves idiom): the immune target must
// consume ZERO draws — a regression that lets it through to the roll lane
// throws "unexpected NPC save roll" (loud falsifier), and the non-immune
// outcome is driven deterministically.
const npcSaveStub = vi.hoisted(() => ({ outcomes: [] }));
vi.mock('./AreaEffectSaveFlow.utils.js', async () => {
    const actual = await vi.importActual('./AreaEffectSaveFlow.utils.js');
    return {
        ...actual,
        rollNpcSave: (target, _saveType, _saveDc) => {
            const outcome = npcSaveStub.outcomes.shift();
            if (!outcome) throw new Error(`unexpected NPC save roll for ${target?.name} (no outcome queued)`);
            const { success, roll, bonus = 0 } = outcome;
            const total = roll + bonus;
            return { saveBonus: bonus, saveRoll: roll, saveTotal: total, success };
        },
    };
});

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { isConditionImmune2024 } from '../../../../services/rules/features/charmImmunity.js';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: 'Hypnotic Pattern',
    automation: { type: 'hypnotic_pattern' },
};

const baseCombatSummary = {
    creatures: [
        { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { wis: 0 } },
        { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 22, saveBonuses: { wis: 2 } },
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { wis: 1 } },
    ],
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'WIS',
        saveDc: 14,
        onClose: vi.fn(),
        ...overrides,
    };
}

// Name-based row lookup (mirrors the sibling lanes) — index-based access
// breaks on any row reorder; names are the fixture's stable identity.
function rowFor(name) {
    return [...document.querySelectorAll('.secondary-target-row')].find(row => row.textContent.includes(name));
}

// Select targets by NAME, then confirm; the confirm label carries the
// selection count (the .npc-saves idiom).
async function selectAndConfirm(names) {
    for (const name of names) {
        const row = rowFor(name);
        expect(row, `target row for ${name}`).toBeDefined();
        await act(async () => { fireEvent.click(row); });
    }
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Hypnotic Pattern \\(${names.length}\\)`) }));
    });
}

const conditionWritesFor = (name) =>
    setRuntimeValue.mock.calls.filter(call => call[0] === name && call[1] === 'activeConditions');

const saveResultLogs = () =>
    addEntry.mock.calls.filter(call => call[1]?.type === 'save_result');

beforeEach(() => {
    vi.resetAllMocks();
    // The gate lane's default posture: nobody immune (a gate test's true never
    // leaks across tests — the #1034 re-seed idiom).
    isConditionImmune2024.mockResolvedValue(false);
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    getAllyList.mockReturnValue(null);
    npcSaveStub.outcomes = [];
});

describe('HypnoticPatternModal — condition-immunity gate (ruling 5.7, ledger #35)', () => {
    it('a Charmed-immune target AUTOMATICALLY SUCCEEDS (no roll, no prompt, null-roll success ledger + immune save_result row naming the matched condition, NO conditions) while a non-immune target takes the normal save', async () => {
        // Only Goblin is immune to Charmed. The roster rides the payload and
        // reaches the oracle BY REFERENCE (the #34(ii)/#1002 transport — the
        // strongest form of the threading pin).
        const roster = [{ name: 'PlayerAlly', rules: '2024', immunities: ['charmed'] }];
        isConditionImmune2024.mockImplementation(async (csCreature, _characters, condition) =>
            csCreature?.name === 'Goblin' && condition === 'charmed');
        npcSaveStub.outcomes = [{ success: false, roll: 1, bonus: 0 }]; // Orc: 1 + 0 = 1 < DC 14

        render(<HypnoticPatternModal {...makeProps({ characters: roster })} />);
        await selectAndConfirm(['Goblin', 'Orc']);

        // persistAndNotify is the last call in the resolution chain.
        await waitFor(() => {
            expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
        });

        // The oracle ran for the immune target with the combat row AND the
        // threaded roster (by reference).
        expect(isConditionImmune2024).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Goblin' }), roster, 'charmed');

        // Goblin (immune) auto-succeeds: null-roll success ledger...
        expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            targetName: 'Goblin',
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        }));
        // ...and the immune save_result row naming the matched condition (the
        // handler's exact copy — no rolled numbers; it never rolled). Goblin
        // consumed ZERO draws — the single queued outcome belongs to Orc.
        expect(saveResultLogs()).toHaveLength(2); // Goblin immune + Orc failure, no phantom rows
        expect(saveResultLogs().some(call => call[1].targetName === 'Goblin' && call[1].description ===
            'Goblin automatically succeeds on the save against Hypnotic Pattern (immune to the Charmed condition).')).toBe(true);
        // NO condition write, NO expiration, NO prompt for Goblin.
        expect(conditionWritesFor('Goblin')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Goblin' }));
        expect(sendSavePrompt).not.toHaveBeenCalled();

        // The non-immune target still takes the normal save and fails →
        // charmed + incapacitated + speed_zero + backstop expiry. The
        // failure-row COPY is owned by .npc-saves.test.jsx — here only the
        // lane matters: Orc failed via the normal save, not the immunity lane.
        expect(conditionWritesFor('Orc')[0][2]).toEqual(['charmed', 'incapacitated', 'speed_zero']);
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Orc' }));
        expect(saveResultLogs().some(call => call[1].targetName === 'Orc' && call[1].success === false)).toBe(true);
    });

    it('an Incapacitated-immune target auto-succeeds too — the honest copy names the MATCHED condition (all-or-nothing)', async () => {
        // The matched-condition label is the SECOND clause's; the first
        // (charmed) misses. The empty outcomes queue is the falsifier: the
        // immune target must consume NO roll — a regression into the roll lane
        // throws "unexpected NPC save roll". (The clause ORDER is internal —
        // the matched-label row below fully pins the behavior.)
        isConditionImmune2024.mockImplementation(async (csCreature, _characters, condition) =>
            csCreature?.name === 'Goblin' && condition === 'incapacitated');

        render(<HypnoticPatternModal {...makeProps({ characters: [{ name: 'PlayerAlly', rules: '2024', immunities: ['incapacitated'] }] })} />);
        await selectAndConfirm(['Goblin']);

        await waitFor(() => {
            expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
        });

        expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            targetName: 'Goblin',
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        }));
        expect(saveResultLogs()).toHaveLength(1);
        expect(saveResultLogs()[0][1]).toEqual(expect.objectContaining({
            type: 'save_result',
            characterName: 'Wizard1',
            targetName: 'Goblin',
            saveDc: 14,
            saveType: 'WIS',
            success: true,
            description: 'Goblin automatically succeeds on the save against Hypnotic Pattern (immune to the Incapacitated condition).',
        }));
        expect(conditionWritesFor('Goblin')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(sendSavePrompt).not.toHaveBeenCalled();
    });

    it('an immune PLAYER-type target auto-succeeds too — the gate runs for EVERY target type, so an immune player gets NO prompt', async () => {
        // The gate consults the oracle BEFORE the NPC/player branch splits
        // (resolveAllSaves), so ruling 5.7 applies to player targets as well —
        // an immune player must never be prompted. (The non-immune prompt lane
        // is owned by .player-saves.test.jsx and the oracle's roster-miss law
        // by charmImmunity.test.js — neither is repeated here.)
        const roster = [{ name: 'PlayerAlly', rules: '2024', immunities: ['charmed'] }];
        isConditionImmune2024.mockImplementation(async (csCreature, _characters, condition) =>
            csCreature?.name === 'PlayerAlly' && condition === 'charmed');

        render(<HypnoticPatternModal {...makeProps({ characters: roster })} />);
        await selectAndConfirm(['PlayerAlly']);

        await waitFor(() => {
            expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
        });

        // The gate ran for the PLAYER target with the threaded roster BY
        // REFERENCE (same transport pin as the NPC lane).
        expect(isConditionImmune2024).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'PlayerAlly', type: 'player' }), roster, 'charmed');

        // Auto-success: null-roll success ledger + immune save_result row
        // naming the matched condition.
        expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            targetName: 'PlayerAlly',
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        }));
        expect(saveResultLogs()).toHaveLength(1);
        expect(saveResultLogs()[0][1]).toEqual(expect.objectContaining({
            success: true,
            description: 'PlayerAlly automatically succeeds on the save against Hypnotic Pattern (immune to the Charmed condition).',
        }));
        // NO prompt — the immune lane suppresses the player branch entirely.
        expect(sendSavePrompt).not.toHaveBeenCalled();
        expect(conditionWritesFor('PlayerAlly')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
    });
});