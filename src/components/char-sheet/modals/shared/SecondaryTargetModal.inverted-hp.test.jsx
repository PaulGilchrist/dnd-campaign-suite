// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:41:49
//
// Never-render-current>max honesty guard (backlog 2026-11-14 MM HoH
// mount-snapshot improve). The chooser's row resolves `N` bucket-first
// (currentHitPoints) while `M` may still fall back to a stale combatSummary
// max: the campaign-select re-seed (App.jsx) bakes 1/1 player placeholder
// rows, and a third-party currentHitPoints write from a tab whose mirror
// hydrated before party stats settle creates a thin bucket {currentHitPoints}
// with no hitPoints — live-pinned first paint read
// `Select EvasiveFighter, 60 of 1 HP (6000%)`. Such a pair means the two
// halves came from different truths, so hasHpValues treats it as NO HP DATA:
// no chip, no percent lane, no aria HP segment. This file pins the two
// suppression faces plus the honest-pair control:
//   1. fraction lane (showHp): inverted pair → bare `Select <Name>`, row
//      still rendered, zero `.secondary-target-hp` (the percent text only
//      ever rides that chip, so chip-null subsumes the 6000% face);
//   2. percent lane (showHp={false} — the real Trickster's Blessing /
//      Bardic Inspiration consumer face, SecondaryTargetModals.jsx):
//      inverted pair → same bare face (the `!shouldShowHp && hasHpValues`
//      branch's null guard);
//   3. control — the shipped bucket-first 60-of-112 honest face (7dca2c6d3)
//      renders unchanged: an always-suppress mutant reddens this leg.
// Coverage map (do NOT re-add duplicates here): the current===max full-HP
// boundary and the honest FULL pair live in SecondaryTargetModal.full-hp-cue
// .test.jsx (the `11 of 11 HP` aria is pinned twice there); the missing-HP-keys
// bare face lives there too (name-only roster) and in SecondaryTargetModal
// .test.jsx ('No Hp' row); the monster-type percent face's honest variant is
// pinned in SecondaryTargetModal.test.jsx (Goblin '20%') and the inverted
// variant rides the identical branch pinned by leg 2 here; the max-only
// bucket interleave lives in SecondaryTargetModal.interleaved-hp-pair.test
// .jsx.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetTargetMapStatuses = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
    };
});

import SecondaryTargetModal from './SecondaryTargetModal.jsx';

const baseProps = {
    title: 'Choose target for Hand of Healing',
    onTargetSelected: vi.fn(),
    onSkip: vi.fn(),
};

describe('SecondaryTargetModal — inverted HP pair renders no HP data', () => {
    beforeEach(() => {
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
    });

    it('bucket-current over placeholder-row-max (60 of 1): fraction lane goes bare — no chip, no aria HP segment, row still rendered', () => {
        render(<SecondaryTargetModal
            {...baseProps}
            showHp={true}
            targets={[{ name: 'EvasiveFighter', type: 'player', currentHp: 60, maxHp: 1 }]}
        />);
        // Exact accessible-name lookup: a leaked `, 60 of 1 HP` segment fails it.
        expect(screen.getByRole('radio', { name: 'Select EvasiveFighter' })).toBeInTheDocument();
        expect(document.querySelector('.secondary-target-hp')).toBeNull();
        expect(screen.getByText('EvasiveFighter')).toBeInTheDocument();
    });

    it('percent lane (showHp=false, the support-buff consumer face) also skips an inverted pair', () => {
        render(<SecondaryTargetModal
            {...baseProps}
            showHp={false}
            targets={[{ name: 'WoundedAlly', type: 'player', currentHp: 60, maxHp: 1 }]}
        />);
        expect(screen.getByRole('radio', { name: 'Select WoundedAlly' })).toBeInTheDocument();
        expect(document.querySelector('.secondary-target-hp')).toBeNull();
    });

    it('control — the honest bucket-first pair renders the shipped face (60 of 112), never over-suppressed', () => {
        render(<SecondaryTargetModal
            {...baseProps}
            showHp={true}
            targets={[{ name: 'EvasiveFighter', type: 'player', currentHp: 60, maxHp: 112 }]}
        />);
        expect(screen.getByRole('radio', { name: 'Select EvasiveFighter, 60 of 112 HP' })).toBeInTheDocument();
        expect(document.querySelector('.secondary-target-hp').textContent).toContain('60/112 HP');
    });
});
