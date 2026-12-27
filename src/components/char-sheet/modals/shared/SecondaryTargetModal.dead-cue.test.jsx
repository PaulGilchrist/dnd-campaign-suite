// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:04:30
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
//   1. mixed roster → per-row discrimination bites BOTH directions: the dead
//      row carries the full gated face (cue + aria + disabled chrome; row and
//      radio clicks refuse to select, confirm stays disabled, zero
//      onTargetSelected) while the living row beside it keeps its unchanged
//      face and still selects/commits (an always-gate mutant fails the Wolf
//      leg, a never-gate mutant fails the Goblin leg);
//   2. consumers that never stamp dead (no `dead` key) render the unchanged
//      face — the gate is data-driven per lane, so the Revivify/Spare-the-
//      Dying corpse choosers are untouched;
//   3. option targets ({value,label}) are never dead-flagged, even when a
//      producer stamps them dead.
// Face ownership: the dead-row chrome (span.secondary-target-dead /
// .secondary-target-disabled classes + the querySelectorAll census) lives HERE
// and in dead-last-order.test.jsx — the CharBonusActions host lane
// (healingWordVacancyCue) deliberately defers its modal-internal chrome
// assertions to this family; do not trim without relocating the owner.
// Placement (dead rows sink below the living) is owned by dead-last-order;
// full-HP cue composition by full-hp-cue.test.jsx.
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

    it('gates the dead row while the living row beside it stays selectable — mark ONLY dead rows', () => {
        const { onTargetSelected } = renderPicker([
            { name: GOBLIN, type: 'creature', currentHp: 0, maxHp: 7, dead: true },
            { name: WOLF, type: 'creature', currentHp: 3, maxHp: 11 },
        ]);

        // Dead face: cue + chrome + aria (the host lanes defer these here).
        const cue = screen.getByText('Dead');
        expect(cue).toHaveClass('secondary-target-dead');
        expect(cue.getAttribute('title')).toContain('healing does not revive the dead');
        const deadRadio = screen.getByRole('radio', { name: `Select ${GOBLIN}, 0 of 7 HP, Dead` });
        expect(deadRadio).toBeDisabled();
        const deadRow = screen.getByText(GOBLIN).closest('.secondary-target-row');
        expect(deadRow).toHaveClass('secondary-target-disabled');

        // Gate, not cue: the row click and the radio both refuse to select, so
        // the confirm CTA stays disabled — a dead target can never be committed
        // (jsdom fires onClick on disabled buttons, so the press leg bites the
        // component's own !selected guard).
        fireEvent.click(deadRow);
        fireEvent.click(deadRadio);
        expect(screen.getByRole('button', { name: /Cast Aura of Vitality/ })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: /Cast Aura of Vitality/ }));
        expect(onTargetSelected).not.toHaveBeenCalled();

        // Per-row discrimination: exactly ONE cue on the roster (the dead row
        // only), and the living row keeps its face — it selects and commits.
        expect(screen.getAllByText('Dead')).toHaveLength(1);
        const living = screen.getByRole('radio', { name: `Select ${WOLF}, 3 of 11 HP` });
        expect(living).toBeEnabled();
        fireEvent.click(living);
        expect(screen.getByRole('button', { name: /Cast Aura of Vitality/ })).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: /Cast Aura of Vitality/ }));
        expect(onTargetSelected).toHaveBeenCalledWith(WOLF);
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
        // Behavioral, not just visual: the option row still selects even when a
        // producer stamps it dead — isDeadTarget refuses the option shape.
        fireEvent.click(radio);
        expect(screen.getByRole('button', { name: /Cast Aura of Vitality/ })).toBeEnabled();
    });
});
