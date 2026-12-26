// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// PP103 (owner ruling 2026-12-17 — REVIVE): the Precision Attack popup seam —
// the conversion die (superiorityDieAdded, stamped by handlePrecisionAttackMiss
// on the converted popup) rides the recomputed attack total (the CLA-320 Homing
// Strikes mirror): flipped HIT line at the folded total, one exact precision
// add line, and a Done button that applies damage via onDone(true) — on a
// producer-flagged MISS face, so the Done gate is pinned to the RECOMPUTED
// verdict (the homing twin's fixture is hit:true and cannot catch a stale-flag
// gate). A standing miss keeps its MISS line at the folded total + a verdict-
// free arithmetic line + no Done (the tri-state law). The offer button lane
// (the ruling's (b) shape — popup-inline): renders only with the roll seam's
// availableMissManeuvers stamp, commits the chosen maneuver through
// onMissManeuver, and latches off after the conversion (the superiorityDieAdded
// marker IS the latch — one conversion per miss popup, no local state).
// Lanes: the adjudication itself → useAttackDamageResolution.missManeuver.test.js
// (standalone) + .mn014.test.js (die math); the offer stamping →
// useLoggedDiceRollAttack.test.js; the skill-check maneuver button lane →
// DiceRollResult.superiorityDie.test.jsx (deferred, not duplicated here).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import DiceRollResult from './DiceRollResult.jsx';

// d20 8 + mod 8 = 16 vs AC 18 → miss; superiority +5 folds to 21 → converted hit.
const MISS_PROPS = {
    name: 'Longsword',
    type: 'd20',
    rollType: 'attack',
    rolls: [8],
    bonus: 8,
    targetName: 'Goblin',
    targetAc: 18,
    effectiveAc: 18,
    hit: false,
    autoDamage: { name: 'Longsword', formula: '1d8+3', damageType: 'slashing', targetName: 'Goblin', attackerName: 'TestFighter', sneakAttackDice: 0, d20Roll: 8 },
    onDone: vi.fn(),
};

// The roll seam's miss-channel offer stamp (attack-miss face + known maneuver
// + dice remaining) — the ruling's (b) shape, popup-inline.
const OFFER = [{ name: 'Precision Attack', dieExpression: 'superiority_die' }];

function renderPopup(props = {}) {
    return render(<DiceRollResult {...MISS_PROPS} {...props} />);
}

const PRECISION_LINE = 'Precision Attack: superiority die +5 → 21 vs AC 18 — miss converted into a hit';

describe('DiceRollResult — Precision Attack popup (PP103)', () => {
    it('mirrors the converted hit at the folded total and latches the offer off (the marker IS the latch)', () => {
        // The real post-conversion production face: the roll seam's offer stamp
        // is still on the popup, the superiorityDieAdded marker marks the
        // conversion — one conversion per miss popup, no local state.
        const { container } = renderPopup({ availableMissManeuvers: OFFER, superiorityDieAdded: 5 });
        // finalTotal folds the die (21) while the breakdown keeps the original d20 roll.
        expect(container.querySelector('.dice-roll-total').textContent).toBe('21');
        expect(screen.getByText('✓ HIT (21 vs AC 18)')).toBeInTheDocument();
        expect(screen.getByText(PRECISION_LINE)).toBeInTheDocument();
        expect(screen.queryByText(/MISS/)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Superiority Die/ })).not.toBeInTheDocument();
    });

    it('clicking Done applies damage via onDone with the exact converted-hit arg', () => {
        const onDone = vi.fn();
        renderPopup({ superiorityDieAdded: 5, onDone });
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onDone).toHaveBeenCalledWith(true);
    });

    it('keeps the standing MISS at the folded total when the die does not reach the AC', () => {
        const { container } = renderPopup({ targetAc: 25, effectiveAc: 25, superiorityDieAdded: 3 });
        expect(container.querySelector('.dice-roll-total').textContent).toBe('19');
        expect(screen.getByText('✗ MISS (19 vs AC 25)')).toBeInTheDocument();
        // The arithmetic line carries NO verdict clause — a still-miss face
        // keeps its standing verdict from the hit/miss line, never a claimed
        // recomputation (the tri-state law).
        expect(screen.getByText('Precision Attack: superiority die +3 → 19 vs AC 25')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    });

    it.each([
        ['a plain MISS with no conversion die or offer', {}],
        ['a zero conversion die', { superiorityDieAdded: 0 }],
    ])('shows no precision conversion on %s', (_case, props) => {
        const { container } = renderPopup(props);
        expect(screen.getByText('✗ MISS (16 vs AC 18)')).toBeInTheDocument();
        expect(container.textContent).not.toContain('Precision Attack');
        // No roll-seam stamp → the offer lane stays inert too: the bare miss
        // face carries no maneuver button and no Done.
        expect(screen.queryByRole('button', { name: /Superiority Die/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    });

    it('renders the offer button on the miss popup and commits the chosen maneuver through onMissManeuver', () => {
        const onMissManeuver = vi.fn();
        renderPopup({ availableMissManeuvers: OFFER, onMissManeuver });
        fireEvent.click(screen.getByRole('button', { name: /Precision Attack \(Superiority Die\)/ }));
        expect(onMissManeuver).toHaveBeenCalledWith(OFFER[0]);
    });
});