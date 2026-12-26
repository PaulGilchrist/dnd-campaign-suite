// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CelestialResilienceModal — thin prop-binding wrapper over shared/CreatureSelectionModal.jsx.
//
// Lane split (verified against sibling headers 2026-12-25):
//   - shared/CreatureSelectionModal.test.jsx (component-seam lane) owns the picker
//     INTERNALS stronger than any re-pin here could: row toggle/highlight/Confirm
//     count, maxTargets cap semantics, the rowAriaLabel/HP-affordance law, and
//     overlay/distance lookup gating on campaignName/attackerName (no
//     campaignName ⇒ lookups never fire — CreatureSelectionModal.jsx:489). This
//     wrapper passes no campaignName, so no map-service mock is needed here.
//   - CharSpecialActions.modalsInline.test.jsx owns the HOST-side dispatch and the
//     confirm-path addEntry/setTempHp writes; its Celestial Resilience cases pin
//     CharSpecialActionsModals.jsx's own inline DIRECT picker mount (interpolated
//     copy) behind a picker mock — it never renders this wrapper.
//   - ShortRestModal.celestialResilience.test.jsx / LongRestButton lanes own their
//     direct CreatureSelectionModal mounts (picker stubbed) and delegate the
//     cap/disabled contract to this file + the seam lane.
//   - CharActionModals.* lanes mock this wrapper (host prop wiring only).
// This file is the ONLY lane rendering the real wrapper over the real picker. It
// owns the wrapper's open-props contract and callback bindings: hardcoded
// title/confirm copy, maxTargets-interpolated description + fa-shield-heart
// icons (typo regression pin, bug-shortrest-celestial-icon-typo), self/ally
// temp-HP note interpolation, and creatureTargets/maxTargets/onConfirm/onSkip
// passthrough.
//
// Source coupling (fixpass#591, 2026-12-18): the description interpolates
// maxTargets — the inline-mount sibling idiom CharSpecialActionsModals.jsx:394 —
// per the fix#158/fix#164 "number from data" coupling law. The former hardcoded
// "up to 5" copy is covered by the maxTargets test below: it renders
// maxTargets: 2 and asserts the "up to 2" copy, so reverting to a hardcoded
// count goes RED.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import CelestialResilienceModal from './CelestialResilienceModal.jsx';

// ── Fixtures ──

const TARGETS = [
    { name: 'Ally1', type: 'player', currentHp: 20, maxHp: 30 },
    { name: 'Ally2', type: 'player', currentHp: 15, maxHp: 25 },
    { name: 'Ally3', type: 'npc', currentHp: 50, maxHp: 50 },
];

// Fresh callbacks per call — tests assert on the props object they pass in.
function makeProps(overrides) {
    return {
        creatureTargets: TARGETS,
        allyTempHp: 3,
        selfTempHp: 7,
        maxTargets: 5,
        onConfirm: vi.fn(),
        onSkip: vi.fn(),
        ...(overrides || {}),
    };
}

// Row matchers use a NAME-PREFIX regex only: the seam's rowAriaLabel law (HP
// segments ride the accessible name) is owned by the component-seam lane, not
// here — this lane must survive a re-format of that law.
const checkbox = (name) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) });
const confirmBtn = (count) => screen.getByRole('button', { name: `Grant Resilience (${count})` });

// ── Tests ──

describe('CelestialResilienceModal', () => {
    it('opens with the full prop face: copy, note, shield-heart icons, disabled confirm, Skip, target rows', () => {
        const { container } = render(<CelestialResilienceModal {...makeProps()} />);
        expect(screen.getByText('Celestial Resilience')).toBeInTheDocument();
        expect(screen.getByText(
            'Choose up to 5 allies to gain temporary hit points from your Celestial Resilience.'
        )).toBeInTheDocument();
        expect(screen.getByText(
            'You gain 7 temporary hit points. Each selected ally gains 3 temporary hit points.'
        )).toBeInTheDocument();
        // Typo regression pin (bug-shortrest-celestial-icon-typo): FA6 has no
        // `fa-shield-hart` glyph. Both wrapper literals (icon + confirmIcon) must
        // be `fa-shield-heart` — a typo at either site drops the count below 2
        // (header <i> + confirm-button <i> are the only shield-heart faces).
        expect(container.querySelectorAll('.fa-shield-heart')).toHaveLength(2);
        expect(confirmBtn(0)).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
        // creatureTargets → targets binding: every candidate row renders.
        expect(checkbox('Ally1')).toBeInTheDocument();
        expect(checkbox('Ally2')).toBeInTheDocument();
        expect(checkbox('Ally3')).toBeInTheDocument();
    });

    it('binds maxTargets and onConfirm: caps the third row, tracks the description copy, emits the selection once, never onSkip', () => {
        const props = makeProps({ maxTargets: 2 });
        render(<CelestialResilienceModal {...props} />);
        // "number from data" coupling (fix#158/fix#164; the inline-mount sibling
        // idiom CharSpecialActionsModals.jsx:394): the description interpolates
        // the maxTargets prop. Mutant-discriminating — a hardcoded count renders
        // "up to 5" and this exact-string query goes RED.
        expect(screen.getByText(
            'Choose up to 2 allies to gain temporary hit points from your Celestial Resilience.'
        )).toBeInTheDocument();
        fireEvent.click(checkbox('Ally1'));
        fireEvent.click(checkbox('Ally2'));
        // maxTargets passthrough binding: at cap the unselected row is disabled.
        expect(checkbox('Ally3')).toBeDisabled();
        fireEvent.click(confirmBtn(2));
        expect(props.onConfirm).toHaveBeenCalledTimes(1);
        expect(props.onConfirm).toHaveBeenCalledWith(['Ally1', 'Ally2']);
        expect(props.onSkip).not.toHaveBeenCalled();
    });

    it('routes Skip to onSkip once even with a selection made, never onConfirm', () => {
        const props = makeProps();
        render(<CelestialResilienceModal {...props} />);
        fireEvent.click(checkbox('Ally1'));
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
        expect(props.onSkip).toHaveBeenCalledTimes(1);
        expect(props.onConfirm).not.toHaveBeenCalled();
    });
});
