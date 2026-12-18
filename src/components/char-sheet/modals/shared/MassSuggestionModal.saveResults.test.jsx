// @maintained-by-ai 2026-12-11
// Save-result event lane of MassSuggestionModal: how the modal resolves the
// save-result events answering player save prompts — charmed on fail (day-scale
// ladder), recorded via addTargetResult + a save_result log row, persisted to the
// table, and closed only once EVERY pending prompt has drained. Foreign/malformed
// events are inert and never detach the listener.
// Sibling lanes (do not re-grow here): render/NPC-resolution →
// MassSuggestionModal.test.jsx; pay-at-confirm slot → MassSuggestionModal.pay-at-confirm
// .test.jsx; save-dismissed → MassSuggestionModal.save-dismissed.test.jsx.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MassSuggestionModal from './MassSuggestionModal.jsx';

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
    addTargetResult: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// Need to import after mocking
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: 'Mass Suggestion',
    automation: { type: 'mass_suggestion' },
};

// Two player targets so the drain-to-close lane can be told apart from a
// close-on-first-answer regression. NPCs live in the sibling render test's fixture.
const baseCombatSummary = {
    creatures: [
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { wis: 1 } },
        { name: 'ClericAlly', type: 'player', currentHp: 28, maxHp: 28, saveBonuses: { wis: 2 } },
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

// Helper: render the chooser, select the given player targets, confirm — returning
// the promptIds the modal sent with its save prompts (in selection order).
async function selectAndConfirmPlayerTargets(targetNames, renderedProps = {}) {
    const props = { ...makeProps(), ...renderedProps };
    render(<MassSuggestionModal {...props} />);

    for (const name of targetNames) {
        fireEvent.click(screen.getByLabelText(new RegExp(name)));
    }

    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Mass Suggestion \\(${targetNames.length}\\)`) }));
    });

    return sendSavePrompt.mock.calls.map(call => call[1].promptId);
}

function dispatchSaveResult(detail) {
    return act(async () => {
        window.dispatchEvent(new CustomEvent('save-result', { detail }));
    });
}

function charmedConditionWrites(targetName = 'PlayerAlly') {
    return setRuntimeValue.mock.calls.filter(
        call => call[0] === targetName && call[1] === 'activeConditions'
    );
}

function targetResultCalls(saveResult) {
    return addTargetResult.mock.calls.filter(
        call => call[0] === campaignName && call[1]?.targetName === 'PlayerAlly' && call[1]?.saveResult === saveResult
    );
}

function loggedSaveResultRows() {
    return addEntry.mock.calls.map(c => c[1]).filter(e => e?.type === 'save_result');
}

beforeEach(() => {
    vi.resetAllMocks();
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    persistAndNotify.mockReturnValue(undefined);
});

describe('MassSuggestionModal - save-result event resolution', () => {
    it.each([
        {
            label: 'failed save',
            detail: { success: false, roll: 5, total: 6, saveBonus: 1 },
            charmed: true,
        },
        {
            label: 'passed save',
            detail: { success: true, roll: 18, total: 19, saveBonus: 1 },
            charmed: false,
        },
    ])('player $label: records the outcome with its roll, charms only on a fail, closes the modal', async ({ detail, charmed }) => {
        const onClose = vi.fn();
        const promptIds = await selectAndConfirmPlayerTargets(['PlayerAlly'], { onClose });

        await dispatchSaveResult({ promptId: promptIds[0], ...detail });

        await waitFor(() => {
            expect(onClose).toHaveBeenCalledTimes(1);
        });

        // Charmed state is written exactly once on a failure and never on a success.
        const charmedWrites = charmedConditionWrites('PlayerAlly');
        expect(charmedWrites).toHaveLength(charmed ? 1 : 0);
        if (charmed) {
            expect(charmedWrites[0][2]).toEqual(['charmed']);
        }

        // Day-scale ladder charm expiry (LANE G1: '24 hours' authored ⇒ finite
        // 14,400 rounds + derived until:'longRest'). Only a failure charms.
        if (charmed) {
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName: 'Wizard1',
                targetName: 'PlayerAlly',
                effects: [{ type: 'charmed', condition: 'charmed' }],
                campaignName,
                rounds: 14400,
                until: 'longRest',
            });
        } else {
            expect(addExpiration).not.toHaveBeenCalled();
        }

        // Rollbook record carries the player's rolled numbers and the charm outcome.
        const saveResult = charmed ? 'failure' : 'success';
        const results = targetResultCalls(saveResult);
        expect(results).toHaveLength(1);
        expect(results[0][1]).toEqual(expect.objectContaining({
            roll: detail.roll,
            total: detail.total,
            conditions: charmed ? ['charmed'] : [],
            appliedDamage: 0,
        }));

        // The campaign log carries exactly one save_result row for this resolution.
        const rows = loggedSaveResultRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            targetName: 'PlayerAlly',
            success: detail.success,
            roll: detail.roll,
            total: detail.total,
        });

        // The resolved state is persisted/notified to the rest of the table.
        expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
    });

    it('ignores malformed or foreign save-result events, yet still resolves its own pending prompt', async () => {
        const onClose = vi.fn();
        const promptIds = await selectAndConfirmPlayerTargets(['PlayerAlly'], { onClose });

        // A null detail, a detail with no promptId, and a foreign promptId must all
        // be inert — no state writes, no log rows, no close.
        for (const detail of [
            null,
            {},
            { promptId: 'not-our-prompt-id', success: false, roll: 5, total: 6, saveBonus: 1 },
        ]) {
            await dispatchSaveResult(detail);
        }

        expect(onClose).not.toHaveBeenCalled();
        expect(charmedConditionWrites('PlayerAlly')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addTargetResult).not.toHaveBeenCalled();
        expect(loggedSaveResultRows()).toHaveLength(0);

        // The ignored events must not detach the listener — the real answer still resolves.
        await dispatchSaveResult({ promptId: promptIds[0], success: true, roll: 18, total: 19, saveBonus: 1 });

        await waitFor(() => {
            expect(onClose).toHaveBeenCalledTimes(1);
        });
        expect(addExpiration).not.toHaveBeenCalled();
    });

    it('closes only when every pending player prompt has resolved — a partial drain keeps the modal open', async () => {
        const onClose = vi.fn();
        const promptIds = await selectAndConfirmPlayerTargets(['PlayerAlly', 'ClericAlly'], { onClose });
        expect(promptIds).toHaveLength(2);

        // Resolving the first of two prompts must NOT close: the second player still
        // owes an answer. Outlast the deferred-close window (500ms) to prove absence.
        await dispatchSaveResult({ promptId: promptIds[0], success: true, roll: 16, total: 17, saveBonus: 1 });
        await act(async () => { await new Promise(r => setTimeout(r, 550)); });
        expect(onClose).not.toHaveBeenCalled();

        // The last prompt resolves → pending drains to empty → modal closes, and the
        // charm lands on the SECOND target (proves each prompt routes to its own player).
        await dispatchSaveResult({ promptId: promptIds[1], success: false, roll: 4, total: 6, saveBonus: 2 });
        await waitFor(() => {
            expect(onClose).toHaveBeenCalledTimes(1);
        });
        expect(charmedConditionWrites('ClericAlly')).toHaveLength(1);
        expect(charmedConditionWrites('ClericAlly')[0][2]).toEqual(['charmed']);
    });

    it('two matching save-results in ONE flush resolve ONCE (fixpass#515 FACE-1): single charmed write, single expiry clock, single target result', async () => {
        const onClose = vi.fn();
        const promptIds = await selectAndConfirmPlayerTargets(['PlayerAlly'], { onClose });
        const detail = { promptId: promptIds[0], success: false, roll: 4, total: 6, saveBonus: 2 };

        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail }));
            window.dispatchEvent(new CustomEvent('save-result', { detail }));
        });

        // Resolved EXACTLY once — the duplicate died at the claimed-promptId
        // guard before the first await (the tail drain alone cannot stop a
        // same-flush duplicate: both handlers share the stale pendingPrompts
        // closure until React re-renders).
        expect(charmedConditionWrites('PlayerAlly')).toHaveLength(1);
        expect(charmedConditionWrites('PlayerAlly')[0][2]).toEqual(['charmed']);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(loggedSaveResultRows()).toHaveLength(1);
        expect(targetResultCalls('failure')).toHaveLength(1);
        // Confirm-time persist PLUS the resolution's own persist — a duplicate
        // would have stacked a third.
        expect(persistAndNotify).toHaveBeenCalledTimes(2);

        // Drain ran once → one deferred close (the pre-fix double drained
        // twice → two scheduled onClose calls).
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 1500 });

        // The tail ran: a late dispatch after the drain is inert.
        const rowsAfter = addEntry.mock.calls.length;
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail }));
        });
        expect(addEntry.mock.calls).toHaveLength(rowsAfter);
        expect(addTargetResult).toHaveBeenCalledTimes(1);
    });
});
