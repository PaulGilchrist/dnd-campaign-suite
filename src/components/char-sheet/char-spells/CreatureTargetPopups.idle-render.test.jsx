// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-30
/**
 * CreatureTargetPopups — ASLAN-1 idle-render regression (filed 2026-11-30
 * bug-creaturetargetpopups-animal-shapes-idle-console-error).
 *
 * The Animal Shapes renderer used to compute its `description` EAGERLY in the
 * factory (`animalShapesPopupDescription(h.flowAnimalShapes?.spell)`), before
 * renderCreaturePopup's `if (!spec.guard) return null` gate. Every character-
 * sheet render with NO Animal Shapes flow armed therefore called
 * animalShapesPopupDescription(undefined) and false-fired the loud data-hole
 * console.error with {spellName: undefined, duration: undefined} — drowning
 * the shared ASLAN-1 error channel in guaranteed false alarms.
 *
 * The lock: description is LAZY (function-of-guard, same pattern as
 * targets/maxTargets), so the loud refusal fires ONLY when a genuinely armed
 * flow carries a cast row with no authored string duration.
 */
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CreatureTargetPopups from './CreatureTargetPopups.jsx';

vi.mock('../modals/shared/CreatureSelectionModal.jsx', () => ({
    default: function CreatureSelectionModalStub({ title, description }) {
        return <div data-testid="creature-modal" data-title={title}>{description}</div>;
    },
}));
vi.mock('../modals/PolymorphSelectionModal.jsx', () => ({ default: () => null }));
vi.mock('../modals/TruePolymorphPathModal.jsx', () => ({ default: () => null }));
vi.mock('../../../services/automation/handlers/spells/shapechangeService.js', () => ({
    confirmShapechangeTransform: vi.fn(),
}));
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
    prepareSpellCast: vi.fn(),
    isFreeCastAuthorized: vi.fn(() => false),
}));
vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

const ASLAN_1_MESSAGE = '[CreatureTargetPopups] Animal Shapes cast row carries no authored string duration — dropping the duration copy (ASLAN-1: never a fabricated fallback)';

const baseProps = () => ({
    playerStats: { name: 'TestCaster', level: 9 },
    campaignName: 'test-campaign',
});

describe('CreatureTargetPopups — Animal Shapes description is lazy (no idle-fire of the ASLAN-1 data-hole error)', () => {
    let errSpy;
    beforeEach(() => {
        errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        errSpy.mockRestore();
    });

    it('idle sheet render (no Animal Shapes flow armed): ZERO console.error, no popup', () => {
        const { queryByTestId } = render(<CreatureTargetPopups {...baseProps()} flowAnimalShapes={null} />);
        expect(errSpy).not.toHaveBeenCalled();
        expect(queryByTestId('creature-modal')).toBeNull();
    });

    it('armed flow with a genuinely bad cast row (no duration byte): the loud refusal still fires exactly once with the real spellName', () => {
        const flow = {
            creatureTargets: [],
            spell: { name: 'Animal Shapes' },
        };
        const { getByTestId } = render(
            <CreatureTargetPopups {...baseProps()} flowAnimalShapes={flow} />
        );
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(ASLAN_1_MESSAGE, expect.objectContaining({ spellName: 'Animal Shapes' }));
        // Fallthrough copy still renders without the duration sentence.
        const modal = getByTestId('creature-modal');
        expect(modal.textContent).toContain('Choose any number of willing creatures');
        expect(modal.textContent).not.toMatch(/hours|Concentration/i);
    });

    it('armed flow with a good 5e cast row: duration copy renders, zero console.error', () => {
        const flow = {
            creatureTargets: [],
            spell: { name: 'Animal Shapes', concentration: true, duration: 'Up to 24 hours' },
        };
        const { getByTestId } = render(
            <CreatureTargetPopups {...baseProps()} flowAnimalShapes={flow} />
        );
        expect(errSpy).not.toHaveBeenCalled();
        expect(getByTestId('creature-modal').textContent).toContain('Concentration, up to 24 hours.');
    });
});
