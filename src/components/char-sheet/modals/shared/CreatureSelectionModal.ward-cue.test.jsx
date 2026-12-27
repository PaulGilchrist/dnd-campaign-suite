// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:47:01
// Ward cue on picker candidate rows (protection-blind pickers, backlog
// 2026-12-03 run AI): with wardCue armed (the Globe/AMF/Forcecage renderers
// only), a creature already carrying a ward te gains a CreatureBadge cue read
// from the campaign targetEffects bucket — the same runtime-store lane the
// casting gates read (blockChecks.getWardEffectKeys; the gate mirror copy is
// owned by blockChecks.protection-cues.test.js). Which renderers arm wardCue
// is owned by CreatureTargetPopups.ward-cue.test.jsx; the other row aria
// segments by CreatureSelectionModal.row-a11y.test.jsx. Pinned here: the
// three-ward cue matrix in ONE mixed render (own labels, registry
// colors/icon/tooltip, stacked wards on one row, per-row attribution,
// unwarded rows plain, the cue never gating a checkbox), the cue's
// comma-separated aria-label segment, and the two byte-identity controls —
// an empty store and a wardCue-falsy consumer both render badge-free, the
// latter never touching the store at all.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetRuntimeValue = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getCurrentOverlayTarget: vi.fn(async () => null),
        getCreaturesInsideOverlay: vi.fn(async () => []),
        getTargetMapStatuses: vi.fn(async () => null),
    };
});

// Runtime store seam: getWardEffectKeys reads ('campaign','targetEffects')
// through it; everything else (HP buckets) degrades to absent.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getRuntimeValue: (...args) => mockGetRuntimeValue(...args),
    };
});

import CreatureSelectionModal from './CreatureSelectionModal.jsx';

const TARGETS = ['ElderPaladin', 'HexWarlock'];

function makeProps(overrides) {
    return {
        title: 'Globe of Invulnerability',
        icon: 'fa-shield-halved',
        targets: TARGETS,
        onConfirm: vi.fn(),
        onSkip: vi.fn(),
        ...overrides,
    };
}

function badges() {
    return [...document.querySelectorAll('.secondary-target-list .creature-badge')];
}

beforeEach(() => {
    mockGetRuntimeValue.mockReset().mockImplementation((name, key) =>
        (name === 'campaign' && key === 'targetEffects'
            ? [{ effect: 'globe_barrier', target: 'ElderPaladin', source: 'ElderPaladin' }]
            : null));
});

describe('CreatureSelectionModal ward cue (wardCue consumers)', () => {
    it('every ward family earns its registry cue on the carrying rows; unwarded rows stay plain and no checkbox is ever gated', () => {
        // ElderPaladin stacks two wards, HexWarlock carries one, PlainFolk
        // carries none — one mixed render proves the whole cue matrix.
        mockGetRuntimeValue.mockImplementation((name, key) =>
            (name === 'campaign' && key === 'targetEffects'
                ? [
                    { effect: 'globe_barrier', target: 'ElderPaladin', source: 'ElderPaladin' },
                    { effect: 'forcecage', target: 'ElderPaladin', source: 'HexWarlock' },
                    { effect: 'antimagic_field', target: 'HexWarlock', source: 'ElderPaladin' },
                ]
                : null));
        render(<CreatureSelectionModal {...makeProps({
            wardCue: true,
            targets: ['ElderPaladin', 'HexWarlock', 'PlainFolk'],
        })} />);

        // Each ward key earns its own label; color, icon and tooltip ride the
        // targetEffects registry definition (the cards' badge vocabulary).
        const globeBadge = screen.getByText('Protected by Globe').closest('.creature-badge');
        expect(globeBadge.className).toContain('effect-buff');
        expect(globeBadge.querySelector('.fa-shield-halved')).toBeInTheDocument();
        // Tooltip rides the registry description (hover/AT copy, not visible text).
        expect(globeBadge.getAttribute('title')).toContain('protected from spells of 5th level or lower');
        const amfBadge = screen.getByText('Protected by Antimagic Field').closest('.creature-badge');
        expect(amfBadge.className).toContain('effect-buff');
        const cageBadge = screen.getByText('Protected by Forcecage').closest('.creature-badge');
        expect(cageBadge.className).toContain('effect-debuff');

        // Per-row attribution: stacked wards sit on their carrier's row and
        // the unwarded row stays badge-free.
        expect(globeBadge.closest('.secondary-target-row').textContent).toContain('ElderPaladin');
        expect(cageBadge.closest('.secondary-target-row').textContent).toContain('ElderPaladin');
        expect(amfBadge.closest('.secondary-target-row').textContent).toContain('HexWarlock');
        const plainRow = [...document.querySelectorAll('.secondary-target-row')]
            .find(row => row.textContent.includes('PlainFolk'));
        expect(plainRow, 'the unwarded candidate renders a row').toBeTruthy();
        expect(plainRow.querySelector('.creature-badge')).toBeNull();
        expect(badges()).toHaveLength(3);

        // The cue discloses; it never gates — every checkbox stays live.
        const boxes = document.querySelectorAll('.secondary-target-row input[type="checkbox"]');
        expect(boxes).toHaveLength(3);
        boxes.forEach(box => expect(box).not.toBeDisabled());
    });

    it('the cue rides a distinct comma-separated aria-label segment', () => {
        render(<CreatureSelectionModal {...makeProps({ wardCue: true })} />);
        expect(screen.getByRole('checkbox', { name: 'ElderPaladin, Protected by Globe' })).toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'HexWarlock' })).toBeInTheDocument();
    });

    it('no ward in the store means no badge anywhere (unprotected face byte-unchanged)', () => {
        mockGetRuntimeValue.mockReturnValue(null);
        render(<CreatureSelectionModal {...makeProps({ wardCue: true })} />);
        expect(badges()).toHaveLength(0);
    });

    it('consumers that never pass wardCue stay blind to the store (byte-identical free pick)', () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        expect(badges()).toHaveLength(0);
        expect(mockGetRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects');
    });
});