// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:19:24
// SaveAttackHealModal — save-dismissed drain (save-dismissed sweep family,
// 2026-11-05). The base lane freezes buttonless at "Waiting for save roll..."
// until every prompt resolves via save-result; the GM's un-rolled Dismiss used
// to strand it forever. The consumer's handleSaveDismissedOverride must drain
// the broadcast with a neutral "Save dismissed — no damage" row + save_dismissed
// log row so the base's all-resolved gate fires and the HEAL step presents —
// NO damage applied and NO lastAttack overwrite (a dismissed save is never
// adjudicated as a failed save). Every assertion is dispatch-observable: render
// the real modal, fire the queue's save-dismissed broadcast exactly as
// SavePromptModal does, read the resulting face. The base forwarding contract
// is pinned in AreaEffectTargetModalBase.save-dismissed.test.jsx; the
// save-result lane in SaveAttackHealModal.saveFlows.test.jsx. Harness mirrors
// saveFlows (shared test-utils, prop-capturing not needed — the real base runs).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackHealModal from './SaveAttackHealModal.jsx';
import { setApplyBusy } from './areaEffectModalInstances.js';

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(() => 10),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../../services/ui/utils.js', () => {
    let counter = 0;
    return { default: { guid: vi.fn(() => `test-guid-${++counter}`) } };
});

vi.mock('../../../../services/ui/storage.js', () => ({
    default: { set: vi.fn(), get: vi.fn(() => null) },
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/automation/common/healingRoll.js', () => ({
    logHealingToSSE: vi.fn(),
}));

import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import { makeProps, getCheckboxByName } from './SaveAttackHealModal.test-utils.js';

// One player target: apply prompts (no auto-rolled NPC legs), so every roll
// after this point would mean the dismiss lane leaked into dice territory.
const onePlayerSummary = {
    creatures: [{ name: 'Player One', type: 'player', currentHitPoints: 100 }],
};

async function armOnePrompt() {
    fireEvent.click(getCheckboxByName('Player One'));
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Divine Smite/ }));
        await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(document.body.textContent).toMatch(/Waiting for save roll\.\.\./);
    return savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
}

// The resolved result row for a target, located by its full visible text
// ("<name>: <outcome>") — same helper idiom as saveFlows.test.jsx.
function getResultRow(name, outcomeText) {
    const full = `${name}: ${outcomeText}`;
    return screen.getByText((_content, element) =>
        element?.textContent === full && !!element?.querySelector(':scope > strong'));
}

describe('SaveAttackHealModal — save-dismissed drain', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        diceRoller.rollExpression.mockImplementation((expr) => {
            throw new Error(`Unexpected roll expression on the dismiss lane: ${expr}`);
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        setApplyBusy(false);
    });

    it('a matching save-dismissed drains the prompt with a neutral no-damage row, unlocks the HEAL step, logs one save_dismissed row — zero damage, zero lastAttack', async () => {
        // Safe sink: the dismiss lane must never reach the engine — if it did,
        // the not-called pin fails instead of running the real damage code.
        const applySpy = vi.spyOn(applyDamage, 'applyDamageToTarget').mockImplementation(
            async (_combatSummary, _targetName, damage) => ({ finalDamage: damage })
        );
        render(<SaveAttackHealModal {...makeProps({ combatSummary: onePlayerSummary })} />);
        const promptId = await armOnePrompt();
        // Flush the apply-phase calls so every assertion below is caused by the
        // dismiss broadcast alone.
        vi.clearAllMocks();

        // The queue's un-rolled Dismiss, dispatched exactly as SavePromptModal fires it.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-dismissed', {
                detail: { promptId, targetName: 'Player One' },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // The un-freeze (the whole point of the fix): the waiting row is gone,
        // the neutral dismissed row stands in its place, the all-resolved gate
        // fires and the post-resolution HEAL step presents.
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        getResultRow('Player One', 'Save dismissed — no damage');
        await waitFor(() => {
            expect(screen.getByRole('button', { name: /Heal Selected/ })).toBeInTheDocument();
        });

        // Neutral drain: no damage applied, and the dismissed save is NEVER
        // adjudicated as a failed save (no lastAttack overwrite).
        expect(applySpy).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'lastAttack', expect.anything(), expect.anything());

        // The durable record: EXACTLY one honest save_dismissed row, zero
        // fabricated roll rows.
        const dismissedRows = logService.addEntry.mock.calls
            .map(c => c[1])
            .filter(e => e && e.type === 'automation');
        expect(dismissedRows).toHaveLength(1);
        expect(dismissedRows[0]).toMatchObject({
            automationType: 'save_dismissed',
            characterName: 'Cleric1',
            abilityName: 'Divine Smite',
            targetName: 'Player One',
        });
        applySpy.mockRestore();
    });

    it('a save-dismissed naming a DIFFERENT promptId is inert — the prompt stays pending and nothing drains', async () => {
        const applySpy = vi.spyOn(applyDamage, 'applyDamageToTarget').mockImplementation(
            async (_combatSummary, _targetName, damage) => ({ finalDamage: damage })
        );
        render(<SaveAttackHealModal {...makeProps({ combatSummary: onePlayerSummary })} />);
        await armOnePrompt();
        vi.clearAllMocks();

        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-dismissed', {
                detail: { promptId: 'not-my-prompt', targetName: 'Player One' },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // The stranger's dismiss must not touch this prompt: it stays pending,
        // no dismissed row, no log, no damage.
        expect(document.body.textContent).toMatch(/Waiting for save roll\.\.\./);
        expect(document.body.textContent).not.toMatch(/Save dismissed/);
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(applySpy).not.toHaveBeenCalled();
        applySpy.mockRestore();
    });
});