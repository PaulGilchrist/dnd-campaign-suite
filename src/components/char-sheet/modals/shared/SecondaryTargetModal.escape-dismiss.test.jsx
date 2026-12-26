// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-30
// Escape-cancel law for the gated .sp-overlay single-target chooser
// (owner-sanctioned 2026-11-30, sibling of CreatureSelectionModal.escape-
// dismiss.test.jsx): Escape routes to the DESIGNED cancel lane — the no-spend
// onDismiss tier when the consumer passes one, otherwise the unpaid Skip —
// and NEVER onTargetSelected. HoH's `Skip = Heal self` (a real Focus spend)
// is precisely why onDismiss wins over onSkip for that consumer family.
// WINDOW binding + defaultPrevented guard keep the host-owned lanes
// (HandOfHealingModal, HandOfUltimateMercyModal, HealingPoolModal, whose
// pickers relabel or repurpose Skip) single-fire and byte-identical.
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import SecondaryTargetModal from './SecondaryTargetModal.jsx';

const targets = [
    { name: 'Goblin A', type: 'creature' },
    { name: 'Goblin B', type: 'creature' },
];

function mount(overrides = {}) {
    const props = {
        title: 'Choose a target',
        targets,
        onTargetSelected: vi.fn(),
        onSkip: vi.fn(),
        ...overrides,
    };
    const view = render(<SecondaryTargetModal {...props} />);
    return { props, view };
}

describe('SecondaryTargetModal Escape dismissal (designed cancel lane)', () => {
    it('Escape routes to the unpaid Skip exactly once — never onTargetSelected', () => {
        const { props } = mount();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onSkip).toHaveBeenCalledTimes(1);
        expect(props.onTargetSelected).not.toHaveBeenCalled();
    });

    it('a checked radio never turns Escape into a commit', () => {
        const { props } = mount();
        fireEvent.click(document.querySelector('input[type="radio"]'));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onSkip).toHaveBeenCalledTimes(1);
        expect(props.onTargetSelected).not.toHaveBeenCalled();
    });

    it('with a no-spend onDismiss tier (HoH face: Skip = Heal self, a real spend) Escape answers Cancel, not Skip', () => {
        const { props } = mount({
            skipLabel: 'Heal self',
            onDismiss: vi.fn(),
            dismissLabel: 'Cancel',
        });
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onDismiss).toHaveBeenCalledTimes(1);
        expect(props.onSkip).not.toHaveBeenCalled();
        expect(props.onTargetSelected).not.toHaveBeenCalled();
    });

    it('non-Escape keys are inert', () => {
        const { props } = mount();
        fireEvent.keyDown(document, { key: 'Enter' });
        expect(props.onSkip).not.toHaveBeenCalled();
    });

    it('stands down while a host document lane owns the press (defaultPrevented suppression)', () => {
        const hostEscape = (e) => { if (e.key === 'Escape') e.preventDefault(); };
        document.addEventListener('keydown', hostEscape);
        try {
            const { props } = mount({ onDismiss: vi.fn() });
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(props.onDismiss).not.toHaveBeenCalled();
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
