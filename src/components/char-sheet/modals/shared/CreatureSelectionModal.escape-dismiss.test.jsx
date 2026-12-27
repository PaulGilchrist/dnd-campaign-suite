// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:24:25
// Escape-cancel law for the gated .sp-overlay creature chooser (owner-sanctioned
// 2026-11-30, mirroring the QuickMonsterSpawn/EffectAdder lane and the wizard
// Escape law 474683176): Escape is a FULL equivalent of the explicit Skip
// button — a zero-write dismissal calling onSkip exactly once, never onConfirm.
// The WINDOW binding + defaultPrevented guard is the stacked-host suppression
// lane: hosts that own Escape on document (ShortRestModal while the Celestial
// Resilience sub-picker mounts) fire first and mark the event handled, keeping
// those lanes single-fire with their unchanged stage-specific semantics.
// The zero-write Skip handlers of each gated host (Wind Walk, Pass Without
// Trace, Aid, ...) are pinned by the host lanes; this file owns the keyboard
// routing itself.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import CreatureSelectionModal from './CreatureSelectionModal.jsx';

// Enemy-type rows only: no player bucket reads, and no campaignName/
// attackerName props → the overlay/distance lookups never fire, so the real
// service modules stay untouched by this lane.
const targets = [
    { name: 'Goblin A', type: 'enemy' },
    { name: 'Goblin B', type: 'enemy' },
];

function mount(overrides = {}) {
    const props = {
        title: 'Wind Walk — choose creatures',
        icon: 'fa-wind',
        targets,
        onConfirm: vi.fn(),
        onSkip: vi.fn(),
        ...overrides,
    };
    const view = render(<CreatureSelectionModal {...props} />);
    return { props, view };
}

describe('CreatureSelectionModal Escape dismissal (zero-write Skip lane)', () => {
    it('Escape routes to onSkip exactly once — the same lane as the explicit Skip — with zero confirm', () => {
        const { props, view } = mount();
        // Dispatch from INSIDE the modal subtree: the entrance-focus hook
        // places the real keypress target there, and the event must bubble up
        // the document path to the WINDOW listener (strictly deeper than a
        // document-level dispatch — covers both the lane and its bubbling).
        const row = view.container.querySelector('.secondary-target-row');
        expect(row).not.toBeNull();
        fireEvent.keyDown(row, { key: 'Escape' });
        expect(props.onSkip).toHaveBeenCalledTimes(1);
        expect(props.onConfirm).not.toHaveBeenCalled();
    });

    it('a selected roster never turns Escape into a commit: Escape after checking a row stays zero-write Skip', () => {
        const { props } = mount();
        fireEvent.click(document.querySelectorAll('.secondary-target-row')[0]);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onSkip).toHaveBeenCalledTimes(1);
        expect(props.onConfirm).not.toHaveBeenCalled();
    });

    it('non-Escape keys are inert — no skip, no confirm', () => {
        const { props } = mount();
        fireEvent.keyDown(document, { key: 'Enter' });
        fireEvent.keyDown(document, { key: 'a' });
        expect(props.onSkip).not.toHaveBeenCalled();
        expect(props.onConfirm).not.toHaveBeenCalled();
    });

    it('stands down while a host document lane owns the press (defaultPrevented suppression)', () => {
        // Simulates the stacked-host face (ShortRestModal/HealingPool/HoH):
        // the host's document-level listener runs BEFORE this window listener
        // and preventDefaults to mark the press handled.
        const hostEscape = (e) => { if (e.key === 'Escape') e.preventDefault(); };
        document.addEventListener('keydown', hostEscape);
        try {
            const { props } = mount();
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(props.onSkip).not.toHaveBeenCalled();
        } finally {
            document.removeEventListener('keydown', hostEscape);
        }
    });

    it('leaves no live listener once unmounted (Escape dispatches nothing)', () => {
        const { props, view } = mount();
        view.unmount();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onSkip).not.toHaveBeenCalled();
    });
});
