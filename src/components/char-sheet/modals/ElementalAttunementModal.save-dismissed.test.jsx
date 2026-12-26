// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
/**
 * ElementalAttunementModal — DISMISSED-LANE DEADNESS (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * fabricated save-dismissed drain — the save-dismissed event listener that drained an
 * un-rolled Dismiss with a neutral "Save dismissed — unaffected" result row + a
 * save_dismissed log row so the "Waiting for save roll..." view could never strand.
 * The book-true Elemental Attunement (PHB 2024, Warrior of the Elements, pp. 106-107)
 * sends NO save prompts — there is nothing to dismiss and nothing to drain.
 *
 * The book-true inverse, pinned here:
 *   1. no save-dismissed listener arms (on mount and across the commit);
 *   2. a save-dismissed event is inert — zero writes, zero log rows (the drain family
 *      has no prompts to drain).
 *
 * Ownership map (siblings, do not duplicate):
 * - .npc-save.test.jsx / .player-save.test.jsx — the write + prompt censuses.
 * - .phase-flow.test.jsx — the commit lane.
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

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';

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
});

describe('ElementalAttunementModal — the dismissed lane is dead', () => {

    it('no save-dismissed listener arms on mount or across the commit', () => {
        const addSpy = vi.spyOn(window, 'addEventListener');
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : null));
        render(<ElementalAttunementModal {...makeProps()} />);

        expect(addSpy).not.toHaveBeenCalledWith('save-dismissed', expect.any(Function));
        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));

        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        expect(addSpy).not.toHaveBeenCalledWith('save-dismissed', expect.any(Function));
        expect(addSpy).not.toHaveBeenCalledWith('save-result', expect.any(Function));
    });

    it('a save-dismissed event is INERT — zero writes, zero log rows (there are no prompts to drain)', () => {
        runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? 5 : null));
        render(<ElementalAttunementModal {...makeProps()} />);

        // Pre-commit: a stray dismissal changes nothing.
        window.dispatchEvent(new CustomEvent('save-dismissed', {
            detail: { promptId: 'stray-1', targetName: 'Paladin1' },
        }));
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();

        // Post-commit: the commit's writes stand; the stray dismissal adds nothing.
        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
        const writesAtCommit = runtime.setRuntimeValue.mock.calls.length;
        const logsAtCommit = logService.addEntry.mock.calls.length;

        window.dispatchEvent(new CustomEvent('save-dismissed', {
            detail: { promptId: 'stray-2', targetName: 'Paladin1' },
        }));

        expect(runtime.setRuntimeValue.mock.calls).toHaveLength(writesAtCommit);
        expect(logService.addEntry.mock.calls).toHaveLength(logsAtCommit);
    });
});
