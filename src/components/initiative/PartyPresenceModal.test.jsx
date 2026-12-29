// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:47:36
// PartyPresenceModal — the bulk Split-Party picker: presence initial state
// from the away flags, Apply emits the full want-away map for every player
// row, and the quick actions (All Present / All Away) flip the draft set.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PartyPresenceModal from './PartyPresenceModal.jsx';

const players = [
    { name: 'Ann', type: 'player', initiative: '17' },
    { name: 'Bo', type: 'player', initiative: '', away: true },
];

function renderModal() {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<PartyPresenceModal players={players} onConfirm={onConfirm} onCancel={onCancel} />);
    return { onConfirm, onCancel };
}

describe('PartyPresenceModal', () => {
    it('initialises ticks from presence state and shows the away row', () => {
        renderModal();
        expect(screen.getByLabelText('Keep Ann present').checked).toBe(true);
        expect(screen.getByLabelText('Keep Bo present').checked).toBe(false);
        expect(screen.getByText('1 away')).toBeInTheDocument();
        // The away row carries the visible row-level away tag (the only element
        // whose whole text is exactly "away" — the count reads "1 away").
        expect(screen.getByText('away')).toBeInTheDocument();
    });

    it('Apply emits want-away booleans for EVERY player row', () => {
        const { onConfirm } = renderModal();
        fireEvent.click(screen.getByLabelText('Keep Ann present'));   // split Ann
        fireEvent.click(screen.getByLabelText('Keep Bo present'));    // rejoin Bo
        fireEvent.click(screen.getByRole('button', { name: /Apply/i }));
        expect(onConfirm).toHaveBeenCalledWith({ Ann: true, Bo: false });
    });

    it('quick actions flip the whole draft; Cancel writes nothing', () => {
        const { onConfirm, onCancel } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: /All Away/i }));
        expect(screen.getByLabelText('Keep Ann present').checked).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: /All Present/i }));
        expect(screen.getByLabelText('Keep Bo present').checked).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
        expect(onConfirm).not.toHaveBeenCalled();
        expect(onCancel).toHaveBeenCalled();
    });

    it('renders the honest empty-board note', () => {
        render(<PartyPresenceModal players={[]} onConfirm={vi.fn()} onCancel={vi.fn()} />);
        expect(screen.getByText(/No players on the initiative board/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Apply/i }).disabled).toBe(true);
    });

    // bug-away-card-initiative-input-resurrects-slot side-face: an away row holds
    // no slot — a legacy stale numeric must never render as a "(Init n)" claim.
    it('annotates (Init n) only for present rows', () => {
        render(
            <PartyPresenceModal
                players={[
                    { name: 'Ann', type: 'player', initiative: '17' },
                    { name: 'Bo', type: 'player', initiative: '12', away: true },
                ]}
                onConfirm={vi.fn()}
                onCancel={vi.fn()}
            />
        );
        expect(screen.getByText(/\(Init 17\)/)).toBeInTheDocument();
        expect(screen.queryByText(/\(Init 12\)/)).toBeNull();
    });
});
