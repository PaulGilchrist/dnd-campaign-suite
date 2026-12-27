// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:57:23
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
    // Consolidated sign table (CharSummary-BadgesAndAC precedent): total 12 vs
    // effective AC folded with the bond — the fold AND the label must both
    // carry the signed value; zero hides (the fold adds nothing).
    it.each([
        { bond: -2, hit: true, line: '✓ HIT (12 vs AC 10 (-2 Warding Bond))' },
        { bond: 1, hit: false, line: '✗ MISS (12 vs AC 13 (+1 Warding Bond))' },
        { bond: 0, hit: true, line: '✓ HIT (12 vs AC 12)' },
    ])('bond $bond renders $line', ({ bond, hit, line }) => {
        const { container } = renderPopup({ wardingBondAcBonus: bond, hit });
        expect(container.querySelector('.dice-roll-hit-miss').textContent.trim()).toBe(line);
        if (bond === 0) expect(container.textContent).not.toContain('Warding Bond');
    });
});