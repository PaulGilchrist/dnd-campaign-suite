// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:53:44
// 2026-11-18 QA readability law (roll-face fused token): the total digit and the
// breakdown's `d20 …` token must never read as one dice-notation fusion
// (`Glaive17d20 8 +9`). This file owns the fusion detector for the shared
// RollSummary builder — every host (sheet CharActions lane, AttackResultPopup,
// monster-chip MonsterCardModal) renders this same component: the d20-test line
// ends with the equation `→ total`, and a real space text node separates the
// total div from the breakdown div (and the breakdown tail from the following
// row) in concatenated textContent. Faces whose shown dice + shown modifier do
// NOT sum to the shown total (d20 floors, Homing Strikes) keep their own
// resolution line and never get a false equation appended.
// Seam ownership elsewhere: breakdown byte CONTENT → .infoDisplay; verdict
// copy → .combatDisplay; totals + floor notices → .rendering; homing fold
// line → .homing; floor total/notice matrix → .flooring.
import { render } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';

const renderAttack = (props = {}) => render(
    <DiceRollResult
        name="Glaive"
        type="d20"
        rollType="attack"
        rolls={[8]}
        bonus={9}
        bonusDetail="(+9 to hit)"
        {...props}
    />
);

const breakdownText = (container) => container.querySelector('.dice-roll-breakdown').textContent;

describe('roll-line separation — total and d20 never fuse', () => {
    it.each([
        { label: 'staged HIT face', props: { rolls: [8], targetName: 'Goblin 1', targetAc: 15, hit: true }, chain: '17 d20 8 +9 (+9 to hit) → 17' },
        { label: 'MISS face', props: { rolls: [5], targetName: 'Goblin 1', targetAc: 19, hit: false }, chain: '14 d20 5 +9 (+9 to hit) → 14' },
    ])('$label: total and breakdown concatenate as one spaced equation, never a fused `17d20` token', ({ props, chain }) => {
        const { container } = renderAttack(props);
        // The spaced chain proves BOTH the equation tail and the space text
        // node between the total div and the breakdown div in one read.
        expect(container.textContent).toContain(chain);
        expect(container.textContent).not.toMatch(/\dd20/);
    });

    it('damage face: total, formula and damage-applied row stay space-separated — no `158d6` / `415` digit fusion', () => {
        const { container } = renderAttack({
            name: 'Fireball', type: 'damage', rolls: [6, 5, 4], formula: '8d6', total: 15, bonus: 0, bonusDetail: undefined,
            damageApplied: true, finalDamage: 15, targetName: 'Goblin 1',
        });
        expect(container.textContent).toContain('15 8d6: 6, 5, 4 15 damage applied');
        expect(container.textContent).not.toMatch(/\d{3,}/);
    });

    it.each([
        { label: 'd20-floor (Starry Form Dragon)', props: { name: 'Constitution', rolls: [4], bonus: 5, rollType: 'save', bonusDetail: undefined, starryDragonFloor: true }, breakdown: 'd20 4 +5' },
        { label: 'Homing Strikes fold', props: { bonus: 8, bonusDetail: undefined, homingStrikesBonus: 5, targetName: 'Goblin 1', targetAc: 18, hit: true }, breakdown: 'd20 8 +8' },
    ])('$label: shown dice + shown modifier do not sum to the total — no false equation appended', ({ props, breakdown }) => {
        const { container } = renderAttack(props);
        expect(breakdownText(container)).toBe(breakdown);
    });
});