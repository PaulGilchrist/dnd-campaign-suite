// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:21:10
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
//   2. mixed roster → ONLY the full rows are cued (chip + aria); the wounded row
//      keeps its cue-free face — the cue reflects the resolved HP pair PER ROW;
//   3. consumers that omit fullHpCue render the unchanged bare-name face
//      (opt-in per lane);
//   4. no resolvable HP pair → bare face, no fabricated cue (name-only roster);
//   5. mid-dwell bucket echo refills a liveHp candidate to full → cue appears
//      without a reopen (live board HP, not a static label), zero store writes.
// Coverage map (do NOT re-add duplicates here): the wounded-row negative and the
// liveHp pair-suppression controls are pinned in the siblings (inverted-hp /
// interleaved-hp-pair / dead-last-order); the host-arming decisions live in the
// consumer lanes (CharBonusActions.healingWordVacancyCue, MassCureWoundsModal,
// HealingPoolModal.full-hp-cue). This suite owns the chip/aria COMPOSITION on
// the cue-armed lane.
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
import { setRuntimeObject, clearRuntimeState } from '../../../../hooks/runtime/useRuntimeState.js';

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
        clearRuntimeState(CLESTIC); // live-echo lane seed — deterministic start per test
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

    // The wounded-row negative rides the mixed roster: a per-row discrimination
    // test bites BOTH directions (an always-cue mutant fails the Goblin leg, a
    // never-cue mutant fails the Wolf leg) — strictly stronger than a standalone
    // wounded-only render of the same code path.
    it('marks ONLY the full rows on a mixed roster — wounded rows keep their cue-free chip AND aria face', () => {
        renderPicker([
            { name: WOLF, type: 'creature', currentHp: 11, maxHp: 11 },
            { name: 'Goblin', type: 'creature', currentHp: 3, maxHp: 11 },
        ]);

        // One cue on the roster: the full-HP row only, chip and row-scoped.
        expect(screen.getAllByText('At full HP')).toHaveLength(1);
        const wolfRow = screen.getByText(WOLF).closest('.secondary-target-row');
        expect(wolfRow).toHaveTextContent('At full HP');
        const goblinRow = screen.getByText('Goblin').closest('.secondary-target-row');
        expect(goblinRow).not.toHaveTextContent('At full HP');
        // The wounded row's aria keeps its cue-free segment too — the cue is
        // per-row (the resolved HP pair), never a roster-wide flag.
        expect(screen.getByRole('radio', { name: `Select Goblin, 3 of 11 HP` })).toBeInTheDocument();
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
