// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:14:45
// PartyPresenceButton — toolbar host accessible-name contract (backlog 2026-12-09
// run CF): with heroes away, name-from-content glued the `.split-party-count`
// chip to the label ("Split Party2 away"). The button now pins its name via an
// explicit aria-label mirroring the visual face with a clean separator. Pinned
// here: the 0-away plain face, the away faces (singular/plural) with their
// preserved badge, and the modal-open click. NOT owned here: modal picker
// behavior → PartyPresenceModal.test.jsx; toolbar kit classes →
// Initiative.toolbar-kit.test.jsx; away-flag handler behavior →
// createCreatureHandlers.away.test.js.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PartyPresenceButton from './PartyPresenceButton.jsx';

const CREATURES = [
    { name: 'Ann', type: 'player', initiative: '17' },
    { name: 'Bo', type: 'player', initiative: '12', away: true },
    { name: 'Vee', type: 'player', initiative: '8', away: true },
    { name: 'Goblin', type: 'monster', initiative: '14' },
];

// Ann (present) + the first `n` away players + a monster that must never count.
const creaturesWithAway = (n) => [CREATURES[0], ...CREATURES.slice(1, 1 + n), CREATURES[3]];

describe('PartyPresenceButton', () => {
    it('0 heroes away — accessible name stays the plain "Split Party", no count badge', () => {
        render(<PartyPresenceButton creatures={[CREATURES[0], CREATURES[3]]} onConfirm={vi.fn()} />);
        const button = screen.getByRole('button', { name: 'Split Party' });
        expect(button).toBeInTheDocument();
        expect(button).not.toHaveClass('split-party-button-active');
        expect(screen.queryByText('0 away')).toBeNull();
    });

    it.each([
        { away: 1, name: 'Split Party — 1 hero away' },
        { away: 2, name: 'Split Party — 2 heroes away' },
    ])('heroes away — accessible name reads "$name", glued face unreachable, badge preserved', ({ away, name }) => {
        render(<PartyPresenceButton creatures={creaturesWithAway(away)} onConfirm={vi.fn()} />);
        const button = screen.getByRole('button', { name });
        expect(button).toHaveAttribute('aria-label', name);
        expect(button).toHaveClass('split-party-button', 'split-party-button-active');
        // The glued face the fix retires stays unreachable by accessible name.
        expect(screen.queryByRole('button', { name: /Split Party\d/ })).toBeNull();
        // Visual badge preserved in place with the raw "N away" chip text.
        const badge = screen.getByText(`${away} away`);
        expect(badge).toHaveClass('split-party-count');
        expect(button.contains(badge)).toBe(true);
    });

    it('clicking the button opens the Split party modal', () => {
        render(<PartyPresenceButton creatures={creaturesWithAway(2)} onConfirm={vi.fn()} />);
        expect(screen.queryByRole('dialog')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Split Party — 2 heroes away' }));
        expect(screen.getByRole('dialog', { name: 'Split party' })).toBeInTheDocument();
    });
});