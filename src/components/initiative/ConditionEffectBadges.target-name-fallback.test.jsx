// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:42:27
// targetName-fallback + ghost-warn contract (backlog 2026-12-01 run H
// silent-badge-filter): a te row arriving with only `targetName` (wildcard
// change-data POST + SSE echo — the witnessed ghost face) must still render
// its badge on BOTH badge lanes — the dedicated spec lane (findDirect) and
// the generic registry lane (buildGenericBadges) — because both resolve the
// subject through the shared resolveTeTarget (conditions/targetEffectsBucket.js).
// Its ×-removal must match the SAME row: the partial-drain test below proves
// the fallback match end-to-end through the component, including the write-
// seam normalization of the survivor. The empty-vs-non-empty routing
// (drained ⇒ deleteRuntimeKey, never a [] POST; audit row) is owned by
// ConditionEffectBadges.drain-to-evict.test.jsx and targetEffectsBucket.test.js.
// A row missing BOTH target and targetName is disclosed with a console.warn
// naming the row — the board must not crash and valid siblings still render.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({})),
}));

vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

const CREATURE = 'Alice';
const CAMPAIGN = 'test-campaign';

function renderWithEffects(targetEffects) {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'targetEffects') return targetEffects;
        return null;
    });
    computeConditionEffects.mockReturnValue({});
    render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={targetEffects}
            creatureName={CREATURE}
            campaignName={CAMPAIGN}
            isLocalhost={true}
        />
    );
}

describe('ConditionEffectBadges - targetName-only rows + ghost warn', () => {
    let warnSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        warnSpy.mockRestore();
    });

    // Both badge lanes resolve the row's subject through the shared
    // resolveTeTarget: sanctuary rides a dedicated BADGE_SPEC (findDirect),
    // goad falls through to the generic registry pass (buildGenericBadges).
    // A resolvable targetName row is not a ghost — neither lane may warn.
    it.each([
        { lane: 'dedicated-spec', effect: 'sanctuary', label: 'Sanctuary', source: 'Cleric' },
        { lane: 'generic-registry', effect: 'goad', label: 'Goad', source: 'Guard' },
    ])('renders the $lane badge for a targetName-only row (no console noise)', ({ effect, label, source }) => {
        renderWithEffects([{ targetName: CREATURE, effect, source }]);

        expect(screen.getByText(label)).toBeTruthy();
        expect(warnSpy).not.toHaveBeenCalled();
    });

    it('a partial drain removes only the fallback-matched row and POSTs the survivor untouched', () => {
        const mine = { targetName: CREATURE, effect: 'sanctuary', source: 'Cleric' };
        const bob = { targetName: 'Bob', effect: 'sanctuary', source: 'Cleric' };
        renderWithEffects([mine, bob]);

        const removeBtns = screen.getAllByTitle('Remove effect');
        expect(removeBtns).toHaveLength(1);
        fireEvent.click(removeBtns[0]);

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            // Normalization fills Bob's target from targetName at the write
            // seam (shallow copy); the caller's row object stays untouched.
            [{ ...bob, target: 'Bob' }],
            CAMPAIGN
        );
        expect(bob.target).toBeUndefined();
        expect(runtimeState.deleteRuntimeKey).not.toHaveBeenCalled();
    });

    it('console.warns a row missing BOTH target and targetName; valid siblings still render', () => {
        const ghost = { effect: 'silenced', source: 'Wizard' };
        renderWithEffects([ghost, { target: CREATURE, effect: 'sanctuary', source: 'Cleric' }]);

        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith('targetEffects row missing target:', ghost);
        // No crash, the valid sibling badge renders and is removable.
        expect(screen.getByText('Sanctuary')).toBeTruthy();
        expect(screen.getAllByTitle('Remove effect')).toHaveLength(1);
    });
});
