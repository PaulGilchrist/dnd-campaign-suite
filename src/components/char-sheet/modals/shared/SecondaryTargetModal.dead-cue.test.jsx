// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
//
// ── SecondaryTargetModal — dead-target row gate (bug-heal-lanes-revive-dead-creatures) ──
// Healing lanes used to list defeated board creatures as fully selectable
// targets and the commit resurrected them (AoV healed a 0/7 Goblin to 7/7,
// Healing Word a 0/68 Ogre to 8/68 — live-proved 2026-12-06). Heal producers
// now stamp dead candidates via markDeadHealTargets / reanchorTargetsToLive-
// Board (canonical healTargetIsDead verdict — monster row at 0 HP, PC with the
// terminal isDead latch); the modal renders those rows GATED: `Dead` cue +
// aria segment, disabled radio (shared .secondary-target-disabled row chrome),
// and clicks never select. Faces locked here:
//   1. dead candidate → cue + aria + disabled radio; row click and radio
//      change both leave the confirm disabled (zero onTargetSelected);
//   2. living candidates on the same roster keep byte-identical faces and
//      still select/confirm normally;
//   3. consumers that never stamp dead (no `dead` key) render the unchanged
//      face — the gate is data-driven per lane, so the Revivify/Spare-the-
//      Dying corpse choosers are untouched;
//   4. option targets ({value,label}) are never dead-flagged.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockGetTargetMapStatuses = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
    };
});

import SecondaryTargetModal from './SecondaryTargetModal.jsx';

const WOLF = 'Wolf';
const GOBLIN = 'Goblin';

const fetchMock = vi.fn(() => Promise.reject(new Error('no network in test')));

function renderPicker(targets) {
    const onTargetSelected = vi.fn();
    const onSkip = vi.fn();
    render(
        <SecondaryTargetModal
            title="Aura of Vitality"
            targets={targets}
            onTargetSelected={onTargetSelected}
            onSkip={onSkip}
            campaignName="test-campaign"
            liveHp={true}
            fullHpCue={true}
            confirmLabel="Cast Aura of Vitality"
        />
    );
    return { onTargetSelected };
}

describe('SecondaryTargetModal - dead-target row gate', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockClear();
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('renders a dead candidate with the Dead cue, aria segment, and a disabled radio that never selects', () => {
        const { onTargetSelected } = renderPicker([
            { name: GOBLIN, type: 'creature', currentHp: 0, maxHp: 7, dead: true },
        ]);

        const cue = screen.getByText('Dead');
        expect(cue).toHaveClass('secondary-target-dead');
        expect(cue.getAttribute('title')).toContain('healing does not revive the dead');

        const radio = screen.getByRole('radio', { name: `Select ${GOBLIN}, 0 of 7 HP, Dead` });
        expect(radio).toBeDisabled();
        const row = screen.getByText(GOBLIN).closest('.secondary-target-row');
        expect(row).toHaveClass('secondary-target-disabled');

        // Gate, not cue: the row click and the radio both refuse to select, so
        // the confirm CTA stays disabled — a dead target can never be committed.
        fireEvent.click(row);
        fireEvent.click(radio);
        expect(screen.getByRole('button', { name: /Cast Aura of Vitality/ })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: /Cast Aura of Vitality/ }));
        expect(onTargetSelected).not.toHaveBeenCalled();
    });

    it('keeps living rows fully selectable beside a dead one (mark ONLY dead rows)', () => {
        const { onTargetSelected } = renderPicker([
            { name: GOBLIN, type: 'creature', currentHp: 0, maxHp: 7, dead: true },
            { name: WOLF, type: 'creature', currentHp: 3, maxHp: 11 },
        ]);

        expect(screen.getAllByText('Dead')).toHaveLength(1);
        const living = screen.getByRole('radio', { name: `Select ${WOLF}, 3 of 11 HP` });
        expect(living).toBeEnabled();

        fireEvent.click(living);
        fireEvent.click(screen.getByRole('button', { name: /Cast Aura of Vitality/ }));
        expect(onTargetSelected).toHaveBeenCalledWith(WOLF);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('renders the unchanged face for consumers that never stamp dead (opt-in per lane)', () => {
        renderPicker([
            { name: GOBLIN, type: 'creature', currentHp: 0, maxHp: 7 },
        ]);

        expect(screen.queryByText('Dead')).not.toBeInTheDocument();
        expect(document.querySelectorAll('.secondary-target-dead')).toHaveLength(0);
        expect(document.querySelectorAll('.secondary-target-disabled')).toHaveLength(0);
        const radio = screen.getByRole('radio', { name: `Select ${GOBLIN}, 0 of 7 HP` });
        expect(radio).toBeEnabled();
        fireEvent.click(radio);
        expect(screen.getByRole('button', { name: /Cast Aura of Vitality/ })).toBeEnabled();
    });

    it('never dead-gates option targets ({value,label} rows)', () => {
        renderPicker([{ value: 'condition:charmed', label: 'Charmed condition', dead: true }]);

        expect(screen.queryByText('Dead')).not.toBeInTheDocument();
        const radio = screen.getByRole('radio', { name: 'Select Charmed condition' });
        expect(radio).toBeEnabled();
    });
});
