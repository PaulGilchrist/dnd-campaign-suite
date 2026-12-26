// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-07
//
// ── SecondaryTargetModal — dead rows sort below the living (run BL heal-picker improve) ──
// Candidates arrive in board order, so a dead creature rolled first parked a
// disabled `0 of N HP, Dead` row in the top slots the GM must scan past on
// every heal pick. The shared candidate-list source now applies a STABLE
// partition — all living rows first (board order preserved), all dead rows
// last (board order preserved); no wounded-vs-full tiering, no other
// reordering. Faces are placement-locked elsewhere (dead-cue.test.jsx): the
// gate here is ORDER only — the dead row keeps its exact shipped face
// (disabled radio, `Select <Name>, 0 of N HP, Dead` aria,
// span.secondary-target-dead) wherever it lands.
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

// Rendered candidate names, top-to-bottom, straight off the row list.
function rowNames() {
    return [...document.querySelectorAll('.secondary-target-row .secondary-target-name strong')]
        .map(el => el.textContent);
}

// Radio accessible names, top-to-bottom — the AT row-nav order the GM scans.
function ariaOrder() {
    return [...document.querySelectorAll('input[name="secondaryTarget"]')].map(r => r.getAttribute('aria-label'));
}

const DEAD_GOBBLIN = { name: 'Goblin', type: 'creature', currentHp: 0, maxHp: 7, dead: true };
const DEAD_ZOMBIE = { name: 'Zombie', type: 'creature', currentHp: 0, maxHp: 22, dead: true };
const WOUNDED_WOLF = { name: 'Wolf', type: 'creature', currentHp: 3, maxHp: 11 };
const WOUNDED_OGRE = { name: 'Ogre', type: 'creature', currentHp: 47, maxHp: 68 };
const FULL_CLERIC = { name: 'Cleric', type: 'creature', currentHp: 30, maxHp: 30 };

describe('SecondaryTargetModal - dead rows sort below the living', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockClear();
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('renders living rows before dead rows regardless of board order, stable within each group', () => {
        // Board order leads with BOTH dead rows interleaved with the living.
        renderPicker([DEAD_GOBBLIN, WOUNDED_WOLF, DEAD_ZOMBIE, WOUNDED_OGRE, FULL_CLERIC]);

        // Living first in board order (Wolf, Ogre, Cleric — no wounded-vs-full
        // tiering), then dead in board order (Goblin, Zombie).
        expect(rowNames()).toEqual(['Wolf', 'Ogre', 'Cleric', 'Goblin', 'Zombie']);
        expect(ariaOrder()).toEqual([
            'Select Wolf, 3 of 11 HP',
            'Select Ogre, 47 of 68 HP',
            'Select Cleric, 30 of 30 HP, At full HP',
            'Select Goblin, 0 of 7 HP, Dead',
            'Select Zombie, 0 of 22 HP, Dead',
        ]);
    });

    it('keeps the shipped dead-row gate face on the relocated row (placement only)', () => {
        renderPicker([DEAD_GOBBLIN, WOUNDED_WOLF]);

        const radio = screen.getByRole('radio', { name: 'Select Goblin, 0 of 7 HP, Dead' });
        expect(radio).toBeDisabled();
        const cue = screen.getByText('Dead');
        expect(cue).toHaveClass('secondary-target-dead');
        const goblinRow = screen.getByText('Goblin').closest('.secondary-target-row');
        expect(goblinRow).toHaveClass('secondary-target-disabled');
        // …and it now sits AFTER the living row.
        expect(rowNames()).toEqual(['Wolf', 'Goblin']);
    });

    it('a dead row first in board order never occupies radio index 0', () => {
        renderPicker([DEAD_GOBBLIN, WOUNDED_WOLF]);
        expect(document.querySelector('input[name="secondaryTarget"]').getAttribute('aria-label'))
            .toBe('Select Wolf, 3 of 11 HP');
    });

    it('all-dead and all-living lists render unchanged (identity partition)', () => {
        const { rerender } = render(<div />);
        rerender(
            <SecondaryTargetModal
                title="Aura of Vitality"
                targets={[DEAD_ZOMBIE, DEAD_GOBBLIN]}
                onTargetSelected={vi.fn()}
                onSkip={vi.fn()}
                campaignName="test-campaign"
                liveHp={true}
                fullHpCue={true}
            />
        );
        expect(rowNames()).toEqual(['Zombie', 'Goblin']);

        rerender(
            <SecondaryTargetModal
                title="Aura of Vitality"
                targets={[FULL_CLERIC, DEAD_GOBBLIN, WOUNDED_WOLF]}
                onTargetSelected={vi.fn()}
                onSkip={vi.fn()}
                campaignName="test-campaign"
                liveHp={true}
                fullHpCue={true}
            />
        );
        expect(rowNames()).toEqual(['Cleric', 'Wolf', 'Goblin']);
    });

    it('selection + confirm still commit the relocated living rows correctly', () => {
        const { onTargetSelected } = renderPicker([DEAD_GOBBLIN, WOUNDED_WOLF]);

        const living = screen.getByRole('radio', { name: 'Select Wolf, 3 of 11 HP' });
        fireEvent.click(living);
        fireEvent.click(screen.getByRole('button', { name: /Cast Aura of Vitality/ }));
        expect(onTargetSelected).toHaveBeenCalledWith('Wolf');
    });
});
