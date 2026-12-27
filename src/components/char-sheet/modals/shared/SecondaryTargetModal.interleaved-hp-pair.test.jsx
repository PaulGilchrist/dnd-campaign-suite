// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:16:34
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
// the row renders the bare `Select <Name>` face — no chip, no percent lane,
// no fabricated cue, never gating the pick.
//
// Coverage map (do NOT re-add duplicates here): the suppression PREDICATE is
// pinned at the leaf (services/automation/handlers/healing/liveTargetHp.test.js
// "max-only interleave suppresses the whole pair" + the bucket-less row
// fallback); the inverted-pair no-facts face and the percent-branch null guard
// live in SecondaryTargetModal.inverted-hp.test.jsx; the honest FULL pair +
// cue on this same liveHp lane lives in SecondaryTargetModal.full-hp-cue.test
// .jsx. This file pins ONLY the two modal-level facts covered nowhere else:
// (1) the max-only interleave degrades to the bare-name face over a divergent
// skeleton row, display-only; (2) an honest bucket pair still wins
// bucket-first over that divergent row (the over-suppression control).
// Seeds ride the REAL runtime store (skipSync echo path, zero fetch) with
// per-test clearRuntimeState teardown — no getRuntimeValue mocking.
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
import { setRuntimeObject, clearRuntimeState } from '../../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';

const baseProps = {
    title: 'Choose target for Cure Wounds',
    onTargetSelected: vi.fn(),
    onSkip: vi.fn(),
    campaignName: CAMPAIGN,
    liveHp: true,
    fullHpCue: true,
};

// The mount-baked skeleton row the picker re-anchored the candidate onto.
const skeletonCandidate = { name: 'AasimarTest', type: 'player', currentHp: 1, maxHp: 1 };

describe('SecondaryTargetModal — max-only bucket interleave renders no HP fact', () => {
    beforeEach(() => {
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
        clearRuntimeState('AasimarTest');
    });

    it('bucket {hitPoints} without currentHitPoints over a 1/1 skeleton row: bare name face — no chip, no cue, row stays selectable', () => {
        setRuntimeObject('AasimarTest', { hitPoints: 143 }, CAMPAIGN, true); // skipSync — display lane only
        render(<SecondaryTargetModal {...baseProps} showHp={true} targets={[skeletonCandidate]} />);
        const radio = screen.getByRole('radio', { name: 'Select AasimarTest' });
        expect(radio).not.toBeDisabled();
        expect(document.querySelector('.secondary-target-hp')).toBeNull();
        expect(document.querySelector('.secondary-target-full-hp')).toBeNull();
        expect(screen.getByText('AasimarTest')).toBeInTheDocument();
    });

    it('control — honest bucket pair beats the SAME divergent skeleton row bucket-first (60 of 143 HP), wounded stays cue-free', () => {
        setRuntimeObject('AasimarTest', { currentHitPoints: 60, hitPoints: 143 }, CAMPAIGN, true);
        render(<SecondaryTargetModal {...baseProps} showHp={true} targets={[skeletonCandidate]} />);
        expect(screen.getByRole('radio', { name: 'Select AasimarTest, 60 of 143 HP' })).toBeInTheDocument();
        expect(document.querySelector('.secondary-target-hp').textContent).toContain('60/143 HP');
        expect(document.querySelector('.secondary-target-full-hp')).toBeNull();
    });
});