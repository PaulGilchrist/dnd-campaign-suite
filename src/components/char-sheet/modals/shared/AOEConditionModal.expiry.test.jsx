// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — consolidated 8 tests into 3 parameterized lanes (NPC / player / duration); summary-count + condition-application duplicates pruned (pinned more strongly in AOEConditionModal.save-flow.test.jsx)
// SP-024: Color Spray (2024, save_only) — Blinded condition never expired.
// Pins the fail-grant expiry clock (resolveConditionClock): ONE addExpiration
// per failing target ({rounds:1, expireOnCreatureName: caster} — CLA-045
// end-of-next-turn convention), no clock on successful saves, and no clock for
// spell-duration (concentration/minute) durations. Save-flow mechanics
// (condition writes, log rows, summary counts) are pinned by
// AOEConditionModal.save-flow.test.jsx and are deliberately not re-asserted.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AOEConditionModal from './AOEConditionModal.jsx';

// ── Mocked modules (mirror AOEConditionModal.save-flow.test.jsx) ──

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

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// Re-import mocked modules
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { addEntry } from '../../../../services/ui/logService.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';

// ── Fixtures ──

const campaignName = 'test-campaign';
const casterName = 'DivinationWizard';

const basePlayerStats = {
    name: casterName,
    level: 20,
    proficiency: 6,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
};

const baseAction = { name: 'Color Spray' };

const combatSummary = {
    creatures: [
        { name: 'Goblin 1', type: 'npc', currentHp: 7, maxHp: 7, saveBonuses: { con: 0 } },
        { name: 'Goblin 2', type: 'npc', currentHp: 7, maxHp: 7, saveBonuses: { con: 0 } },
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 } },
    ],
};

const blindedEffects = [{ type: 'blinded', condition: 'blinded' }];

// The ONE expected clock for a failed Instantaneous blinded grant: rounds:1
// anchored on the caster (CLA-045 end-of-next-turn convention).
const clockFor = targetName => ({
    attackerName: casterName,
    targetName,
    effects: [{ type: 'condition', condition: 'blinded' }],
    campaignName,
    rounds: 1,
    expireOnCreatureName: casterName,
});

// Deterministic flush inside act() — the modal's confirm/save-result lanes are
// async and un-awaited by fireEvent, and the window 'save-result' listener only
// registers after React flushes the pending-prompts render (a scheduler task).
// Real-time waitFor races that registration (full-suite load flake, 2026-10);
// yielding ONE macrotask inside act() drains the whole chain deterministically.
// Bounded event-loop yield only — no game-state timers.
function flush(action) {
    return act(async () => {
        if (action) action();
        await new Promise(resolve => setTimeout(resolve, 0));
    });
}

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'CON',
        saveDc: 19,
        effects: blindedEffects,
        conditionLabel: 'Blinded',
        duration: 'Instantaneous',
        onClose: vi.fn(),
        ...overrides,
    };
}

function selectTargets(...names) {
    const rows = document.querySelectorAll('.secondary-target-row');
    names.forEach(name => {
        const row = Array.from(rows).find(r => r.textContent.includes(name));
        fireEvent.click(row);
    });
}

function clickApply() {
    fireEvent.click(screen.getByRole('button', { name: /Color Spray/ }));
}

// saveDc 21 + con bonus 0 → every d20+0 < 21: deterministic fail.
// saveDc 1 → every d20+0 >= 1: deterministic success.
const ALWAYS_FAIL_DC = 21;
const ALWAYS_SAVE_DC = 1;

beforeEach(() => {
    vi.resetAllMocks();
    getCombatSummary.mockReturnValue(combatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    persistAndNotify.mockReturnValue(undefined);
    getAllyList.mockReturnValue(null);
});

describe('AOEConditionModal — SP-024 fail-grant expiry clock', () => {
    it.each([
        { label: 'a failed save stamps ONE clock per failing target', dc: ALWAYS_FAIL_DC, arms: true },
        { label: 'a successful save arms no clock', dc: ALWAYS_SAVE_DC, arms: false },
    ])('NPC lane: $label', async ({ dc, arms }) => {
        render(<AOEConditionModal {...makeProps({ saveDc: dc })} />);
        selectTargets('Goblin 1', 'Goblin 2');
        clickApply();
        await flush();

        if (arms) {
            // ONE call per target (sequential clocks race — §38/CLA-045), full
            // payload pinned: caster-anchored rounds:1 Instantaneous clock.
            expect(addExpiration).toHaveBeenCalledTimes(2);
            expect(addExpiration).toHaveBeenCalledWith(clockFor('Goblin 1'));
            expect(addExpiration).toHaveBeenCalledWith(clockFor('Goblin 2'));
        } else {
            expect(addExpiration).not.toHaveBeenCalled();
            expect(persistAndNotify).toHaveBeenCalled();
        }
    });

    it.each([
        { label: 'a failing result arms the caster-anchored clock', success: false, detail: { roll: 4, total: 4, saveBonus: 0 }, arms: true },
        { label: 'a succeeding result arms nothing', success: true, detail: { roll: 15, total: 16, saveBonus: 1 }, arms: false },
    ])('player lane: $label', async ({ success, detail, arms }) => {
        render(<AOEConditionModal {...makeProps()} />);
        selectTargets('PlayerAlly');
        clickApply();

        // Flush FIRST so the window 'save-result' listener is registered (see
        // flush note), then read the pending-prompt write for the promptId.
        await flush();
        const promptId = setRuntimeValue.mock.calls
            .find(c => c[1] === 'pendingSaveListenerPrompts')[2][0];

        // Fire + flush in ONE act() so handleSaveResult's un-awaited setState
        // tail (setResults/setPendingPrompts) settles deterministically.
        await flush(() => fireEvent(window, new CustomEvent('save-result', {
            detail: { promptId, success, ...detail },
        })));

        if (arms) {
            expect(addExpiration).toHaveBeenCalledTimes(1);
            expect(addExpiration).toHaveBeenCalledWith(clockFor('PlayerAlly'));
        } else {
            expect(addExpiration).not.toHaveBeenCalled();
            expect(persistAndNotify).toHaveBeenCalled();
        }
    });

    it.each([
        { duration: '2 rounds', rounds: 2 },
        { duration: 'Concentration, up to 1 minute', rounds: null },
    ])('spell duration "$duration" derives rounds: $rounds', async ({ duration, rounds }) => {
        render(<AOEConditionModal {...makeProps({ saveDc: ALWAYS_FAIL_DC, duration })} />);
        selectTargets('Goblin 2');
        clickApply();
        await flush();

        if (rounds === null) {
            // Spell-duration lifecycle (Entangle/Grease twins): the condition
            // lives with the spell duration — a rounds:1 clock would cut it
            // short, so NO expiration is armed.
            expect(addExpiration).not.toHaveBeenCalled();
        } else {
            // Round-based durations parse out of the authored text and stay
            // anchored on the caster.
            expect(addExpiration).toHaveBeenCalledTimes(1);
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds, expireOnCreatureName: casterName }));
        }
    });
});