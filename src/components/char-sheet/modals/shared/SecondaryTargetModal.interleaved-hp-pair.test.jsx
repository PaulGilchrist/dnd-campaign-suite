// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
//
// MAX-ONLY INTERLEAVE regression (bug-heal-picker-interleaved-hp-pair-fakes-
// wound-row). On the liveHp + fullHpCue heal-picker lane (Cure Wounds et al.)
// a candidate whose runtime bucket holds `hitPoints` (max) but NOT
// `currentHitPoints` — the CharSheet mount-seed face, GET-proved live
// 2026-12-04 as `{ "AasimarTest": { "hitPoints": 143 } }` — used to resolve
// per-half: `current` fell back to the campaign-select-baked 1/1 skeleton
// combatSummary row while `max` resolved bucket-first to 143, painting
// `Select AasimarTest, 1 of 143 HP (1%)` on a full-HP character with the
// `At full HP` vacancy cue suppressed. resolveLiveTargetHp now suppresses the
// WHOLE pair (both halves null) when the bucket carries max without current:
// the row renders the bare `Select <Name>` aria, no chip, no percent lane,
// no fabricated cue — the same no-facts face the inverted-hp law ships.
// Honest bucket pairs (both keys) render byte-identically, cue included.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetTargetMapStatuses = vi.fn();
const mockGetRuntimeValue = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
    };
});

// Backs both LiveHpTargetRow's useRuntimeValue subscriptions and the real
// resolveLiveTargetHp leaf (liveTargetHp.js imports getRuntimeValue from this
// exact module id).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getRuntimeValue: (...args) => mockGetRuntimeValue(...args),
        useRuntimeValue: () => undefined,
    };
});

import SecondaryTargetModal from './SecondaryTargetModal.jsx';

const baseProps = {
    title: 'Choose target for Cure Wounds',
    onTargetSelected: vi.fn(),
    onSkip: vi.fn(),
    campaignName: 'test-campaign',
    liveHp: true,
    fullHpCue: true,
};

// The mount-baked skeleton row the picker re-anchored the candidate onto.
const skeletonCandidate = { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 };

describe('SecondaryTargetModal — max-only bucket interleave renders no HP fact', () => {
    beforeEach(() => {
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
        mockGetRuntimeValue.mockReset();
    });

    it('bucket {hitPoints} without currentHitPoints over a 1/1 skeleton row: no chip, no aria HP segment, no cue', () => {
        mockGetRuntimeValue.mockImplementation((name, key) => {
            if (name === 'AasimarTest' && key === 'hitPoints') return 143;
            return null;
        });
        render(<SecondaryTargetModal {...baseProps} showHp={true} targets={[skeletonCandidate]} />);
        const radio = screen.getByRole('radio', { name: 'Select AasimarTest' });
        expect(radio.getAttribute('aria-label')).toBe('Select AasimarTest');
        expect(radio.getAttribute('aria-label')).not.toMatch(/HP/);
        expect(document.querySelector('.secondary-target-hp')).toBeNull();
        expect(document.querySelector('.secondary-target-full-hp')).toBeNull();
        expect(screen.queryByText(/1\/143/)).not.toBeInTheDocument();
        expect(screen.getByText('AasimarTest')).toBeInTheDocument();
    });

    it('percent lane (showHp=false) also skips the interleaved pair', () => {
        mockGetRuntimeValue.mockImplementation((name, key) => {
            if (name === 'AasimarTest' && key === 'hitPoints') return 143;
            return null;
        });
        render(<SecondaryTargetModal {...baseProps} showHp={false} targets={[skeletonCandidate]} />);
        expect(screen.getByRole('radio', { name: 'Select AasimarTest' })
            .getAttribute('aria-label')).toBe('Select AasimarTest');
        expect(document.querySelector('.secondary-target-hp')).toBeNull();
    });

    it('control — full honest bucket pair keeps the shipped fraction + At full HP cue byte-identical', () => {
        mockGetRuntimeValue.mockImplementation((name, key) => {
            if (name !== 'AasimarTest') return null;
            if (key === 'hitPoints') return 143;
            if (key === 'currentHitPoints') return 143;
            return null;
        });
        render(<SecondaryTargetModal {...baseProps} showHp={true} targets={[skeletonCandidate]} />);
        expect(screen.getByRole('radio', { name: 'Select AasimarTest, 143 of 143 HP, At full HP' })
            .getAttribute('aria-label')).toBe('Select AasimarTest, 143 of 143 HP, At full HP');
        expect(document.querySelector('.secondary-target-hp').textContent).toContain('143/143 HP');
        expect(document.querySelector('.secondary-target-full-hp')).not.toBeNull();
    });

    it('control — wounded honest bucket pair renders the fraction and stays cue-free', () => {
        mockGetRuntimeValue.mockImplementation((name, key) => {
            if (name !== 'AasimarTest') return null;
            if (key === 'hitPoints') return 143;
            if (key === 'currentHitPoints') return 60;
            return null;
        });
        render(<SecondaryTargetModal {...baseProps} showHp={true} targets={[skeletonCandidate]} />);
        expect(screen.getByRole('radio', { name: 'Select AasimarTest, 60 of 143 HP' })
            .getAttribute('aria-label')).toBe('Select AasimarTest, 60 of 143 HP');
        expect(document.querySelector('.secondary-target-full-hp')).toBeNull();
    });

    it('control — bucket-less row keeps its combatSummary truth (never suppressed)', () => {
        mockGetRuntimeValue.mockReturnValue(null);
        render(<SecondaryTargetModal
            {...baseProps}
            showHp={true}
            targets={[{ name: 'FreshAlly', type: 'creature', currentHp: 7, maxHp: 7 }]}
        />);
        expect(screen.getByRole('radio', { name: 'Select FreshAlly, 7 of 7 HP, At full HP' })
            .getAttribute('aria-label')).toBe('Select FreshAlly, 7 of 7 HP, At full HP');
    });
});
