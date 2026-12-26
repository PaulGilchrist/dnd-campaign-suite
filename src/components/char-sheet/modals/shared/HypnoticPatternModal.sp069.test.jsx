// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// HypnoticPatternModal SP-069 lane: description/note rendering (30-foot Cube
// regression pin, interpolated save + DC) and the CLA-101 re-entry latch — a
// mixed NPC+player cast with repeated confirm clicks must run the save lane
// exactly once while the player prompt stays pending. The picker's own
// committed face (DISABLED CTA + picker-committed note) is the shared
// picker's law — pinned in CreatureSelectionModal.test.jsx "central committed
// latch" and NOT re-asserted here; this file owns the HOST's guarantee
// (confirmStartedRef behind the picker latch) via the exactly-once
// accounting below. The NPC roll is stubbed at the rollNpcSave seam
// (.npc-saves.test.jsx fleet convention — no Math.random games). NPC save
// resolution lives in .npc-saves.test.jsx, player save resolution in
// .player-saves.test.jsx, careful/heighten metamagic in .metamagic.test.jsx,
// overlay/unmount guard in .advanced.test.jsx.
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

// Stub rollNpcSave at its seam (.npc-saves.test.jsx fleet convention): the
// one NPC save is driven explicitly, no Math.random roulette (the old
// Math.random(0.01) spy coupled this test to the RNG internals of BOTH
// rollNpcSave and issuePlayerSavePrompt). Everything else in the shared save
// flow stays real, so condition application, logging, and prompt dispatch
// are verified as-is.
const npcSaveStub = vi.hoisted(() => ({ outcomes: [] }));
vi.mock('./AreaEffectSaveFlow.utils.js', async () => {
    const actual = await vi.importActual('./AreaEffectSaveFlow.utils.js');
    return {
        ...actual,
        rollNpcSave: (target, _saveType, _saveDc) => {
            const outcome = npcSaveStub.outcomes.shift();
            if (!outcome) throw new Error(`unexpected NPC save roll for ${target?.name} (no outcome queued)`);
            const { success, roll, bonus = 0 } = outcome;
            return { saveBonus: bonus, saveRoll: roll, saveTotal: roll + bonus, success };
        },
    };
});

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'DivinationWizard',
    level: 20,
    proficiency: 6,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
};

const baseAction = {
    name: 'Hypnotic Pattern',
    automation: { type: 'hypnotic_pattern' },
};

const baseCombatSummary = {
    creatures: [
        { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11, saveBonuses: { wis: 0 } },
        { name: 'Bandit Captain 1', type: 'npc', currentHp: 52, maxHp: 52, saveBonuses: { wis: 3 } },
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { wis: 1 } },
    ],
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'WIS',
        saveDc: 19,
        onClose: vi.fn(),
        ...overrides,
    };
}

// Select targets by NAME (never row index — row order is a rendering detail,
// .npc-saves.test.jsx convention).
const rowFor = (name) =>
    [...document.querySelectorAll('.secondary-target-row')].find(row => row.textContent.includes(name));

const activeConditionWrites = () =>
    setRuntimeValue.mock.calls.filter(call => call[1] === 'activeConditions');

beforeEach(() => {
    vi.resetAllMocks();
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    getAllyList.mockReturnValue(null);
    npcSaveStub.outcomes = [];
});

afterEach(() => {
    cleanup();
});

