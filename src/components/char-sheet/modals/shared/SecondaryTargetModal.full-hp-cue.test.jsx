// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
//
// ── SecondaryTargetModal — heal-lane full-HP vacancy cue (run AO improve) ──
// The Cure Wounds/Heal/Healing Word/AoV pickers used to list full-HP candidates
// ENABLED with zero vacancy cue: the commit paid the slot and only THEN disclosed
// `X is already at full HP`. Consumers that pass `fullHpCue` now get a per-row
// `At full HP` chip + radio aria segment BEFORE the commit CTA (the shipped
// MagicMissileArmedTargetWarning disclosure idiom — INFORMS ONLY, never gates).
// Faces locked here:
//   1. full-HP candidate + fullHpCue → cue renders, row still selectable, commit
//      forwards unchanged (cue, not gate);
//   2. wounded candidate → NO cue (the cue reflects the resolved HP pair);
//   3. mid-dwell bucket echo refills a liveHp candidate to full → cue appears
//      without a reopen (live board HP, not a static label);
//   4. consumers that omit fullHpCue, or carry no resolvable HP pair, render the
//      unchanged bare-name face (opt-in per lane, criterion 4).
import { render, screen, fireEvent, act } from '@testing-library/react';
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
import { setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const WOLF = 'Wolf';
const CLESTIC = 'CelestialWarlock';

const fetchMock = vi.fn(() => Promise.reject(new Error('no network in test')));

function seedBucket(name, values) {
    act(() => {
        setRuntimeObject(name, values, CAMPAIGN, true); // skipSync — echo path, never POSTs
    });
}

function renderPicker(targets, { fullHpCue = true, liveHp = false } = {}) {
    const onTargetSelected = vi.fn();
    render(
        <SecondaryTargetModal
            title="Cure Wounds"
            targets={targets}
            onTargetSelected={onTargetSelected}
            onSkip={vi.fn()}
            confirmLabel="Cast Cure Wounds"
            fullHpCue={fullHpCue}
            liveHp={liveHp}
            campaignName={liveHp ? CAMPAIGN : undefined}
        />
    );
    return { onTargetSelected };
}

describe('SecondaryTargetModal - fullHpCue vacancy disclosure', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockClear();
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('discloses a full-HP candidate BEFORE the commit and still lets it commit unchanged (cue, not gate)', () => {
        const { onTargetSelected } = renderPicker([
            { name: WOLF, type: 'creature', currentHp: 11, maxHp: 11 },
        ]);

        // Pre-commit disclosure: visible chip + aria segment ride the same row.
        const cue = screen.getByText('At full HP');
        expect(cue).toHaveClass('secondary-target-full-hp');
        expect(cue.getAttribute('title')).toContain('already at full HP');
        const radio = screen.getByRole('radio', { name: `Select ${WOLF}, 11 of 11 HP, At full HP` });

        // Criterion 3: the cue never gates — the row selects and confirms exactly
        // as before (slot-payment logic lives in the commit lane, untouched).
        fireEvent.click(radio);
        fireEvent.click(screen.getByRole('button', { name: /Cast Cure Wounds/ }));
        expect(onTargetSelected).toHaveBeenCalledWith(WOLF);
    });

    it('shows NO cue for a wounded candidate (3/11 board wolf)', () => {
        renderPicker([
            { name: WOLF, type: 'creature', currentHp: 3, maxHp: 11 },
        ]);

        expect(screen.queryByText('At full HP')).not.toBeInTheDocument();
        expect(screen.getByRole('radio', { name: `Select ${WOLF}, 3 of 11 HP` })).toBeInTheDocument();
    });

    it('marks ONLY the full rows on a mixed roster', () => {
        renderPicker([
            { name: WOLF, type: 'creature', currentHp: 11, maxHp: 11 },
            { name: 'Goblin', type: 'creature', currentHp: 3, maxHp: 11 },
        ]);

        expect(screen.getAllByText('At full HP')).toHaveLength(1);
        const wolfRow = screen.getByText(WOLF).closest('.secondary-target-row');
        expect(wolfRow).toHaveTextContent('At full HP');
        expect(screen.getByText('Goblin').closest('.secondary-target-row')).not.toHaveTextContent('At full HP');
    });

    it('renders byte-identical faces for consumers that omit fullHpCue (opt-in per lane)', () => {
        renderPicker(
            [{ name: WOLF, type: 'creature', currentHp: 11, maxHp: 11 }],
            { fullHpCue: false },
        );

        expect(screen.queryByText('At full HP')).not.toBeInTheDocument();
        expect(document.querySelectorAll('.secondary-target-full-hp')).toHaveLength(0);
        expect(screen.getByRole('radio', { name: `Select ${WOLF}, 11 of 11 HP` })).toBeInTheDocument();
    });

    it('degrades honestly with no HP data: no cue, no HP chip (name-only roster)', () => {
        renderPicker([{ name: WOLF, type: 'creature' }]);

        expect(screen.queryByText('At full HP')).not.toBeInTheDocument();
        expect(document.querySelectorAll('.secondary-target-hp')).toHaveLength(0);
        expect(screen.getByRole('radio', { name: `Select ${WOLF}` })).toBeInTheDocument();
    });

    it('adopts a mid-dwell bucket echo that refills a liveHp candidate to full — cue appears without a reopen', () => {
        seedBucket(CLESTIC, { currentHitPoints: 30, hitPoints: 143 });
        renderPicker(
            [{ name: CLESTIC, type: 'player', currentHp: 30, maxHp: 143 }],
            { liveHp: true },
        );
        expect(screen.queryByText('At full HP')).not.toBeInTheDocument();

        // External tab heals the candidate to full while the picker dwells open.
        seedBucket(CLESTIC, { currentHitPoints: 143, hitPoints: 143 });

        expect(screen.getByText('At full HP')).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: `Select ${CLESTIC}, 143 of 143 HP, At full HP` })).toBeInTheDocument();
        // Display-only subscription: the echo wake introduced ZERO store writes.
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
