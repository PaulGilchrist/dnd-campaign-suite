// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:22:11
import { render } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';

// Regression lane for the lethal-blow popup misreport: the damage-applied line used to
// reconstruct pre-hit HP as targetCurrentHp + finalDamage. applyDamage.js clamps HP at 0
// (Math.max(0, oldHp - damage)), so on a killing blow with overkill the reconstruction
// exceeded the target's real pre-attack HP — a 7/7 goblin killed by 12 damage rendered
// "HP: 12 → 0". The damage feeds thread the applier's true pre-hit HP as targetOldHp
// (applyResult.oldHp); this lane pins that the transition prefers it on every lethal
// damage-applied line shape (primary, reduced, and combined primary+secondary).
//
// Non-clamped (non-lethal) feeds are deliberately NOT pinned here: oldHp === currentHp +
// finalDamage exactly when no clamping occurs, so a threaded-HP assertion there cannot
// distinguish the fix from the additive fallback. The additive fallback itself (feeds with
// no targetOldHp — immunity popups, pre-apply fallbacks) is pinned by
// DiceRollResult.combatDisplay.test.jsx (reduced branch) and
// DiceRollResult.secondaryDamage.test.jsx (primary + combined branches).

const renderDamage = (props = {}) => render(
    <DiceRollResult
        name="Longsword"
        type="damage"
        rolls={[6]}
        bonus={0}
        targetName="Goblin"
        {...props}
    />
);

const appliedLines = (container) =>
    [...container.querySelectorAll('.dice-roll-damage-applied')].map(el => el.textContent);

describe('damage-applied HP transition on lethal blows', () => {
    it.each([
        {
            label: 'primary',
            props: { finalDamage: 12, damageApplied: true, targetCurrentHp: 0, targetOldHp: 7 },
            line: '12 damage applied to Goblin — HP: 7 → 0',
        },
        {
            label: 'reduced',
            props: { total: 15, finalDamage: 8, damageApplied: true, damageReduced: true, targetCurrentHp: 0, targetOldHp: 5 },
            line: '8 damage applied to Goblin (reduced from 15) — HP: 5 → 0',
        },
    ])('prefers the threaded pre-hit HP on the $label damage-applied line', ({ props, line }) => {
        const { container } = renderDamage(props);
        expect(appliedLines(container)[0]).toBe(line);
    });

    it('threads the pre-hit HP through the combined primary+secondary row', () => {
        const { container } = renderDamage({
            type: 'save-damage',
            secondaryFormula: '1d8',
            secondaryRolls: [5],
            secondaryTotal: 5,
            secondaryModifier: 0,
            finalDamage: 12,
            secondaryFinalDamage: 5,
            damageApplied: true,
            targetCurrentHp: 0,
            targetOldHp: 7,
        });
        const section = container.querySelector('.dice-roll-secondary-damage');
        expect(section.querySelector('.dice-roll-damage-applied').textContent)
            .toBe('17 damage applied to Goblin — HP: 7 → 0');
    });
});