describe('HypnoticPatternModal — SP-069', () => {
    it('renders the description as a 30-foot Cube (not the old 20-foot-radius sphere) with the interpolated save + DC, and the shake-free note', () => {
        const { rerender } = render(<HypnoticPatternModal {...makeProps()} />);

        const description = () => document.querySelector('.sp-body p:not(.sp-note)');
        expect(description().textContent).toContain('30-foot Cube');
        expect(description().textContent).toContain('WIS');
        expect(description().textContent).toContain('DC 19');
        // Regression pin: the historical wrong area text must never reappear.
        expect(document.body.textContent).not.toContain('20-foot-radius sphere');

        const note = document.querySelector('.sp-note');
        expect(note.textContent).toContain('Charmed');
        expect(note.textContent).toContain('Incapacitated');
        expect(note.textContent).toContain('Speed 0');
        expect(note.textContent).toContain('shake it free');

        // Interpolation proof: the DC is a cast-context prop, never hardcoded
        // — a re-render with a different DC shows the new DC.
        rerender(<HypnoticPatternModal {...makeProps({ saveDc: 21 })} />);
        expect(description().textContent).toContain('DC 21');
    });

    it('CLA-101 latch: three confirm clicks on a mixed NPC+player cast run the save lane exactly once while the player prompt stays pending', async () => {
        // Bandit 1's save is forced-fail vs DC 19 at the rollNpcSave seam.
        // The player reply is never sent, so the prompt stays pending with
        // the picker still mounted — exactly the scenario where an un-latched
        // re-entry double-paid.
        npcSaveStub.outcomes = [{ success: false, roll: 1, bonus: 0 }]; // 1 + 0 < DC 19
        const onClose = vi.fn();

        render(<HypnoticPatternModal {...makeProps({ onClose })} />);

        const banditRow = rowFor('Bandit 1');
        const allyRow = rowFor('PlayerAlly');
        expect(banditRow, 'Bandit 1 row').toBeDefined();
        expect(allyRow, 'PlayerAlly row').toBeDefined();
        await act(async () => { fireEvent.click(banditRow); }); // npc
        await act(async () => { fireEvent.click(allyRow); }); // player

        const confirm = () => screen.getByRole('button', { name: /Hypnotic Pattern \(2\)/ });
        await act(async () => { fireEvent.click(confirm()); });
        // The picker's committed face is its own law (CreatureSelectionModal
        // .test.jsx "central committed latch"); this host's guarantee is the
        // exactly-once accounting below — every repeated click must run the
        // save lane zero additional times.
        await act(async () => { fireEvent.click(confirm()); });
        await act(async () => { fireEvent.click(confirm()); });

        await waitFor(() => {
            // The NPC roll was consumed exactly once — the save lane really
            // ran the roll exactly once (a re-run would attempt a second roll
            // and the seam stub would throw).
            expect(npcSaveStub.outcomes).toHaveLength(0);

            // NPC resolved exactly once with the full condition trio.
            const npcWrites = setRuntimeValue.mock.calls.filter(
                call => call[0] === 'Bandit 1' && call[1] === 'activeConditions'
            );
            expect(npcWrites).toHaveLength(1);
            expect(npcWrites[0][2]).toEqual(['charmed', 'incapacitated', 'speed_zero']);

            // Player prompted exactly once, not resolved — still pending.
            expect(sendSavePrompt).toHaveBeenCalledTimes(1);
            expect(sendSavePrompt.mock.calls[0][1]).toMatchObject({
                targetName: 'PlayerAlly',
                saveType: 'WIS',
                saveDc: 19,
            });

            // Cast logged exactly once, with both targets accounted for —
            // this is the assertion a broken latch fails first (the repeated
            // confirm re-enters logAbilityUseSelection before the roll).
            const abilityLogs = addEntry.mock.calls
                .map(call => call[1])
                .filter(entry => entry?.type === 'ability_use' && entry?.abilityName === 'Hypnotic Pattern');
            expect(abilityLogs).toHaveLength(1);
            expect(abilityLogs[0].description).toContain('Selecting 2 target(s)');
        });

        // Exactly one expiry schedule (the failed NPC); no other target gained
        // conditions, and the unresolved cast must not close the modal.
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Bandit 1' }));
        expect(activeConditionWrites().filter(call => call[0] !== 'Bandit 1')).toHaveLength(0);
        expect(onClose).not.toHaveBeenCalled();
    });
});