// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// #27 warding-bond AC display-hiding (DiceRollResult consumer face of the
// #477 family): computeEffectiveAc folds ANY truthy wardingBondAcBonus into
// the recomputed AC (hitResolution + the popup fold agree), so the "vs AC"
// label must render a NEGATIVE bond's signed value too — the old >0 gate hid
// a value the effective AC already includes (roll/display disagreement).
// Positive stays byte-exact '+N Warding Bond'; zero hides (the fold adds
// nothing). Seam ownership: this file owns ONLY the warding-bond label face
// of the "vs AC" line; Shield of Faith / Shield labels + boundary Done gating
// → shieldOfFaith.test.jsx; base hit/miss lines → combatDisplay.test.jsx.
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import DiceRollResult from './DiceRollResult.jsx';

function renderPopup(props = {}) {
    return render(
        <DiceRollResult
            name="Slam"
            type="d20"
            rollType="attack"
            rolls={[9]}
            bonus={3}
            targetName="Divine_Cleric"
            targetAc={12}
            autoDamage={{ name: 'Slam', formula: '1d8+1', damageType: 'Bludgeoning', targetName: 'Divine_Cleric', attackerName: 'Zombie 1', sneakAttackDice: 0, d20Roll: 9 }}
            {...props}
        />
    );
}

describe('DiceRollResult — Warding Bond "vs AC" label (#477 AC face)', () => {
    it('renders a NEGATIVE bond label honestly — (-2 Warding Bond) folded into the effective AC', () => {
        const { container } = renderPopup({ wardingBondAcBonus: -2, hit: true });
        // total 12 vs effective AC 10 (12 - 2): the fold AND the label must
        // both carry the negative bond.
        expect(container.querySelector('.dice-roll-hit-miss').textContent.trim())
            .toBe('✓ HIT (12 vs AC 10 (-2 Warding Bond))');
    });

    it('keeps the positive label byte-exact — (+1 Warding Bond)', () => {
        const { container } = renderPopup({ wardingBondAcBonus: 1, hit: false });
        expect(container.querySelector('.dice-roll-hit-miss').textContent.trim())
            .toBe('✗ MISS (12 vs AC 13 (+1 Warding Bond))');
    });

    it('hides a zero bond — no label (the fold adds nothing)', () => {
        const { container } = renderPopup({ wardingBondAcBonus: 0, hit: true });
        expect(container.querySelector('.dice-roll-hit-miss').textContent.trim())
            .toBe('✓ HIT (12 vs AC 12)');
        expect(container.textContent).not.toContain('Warding Bond');
    });
});