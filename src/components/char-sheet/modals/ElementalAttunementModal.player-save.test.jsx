// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:49:12
/**
 * ElementalAttunementModal — NO-PROMPT census (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * fabricated PLAYER save-prompt flow — sendSavePrompt per player target with a pre-rolled
 * rawDamage echo, the save-result event listener (claim-once, rawDamage-missing refusal,
 * null-combat-summary refusal), the resistance fold on apply, and the listener lifecycle.
 * None of that exists in the book: the book-true Elemental Attunement (PHB 2024,
 * Warrior of the Elements, pp. 106-107) prompts NO saves — it is a self-imbue.
 *
 * The book-true inverse, pinned here:
 *   1. no save listeners arm — on mount AND across the commit (the fabrication's
 *      save-result/save-dismissed drain never mounts);
 *   2. Activate sends ZERO save prompts and deals ZERO damage, and the commit writes
 *      ONLY the player's own keys (a live combat with other creatures on offer gets no
 *      writes). The exact TWO-write args + spend/flag→clock order are owned by
 *      .deactivation.test.jsx — not re-walked here;
 *   3. a save-result event dispatched AFTER the commit is inert — no listener, no writes
 *      (the orphaned-prompt stranding family this lane used to fix has no prompts to
 *      strand: the lane produces none).
 *
 * Ownership map (siblings, do not duplicate):
 * - .npc-save.test.jsx — the NPC-side census (no combat reads, no damage, no dice).
 * - .phase-flow.test.jsx — the commit writes' exact args + double-tap.
 * - .deactivation.test.jsx — the exact write census (exactly TWO writes, exact args, order).
 * - .save-dismissed.test.jsx — the dismissed-lane deadness.
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

// Dead-lane regression guards (same posture as .npc-save.test.jsx).
vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    setCombatSummaryCache: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', async (importOriginal) => ({
    ...await importOriginal(),
    applyDamageToTarget: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import * as combatData from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

const BOOK_DESCRIPTION = 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. You gain the following benefits while this feature is active. <ul><li><b>Reach.</b> When you make an Unarmed Strike, your reach is 10 feet greater than normal, as elemental energy extends from you.</li><li><b>Elemental Strikes.</b> Whenever you hit with your Unarmed Strike, you can cause it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal damage type. When you deal one of these types with it, you can also force the target to make a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or away from you, as elemental energy swirls around it.</li></ul>';

const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: BOOK_DESCRIPTION,
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

function seedFocusPoints(amount) {
    runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? amount : null));
}

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    expirations.addExpiration.mockReset();
    sendSavePrompt.mockReset();
    combatData.getCombatSummary.mockReset().mockReturnValue(null);
    applyDamageToTarget.mockReset();
});

describe('ElementalAttunementModal — activation prompts no saves', () => {

    it('no save listeners arm on mount or across the commit', () => {
        const addSpy = vi.spyOn(window, 'addEventListener');
        seedFocusPoints(5);
        render(<ElementalAttunementModal {...makeProps()} />);

        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));
        expect(addSpy).not.toHaveBeenCalledWith('save-dismissed', expect.any(Function));

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));
        expect(addSpy).not.toHaveBeenCalledWith('save-dismissed', expect.any(Function));
    });

    it('Activate sends ZERO save prompts and deals ZERO damage — with a live combat on offer, writes go ONLY to the player keys', () => {
        // The mocks SERVE the fabricated prompts/damage's raw material — a live combat
        // with another creature in it — so any re-introduced prompt/damage dependency
        // gets non-empty data and trips the zero-call pins below.
        seedFocusPoints(5);
        combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Paladin1', type: 'player' }] });
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // The commit actually landed: a completed self-imbue, not a silent refusal.
        expect(props.onClose).toHaveBeenCalledTimes(1);

        // The book-true activation prompts no saves and deals no damage.
        expect(sendSavePrompt).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();

        // Player-only write census: EVERY store write names the player — no other
        // creature (the combat's Paladin1 included) is ever written, and the commit
        // writes at least once.
        expect(new Set(runtime.setRuntimeValue.mock.calls.map(([name]) => name)))
            .toEqual(new Set([PLAYER]));
    });

    it('a save-result event after the commit is INERT — no listener, zero additional writes', () => {
        seedFocusPoints(5);
        const props = makeProps();
        render(<ElementalAttunementModal {...props} />);

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
        const writesAtCommit = runtime.setRuntimeValue.mock.calls.length;
        expect(props.onClose).toHaveBeenCalledTimes(1);

        // The fabrication's stranding family (orphaned prompts) has nothing to strand:
        // the lane produces no prompts, so a stray save-result echo changes nothing.
        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId: 'stray-1', success: true, roll: 15, total: 17, saveBonus: 2, rawDamage: 6 },
        }));

        expect(runtime.setRuntimeValue.mock.calls).toHaveLength(writesAtCommit);
        expect(sendSavePrompt).not.toHaveBeenCalled();
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });
});
