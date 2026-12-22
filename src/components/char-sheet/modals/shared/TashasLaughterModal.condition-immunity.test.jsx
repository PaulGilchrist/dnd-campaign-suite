// @maintained-by-ai 2026-12-21
// TashasLaughterModal condition-immunity gate lane (ledger #35 — ruling 5.7,
// owner ruling 2026-12-21): the modal-inline resolution face consults the SAME
// oracle the registered handler enforces (isConditionImmune2024 —
// tashasLaughterHandler.js tashasLaughterImmuneCondition), so a 2024 creature
// immune to Prone OR Incapacitated AUTOMATICALLY SUCCEEDS on the modal path
// too — no roll, no prompt, null-roll success ledger + immune save_result row
// naming the matched condition, zero condition writes, and the target counts
// as SAVED in the local tally (the popup's saved count — the handler lane's
// savedCount++ mirror). BOOK: condition immunity applies REGARDLESS of the
// resolution lane; auto-success is ALL-OR-NOTHING (#34(iv) — no partial
// application). The oracle is mocked wholesale here — this file owns the
// modal's CONSULTATION of the gate, not the oracle's two faces
// (charmImmunity.test.js owns those). The roster reaches the oracle BY
// REFERENCE (the #34(ii)/#1002 transport: hub → payload → prop — the #1034
// massSuggestion pin shape). NPC auto-roll adjudication lives in
// .npc-saves.test.jsx, player prompt resolution in .player-saves.test.jsx —
// not repeated here.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TashasLaughterModal from './TashasLaughterModal.jsx';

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

