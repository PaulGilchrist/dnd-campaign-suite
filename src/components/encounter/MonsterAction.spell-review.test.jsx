// The combat-card spell review door (visual-enhancement plan P4-01c, owner
// ruling 2027-01-01): the book icon at the END of a spell chip is the one
// click that opens the read-only spell card (Cast Spell / Close live on the
// card) — the GM reads a spell BEFORE casting without leaving the attack
// picker. The chip body keeps casting directly (the fast path and every
// existing pin stay byte-intact), and the door carries the row's OWN cast
// closure so the card's Cast button rides the exact lane the chip would have.
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { MonsterAction } from './MonsterAction.jsx';

// A trimmed Spellcasting row (the Archmage idiom: <em>-wrapped spell names).
const spellcastingAction = {
    name: 'Spellcasting',
    description: 'The archmage casts one of the following spells: <em>Fireball</em>, <em>Lightning Bolt</em>.',
    save_dc: 18,
    save_type: 'Intelligence',
};

function renderAction(props = {}) {
    const onSpellCast = vi.fn();
    const onReviewSpell = props.onReviewSpell === undefined ? vi.fn() : props.onReviewSpell;
    render(
        <MonsterAction
            action={spellcastingAction}
            index={0}
            attackerCannotAct={props.attackerCannotAct ?? false}
            onSpellCast={onSpellCast}
            onReviewSpell={onReviewSpell}
        />,
    );
    return { onSpellCast, onReviewSpell };
}

afterEach(cleanup);

describe('the spell review door (P4-01c)', () => {
    it('byte-inert by default: no icon without a review handler', () => {
        render(
            <MonsterAction
                action={spellcastingAction}
                index={0}
                onSpellCast={vi.fn()}
            />,
        );
        expect(screen.queryByRole('button', { name: /Read Fireball/ })).not.toBeInTheDocument();
        // The chips themselves still render (cast surface unchanged).
        expect(screen.getByRole('button', { name: 'Fireball' })).toBeInTheDocument();
    });

    it('the icon opens the door with the spell name, the cast closure, and the clickable flag', () => {
        const { onSpellCast, onReviewSpell } = renderAction();
        fireEvent.click(screen.getByRole('button', { name: 'Read Fireball' }));
        expect(onReviewSpell).toHaveBeenCalledTimes(1);
        const [spellName, castFn, clickable] = onReviewSpell.mock.calls[0];
        expect(spellName).toBe('Fireball');
        expect(clickable).toBe(true);
        // The closure rides the chip's OWN cast lane.
        expect(typeof castFn).toBe('function');
        castFn();
        expect(onSpellCast).toHaveBeenCalledWith(spellcastingAction, 'Fireball');
    });

    it('the chip body still CASTS — the two presses stay separate', () => {
        const { onSpellCast, onReviewSpell } = renderAction();
        fireEvent.click(screen.getByRole('button', { name: 'Fireball' }));
        expect(onSpellCast).toHaveBeenCalledWith(spellcastingAction, 'Fireball');
        expect(onReviewSpell).not.toHaveBeenCalled();
    });

    it('an incapacitated attacker: the door still opens (reading is free) but the card Cast is gated', () => {
        const { onReviewSpell } = renderAction({ attackerCannotAct: true });
        fireEvent.click(screen.getByRole('button', { name: 'Read Fireball' }));
        const [, , clickable] = onReviewSpell.mock.calls[0];
        expect(clickable).toBe(false);
    });
});