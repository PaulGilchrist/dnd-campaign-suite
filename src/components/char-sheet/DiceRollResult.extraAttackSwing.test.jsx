// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:31:19
// ZB 2026-11-23 affordance pins: during an Extra Attack chain each swing's
// popup face carries an in-chain ordinal ("Swing N of N") so the GM can tell
// which swing a Done commits. The ordinal renders ONLY when the chain
// threaded `extraAttackSwing` on the popup payload — a single-swing attack
// face (no field) must stay byte-identical to the pre-ordinal ship.
// Ownership seams: field transport onto the popup payload lives in
// useLoggedDiceRollAttack.test.js; chain construction in useExtraAttackChain
// .test.jsx; the ✗ MISS line text in DiceRollResult.combatDisplay.test.jsx
// and the no-Done-on-miss gate in DiceRollResult.missManeuver.test.jsx.
// This file owns the ordinal RENDER face and its non-disturbance of the
// Done/Cancel commit contract (re-asserted here over an ordinal-bearing face).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import DiceRollResult from './DiceRollResult.jsx';

const AUTO_DAMAGE = { name: 'Longsword', formula: '1d8+3', damageType: 'Slashing', targetName: 'Goblin', attackerName: 'FixtureFighter5e', sneakAttackDice: 0 };

function renderSwingPopup(props = {}) {
    return render(
        <DiceRollResult
            name="Longsword"
            type="d20"
            rollType="attack"
            rolls={[12]}
            bonus={6}
            targetName="Goblin"
            targetAc={15}
            hit={true}
            autoDamage={{ ...AUTO_DAMAGE }}
            onDone={vi.fn()}
            {...props}
        />
    );
}

// Purely behavioral read: every in-chain ordinal visible anywhere in the
// popup, in render order — no reliance on the notice's class name.
const swingOrdinals = (container) => container.textContent.match(/Swing \d+ of \d+/g) || [];

describe('DiceRollResult — Extra Attack chain swing ordinal (ZB affordance)', () => {
    it.each([
        ['first swing of two', { swing: 1, of: 2 }, 'Swing 1 of 2'],
        ['second swing of two', { swing: 2, of: 2 }, 'Swing 2 of 2'],
        ['final swing of a 3-chain', { swing: 3, of: 3 }, 'Swing 3 of 3'],
    ])('the ordinal is data-driven per chain context (%s) and Done still commits the staged hit', (_label, extraAttackSwing, ordinal) => {
        const onDone = vi.fn();
        const { container } = renderSwingPopup({ extraAttackSwing, onDone });
        expect(swingOrdinals(container)).toEqual([ordinal]);
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onDone).toHaveBeenCalledWith(true);
    });

    it('a single-swing attack (no chain context) renders NO ordinal', () => {
        const { container } = renderSwingPopup();
        expect(swingOrdinals(container)).toEqual([]);
    });

    it('a MISS swing face carries its ordinal too', () => {
        // d20 8 + 6 = 14 vs AC 15 → the face computes a genuine MISS.
        const { container } = renderSwingPopup({ rolls: [8], hit: false, extraAttackSwing: { swing: 1, of: 2 } });
        expect(swingOrdinals(container)).toEqual(['Swing 1 of 2']);
    });
});