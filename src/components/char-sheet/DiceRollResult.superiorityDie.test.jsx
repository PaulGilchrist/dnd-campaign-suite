// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:08:44
// DiceRollResult — superiority result row: the DOM-level Q12 parity seam.
//
// Seam ownership map:
//   - THIS file: the full DOM contract — clicking a maneuver dispatches the
//     maneuver object with NO client-side die face (evaluateAutoExpression is
//     never called, pinned here), the result row renders the canonical
//     executor's die size/face/total verbatim, and the offer is consumed;
//     and the refusal shape: a null executor result (no Superiority Dice)
//     lands no row and keeps the offer. The "client never rolls" guarantee at
//     the Math.random level is structural — a bare Math.random spy is NOT
//     assertable here (React's dev scheduler jitters task priority with
//     Math.random during the first async act flush, the documented
//     AOEConditionModal.integration.test.jsx phenomenon); the evaluate-spy +
//     dispatch-payload pins live here and in DiceRollResult.handlers.test.js.
//   - handleSuperiorityManeuver unit pins (inert-without-callback guard,
//     dispatch payload, result mapping, null refusal at the setter level):
//     DiceRollResult.handlers.test.js.
//   - Callback rejection (console.error, no row, offer kept):
//     DiceRollResult.toggles.test.jsx.
//   - Maneuver-list → offer-button rendering (names, empty/null lists):
//     DiceRollResult.interactive.test.jsx.
//   - The level→die-size table and the roll/spend math live in the canonical
//     executor lane (combatSuperiorityUtils.test.js + the CharSheet.handlers
//     suites) — never re-implemented client-side (Q12 full parity, owner
//     ruling 2026-12-19), so ONE verbatim-row case pins this seam's entire
//     rendering contract; the retired pre-Q12 client-side die-size-selection
//     seam (evaluate-AutoExpression + Math.random face) is GONE.
import { render, screen, fireEvent, act } from '@testing-library/react';
import DiceRollResult from './DiceRollResult.jsx';
import * as automationExpressions from '../../services/combat/automation/automationExpressions.js';

const normalize = (text) => text.replace(/\s+/g, ' ').trim();

function renderManeuverPopup(maneuver, onSuperiorityManeuver) {
    return render(
        <DiceRollResult
            name="Intimidation"
            type="d20"
            rolls={[14]}
            bonus={3}
            rollType="skill"
            availableSuperiorityManeuvers={[maneuver]}
            playerStats={{ level: 3 }}
            onSuperiorityManeuver={onSuperiorityManeuver}
        />
    );
}

describe('DiceRollResult — superiority result row from the canonical executor', () => {
    let evaluateSpy;
    let consoleSpy;

    beforeEach(() => {
        evaluateSpy = vi.spyOn(automationExpressions, 'evaluateAutoExpression');
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        evaluateSpy.mockRestore();
        consoleSpy.mockRestore();
    });

    it('click dispatches the maneuver object, renders the executor\'s roll verbatim, and consumes the offer', async () => {
        const onSuperiorityManeuver = vi.fn().mockResolvedValue({
            maneuverName: 'Commanding Presence',
            dieValue: 7,
            superiorityDieSize: 12,
            newTotal: 24,
        });
        const { container } = renderManeuverPopup(
            { name: 'Commanding Presence', dieExpression: 'superiority_die' },
            onSuperiorityManeuver,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Commanding Presence/ }));
        });

        // Q12: the client never evaluates the die expression — the die size +
        // face arrive from the canonical executor's roll (the "no client roll"
        // half is the dispatch-payload pin in DiceRollResult.handlers.test.js).
        expect(evaluateSpy).not.toHaveBeenCalled();
        expect(onSuperiorityManeuver).toHaveBeenCalledWith({ name: 'Commanding Presence', dieExpression: 'superiority_die' });
        expect(normalize(container.querySelector('.dice-roll-reroll-result').textContent)).toBe('Commanding Presence: d12 7 → 24 (+7)');
        expect(screen.queryByRole('button', { name: /Commanding Presence/ })).not.toBeInTheDocument();
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('a null executor result (no Superiority Dice) lands no row and keeps the maneuver offered', async () => {
        const onSuperiorityManeuver = vi.fn().mockResolvedValue(null);
        const { container } = renderManeuverPopup(
            { name: 'Commanding Presence', dieExpression: 'superiority_die' },
            onSuperiorityManeuver,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Commanding Presence/ }));
        });

        expect(onSuperiorityManeuver).toHaveBeenCalledWith({ name: 'Commanding Presence', dieExpression: 'superiority_die' });
        expect(container.querySelector('.dice-roll-reroll-result')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Commanding Presence/ })).toBeInTheDocument();
        expect(consoleSpy).not.toHaveBeenCalled();
    });
});
