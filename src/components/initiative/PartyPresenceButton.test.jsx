// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
// PartyPresenceButton — toolbar host accessible-name contract (backlog 2026-12-09
// run CF): with heroes away, name-from-content glued the `.split-party-count`
// chip to the label ("Split Party2 away"). The button now pins its name via an
// explicit aria-label mirroring the visual face with a clean separator. Pinning
// both faces (0 away / >=1 away), the preserved count badge, and the modal-open
// click. NOT owned here: modal picker behavior → PartyPresenceModal.test.jsx;
// toolbar kit classes → Initiative.toolbar-kit.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PartyPresenceButton from './PartyPresenceButton.jsx';

const CREATURES = [
    { name: 'Ann', type: 'player', initiative: '17' },
    { name: 'Bo', type: 'player', initiative: '12', away: true },
    { name: 'Vee', type: 'player', initiative: '8', away: true },
    { name: 'Goblin', type: 'monster', initiative: '14' },
];

describe('PartyPresenceButton', () => {
    it('0 heroes away — accessible name stays the plain "Split Party", no count badge', () => {
        render(
            <PartyPresenceButton
                creatures={[CREATURES[0], CREATURES[3]]}
                onConfirm={vi.fn()}
            />
        );
        expect(screen.getByRole('button', { name: 'Split Party' })).toHaveClass('split-party-button');
        expect(screen.queryByText('0 away')).toBeNull();
    });

    it('heroes away — accessible name reads with a separator, never a glued digit', () => {
        render(<PartyPresenceButton creatures={CREATURES} onConfirm={vi.fn()} />);
        const button = screen.getByRole('button', { name: 'Split Party — 2 heroes away' });
        expect(button).toHaveAttribute('aria-label', 'Split Party — 2 heroes away');
        expect(button).toHaveClass('split-party-button', 'split-party-button-active');
        // The glued face the fix retires stays unreachable by accessible name.
        expect(screen.queryByRole('button', { name: 'Split Party2 away' })).toBeNull();
        // Visual badge preserved in place with the raw "N away" chip text.
        const badge = screen.getByText('2 away');
        expect(badge).toHaveClass('split-party-count');
        expect(button.contains(badge)).toBe(true);
    });

    it('a single hero away — the count noun is singular in the accessible name', () => {
        render(
            <PartyPresenceButton
                creatures={[CREATURES[0], CREATURES[1], CREATURES[3]]}
                onConfirm={vi.fn()}
            />
        );
        expect(screen.getByRole('button', { name: 'Split Party — 1 hero away' })).toBeInTheDocument();
        expect(screen.getByText('1 away')).toHaveClass('split-party-count');
    });

    it('clicking the button opens the Split party modal', () => {
        render(<PartyPresenceButton creatures={CREATURES} onConfirm={vi.fn()} />);
        expect(screen.queryByRole('dialog')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Split Party — 2 heroes away' }));
        expect(screen.getByRole('dialog', { name: 'Split party' })).toBeInTheDocument();
    });
});