// Ruling 5.7 oracle mocked wholesale — this file owns the modal's CONSULTATION
// of the gate (immune → auto-succeeds), not the oracle's faces
// (charmImmunity.test.js owns those). beforeEach re-stubs it to false so a
// gate test's true never leaks — the #1034 massSuggestion idiom.
vi.mock('../../../../services/rules/features/charmImmunity.js', () => ({
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// Stub rollNpcSave at its seam (the HypnoticPatternModal.npc-saves idiom):
// the immune target must consume ZERO draws — a regression that lets it
// through to the roll lane throws "unexpected NPC save roll" (loud falsifier),
// and the non-immune outcome is driven deterministically.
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
    name: "Tasha's Hideous Laughter",
    automation: { type: 'tashas_hideous_laughter' },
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
        spellSlotLevel: 1,
        onClose: vi.fn(),
        ...overrides,
    };
}

// Name-based row lookup (mirrors the sibling lanes) — index-based access
// breaks on any row reorder; names are the fixture's stable identity.
function targetRow(name) {
    const rows = [...document.querySelectorAll('.secondary-target-row')];
    const row = rows.find(r => r.textContent.includes(name));
    if (!row) throw new Error(`target row for ${name} not found`);
    return row;
}

async function selectRows(names) {
    for (const name of names) {
        await act(async () => {
            fireEvent.click(targetRow(name));
        });
    }
}

async function clickConfirm() {
    await waitFor(() => {
        expect(screen.getByRole('button', { name: /Tasha's Hideous Laughter \(\d+\)/ })).toBeEnabled();
    });
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Tasha's Hideous Laughter \(\d+\)/ }));
    });
}

const entriesOf = (filter) => addEntry.mock.calls.map(c => c[1]).filter(filter);
const saveResultsFor = (name) =>
    entriesOf(e => e.type === 'save_result' && e.targetName === name);
const conditionWritesFor = (name) =>
    setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions' && c[0] === name);
const metaWritesFor = (name) =>
    setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditionMeta' && c[0] === name);
const targetEffectWrites = () =>
    setRuntimeValue.mock.calls
        .filter(c => c[1] === 'targetEffects' && c[0] === 'campaign')
        .map(c => c[2]);

beforeEach(() => {
    vi.resetAllMocks();
    // The gate lane's default posture: nobody immune (a gate test's true never
    // leaks across tests — the #1034 re-seed idiom).
    isConditionImmune2024.mockResolvedValue(false);
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    npcSaveStub.outcomes = [];
});

describe("TashasLaughterModal — condition-immunity gate (ruling 5.7, ledger #35)", () => {
    it('a Prone-immune target AUTOMATICALLY SUCCEEDS (no roll, no prompt, null-roll success ledger + immune save_result row naming the matched condition, NO conditions, counted as SAVED) while a non-immune target takes the normal save', async () => {
        // Only Goblin is immune to Prone. The roster rides the payload and
        // reaches the oracle BY REFERENCE (the #34(ii)/#1002 transport — the
        // strongest form of the threading pin).
        const roster = [{ name: 'PlayerAlly', rules: '2024', immunities: ['prone'] }];
        isConditionImmune2024.mockImplementation(async (csCreature, _characters, condition) =>
            csCreature?.name === 'Goblin' && condition === 'prone');
        npcSaveStub.outcomes = [{ success: false, roll: 1, bonus: 0 }]; // Orc: 1 + 0 = 1 < DC 14

        const setPopupHtml = vi.fn();
        // spellSlotLevel 2: the modal's maxTargets cap is max(1, slotLevel) —
        // a level-1 cast admits ONE target; the gate test resolves a PAIR
        // (immune + non-immune), so it needs the two-target cap.
        render(<TashasLaughterModal {...makeProps({ characters: roster, setPopupHtml, spellSlotLevel: 2 })} />);
        await selectRows(['Goblin', 'Orc']);
        await clickConfirm();

        // persistAndNotify is the last call in the resolution chain.
        await waitFor(() => {
            expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
        });

        // The oracle ran for the immune target with the combat row AND the
        // threaded roster (by reference).
        expect(isConditionImmune2024).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Goblin' }), roster, 'prone');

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
        expect(saveResultsFor('Goblin')).toHaveLength(1);
        expect(saveResultsFor('Goblin')[0]).toMatchObject({
            characterName: 'Wizard1',
            saveDc: 14,
            saveType: 'WIS',
            success: true,
            description: "Goblin automatically succeeds on the save against Tasha's Hideous Laughter (immune to the Prone condition).",
        });
        // NO condition/meta/expiration/targetEffect writes, NO prompt for Goblin.
        expect(conditionWritesFor('Goblin')).toHaveLength(0);
        expect(metaWritesFor('Goblin')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Goblin' }));
        expect(sendSavePrompt).not.toHaveBeenCalled();
        // The only targetEffect bucket written belongs to Orc — the immune
        // target never registers the concentration badge.
        expect(targetEffectWrites()).toHaveLength(1);
        expect(targetEffectWrites()[0].every(te => te.target === 'Orc')).toBe(true);

        // The non-immune target still takes the normal save and fails →
        // prone + incapacitated + backstop expiry.
        expect(conditionWritesFor('Orc')[0][2]).toEqual(['prone', 'incapacitated']);
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Orc' }));
        expect(saveResultsFor('Orc')[0]).toMatchObject({
            success: false,
            roll: 1,
            total: 1,
        });

        // The immune target counts as SAVED in the local tally — the no-prompt
        // popup names Orc as the only failure and counts 1 saved (the
        // handler lane's savedCount++ mirror).
        await waitFor(() => {
            expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                description: '1 creature(s) failed their save and are Prone and Incapacitated: Orc. 1 creature(s) saved.',
            }));
        });
    });

    it('an Incapacitated-immune target auto-succeeds too — the gate checks BOTH PHB conditions and the honest copy names the matched one (all-or-nothing)', async () => {
        // The matched-condition label is the SECOND clause's; the first
        // (prone) misses. The empty outcomes queue is the falsifier: the
        // immune target must consume NO roll — a regression into the roll lane
        // throws "unexpected NPC save roll".
        isConditionImmune2024.mockImplementation(async (csCreature, _characters, condition) =>
            csCreature?.name === 'Goblin' && condition === 'incapacitated');

        render(<TashasLaughterModal {...makeProps({ characters: [{ name: 'PlayerAlly', rules: '2024', immunities: ['incapacitated'] }] })} />);
        await selectRows(['Goblin']);
        await clickConfirm();

        await waitFor(() => {
            expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
        });

        // Both clauses consulted for the target (short-circuit order: prone
        // first, incapacitated second), roster by reference.
        expect(isConditionImmune2024).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Goblin' }), expect.any(Array), 'prone');
        expect(isConditionImmune2024).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Goblin' }), expect.any(Array), 'incapacitated');

        expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            targetName: 'Goblin',
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        }));
        expect(saveResultsFor('Goblin')).toHaveLength(1);
        expect(saveResultsFor('Goblin')[0]).toMatchObject({
            success: true,
            description: "Goblin automatically succeeds on the save against Tasha's Hideous Laughter (immune to the Incapacitated condition).",
        });
        expect(conditionWritesFor('Goblin')).toHaveLength(0);
        expect(metaWritesFor('Goblin')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(targetEffectWrites()).toHaveLength(0);
        expect(sendSavePrompt).not.toHaveBeenCalled();
    });

    it('a player-type target with no roster supplied degrades to the normal prompt — the gate consults the oracle, the prompt lane proceeds', async () => {
        // The UNSUPPLIED face: the direct render passes no characters prop, so
        // the oracle's 2nd arg is undefined; its roster-miss law leaves the
        // target not immune, so the player target degrades to the prompt.
        render(<TashasLaughterModal {...makeProps()} />);
        await selectRows(['PlayerAlly']);
        await clickConfirm();

        expect(isConditionImmune2024).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'PlayerAlly', type: 'player' }), undefined, 'prone');
        expect(sendSavePrompt).toHaveBeenCalledTimes(1);
        expect(sendSavePrompt.mock.calls[0][1]).toEqual(expect.objectContaining({ targetName: 'PlayerAlly' }));
        expect(conditionWritesFor('PlayerAlly')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
    });
});