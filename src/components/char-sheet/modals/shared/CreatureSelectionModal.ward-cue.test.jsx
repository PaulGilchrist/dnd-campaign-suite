// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Ward cue on picker candidate rows (protection-blind pickers, backlog
// 2026-12-03 run AI): with wardCue armed (the Globe/AMF/Forcecage renderers
// only), a creature already carrying a ward te gains a CreatureBadge cue read
// from the campaign targetEffects bucket — the same runtime-store lane the
// casting gates read. Controls: wardCue falsy (every other consumer) and an
// un-warded creature both render the row byte-unchanged, cue never disables
// the checkbox (it discloses; the gate still refuses at commit).
import { render, screen, waitFor } from '@testing-library/react';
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
    it('wards the carrying candidate with the registry badge and leaves the plain row untouched', async () => {
        render(<CreatureSelectionModal {...makeProps({ wardCue: true })} />);
        await waitFor(() => expect(document.querySelector('.secondary-target-row')).toBeInTheDocument());

        const globeBadge = screen.getByText('Protected by Globe');
        expect(globeBadge.closest('.secondary-target-row').textContent).toContain('ElderPaladin');
        const badge = globeBadge.closest('.creature-badge');
        expect(badge.className).toContain('effect-buff');
        expect(badge.querySelector('.fa-shield-halved')).toBeInTheDocument();
        // Tooltip rides the registry description (hover/AT copy, not visible text).
        expect(badge.getAttribute('title')).toContain('protected from spells of 5th level or lower');
        // Only the warded row gains a badge; the cue never disables the checkbox.
        expect(badges()).toHaveLength(1);
        const boxes = document.querySelectorAll('.secondary-target-row input[type="checkbox"]');
        expect(boxes).toHaveLength(2);
        boxes.forEach(box => expect(box).not.toBeDisabled());
    });

    it('the cue rides a distinct comma-separated aria-label segment', () => {
        render(<CreatureSelectionModal {...makeProps({ wardCue: true })} />);
        expect(screen.getByRole('checkbox', { name: 'ElderPaladin, Protected by Globe' })).toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'HexWarlock' })).toBeInTheDocument();
    });

    it('AMF and Forcecage wards earn their own cue labels and colors', () => {
        mockGetRuntimeValue.mockImplementation((name, key) =>
            (name === 'campaign' && key === 'targetEffects' ? [
                { effect: 'antimagic_field', target: 'ElderPaladin', source: 'HexWarlock' },
                { effect: 'forcecage', target: 'HexWarlock', source: 'ElderPaladin' },
            ] : null));
        render(<CreatureSelectionModal {...makeProps({ wardCue: true })} />);
        expect(screen.getByText('Protected by Antimagic Field')
            .closest('.creature-badge').className).toContain('effect-buff');
        expect(screen.getByText('Protected by Forcecage')
            .closest('.creature-badge').className).toContain('effect-debuff');
        expect(badges()).toHaveLength(2);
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
