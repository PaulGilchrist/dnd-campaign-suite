// @maintained-by-ai 2026-12-21
// LANE: ConditionEffectBadges.dc-absent — F18 Class A no-fallback fleet sweep.
// Locks the honest absent-DC contract for the te-row save-reroll badge family
// (Enfeeblement / Protection from Poison / Otto's / Tasha's / Confusion): a te
// row WITHOUT a dc renders NO DC claim anywhere in the lane (the display-side
// `|| 0` default fabricated a false "DC 0" tooltip claim — no rules-honest 0
// exists for a caster-derived spell DC — and dispatched a DC-0 save, a
// guaranteed auto-success: the conditions-lane bug the owner closed with the
// 2026-11-09 "no DC, no roll" click gate, pinned in the sibling
// CreatureCard.noDcBadgeClick.test.jsx), and offers NO save-reroll affordance,
// with a loud console.error (builder name + te key). The PRESENT-dc
// byte-unchanged copy is pinned by the existing owners and NOT repeated here:
// spell-effects.test.jsx (Enfeeblement/Otto's), control-spells.test.jsx
// (Tasha's/Confusion), auras.test.jsx (Poison eager-capture payloads).
// Maze is the family's RATIFIED exception (owner ruling 1.5 ratify-stay):
// its escape check is a BOOK-AUTHORED DC 20 (public/data/spells.json: "it
// makes a DC 20 Intelligence check"; the registry description agrees), so the
// dc-less maze te keeps the rules-honest `|| 20` floor and fires NO error.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';

// Trimmed to the two functions the component imports (#828 pattern, as
// spell-effects.test.jsx).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({})),
}));

const CREATURE_NAME = 'Alice';
const CAMPAIGN_NAME = 'test-campaign';

function renderWithTargetEffect(targetEffect, props = {}) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === CREATURE_NAME && key === 'activeBuffs') return [];
        return null;
    });
    const targetEffects = Array.isArray(targetEffect) ? targetEffect : targetEffect ? [targetEffect] : [];
    return render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={targetEffects}
            creatureName={CREATURE_NAME}
            campaignName={CAMPAIGN_NAME}
            isLocalhost={true}
            {...props}
        />
    );
}

// The five fabrication faces' dc-less fixtures — each source carries the te
// key the console.error must name beside the builder name.
const DC_LESS_FACES = [
    {
        name: 'Enfeeblement',
        te: { target: CREATURE_NAME, effect: 'ray_of_enfeeble_debuff', source: 'Wizard' },
        guards: { rayOfEnfeebleDamageReduction: true },
        expectedTitle: 'Ray of Enfeeblement from Wizard: -1d8 to damage rolls, Disadvantage on STR checks.',
        builder: 'buildEnfeebleBadge',
    },
    {
        name: 'Protection from Poison',
        te: { target: CREATURE_NAME, effect: 'protection_from_poison', source: 'Cleric' },
        guards: {},
        // The poison tooltip carries NO DC claim in either branch — byte-
        // identical whether or not the te carries a dc; only the click lane
        // was dc-gated.
        expectedTitle: 'Protection from Poison from Cleric: Resistance to poison damage. Advantage on saving throws against being poisoned. Concentration',
        builder: 'buildProtectionFromPoisonBadge',
    },
    {
        name: "Otto's Irresistible Dance",
        te: { target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Caster5e', conditions: ['speed_zero'] },
        guards: {},
        expectedTitle: "Otto's Irresistible Dance from Caster5e: Speed 0, Disadvantage on Dexterity saving throws and attack rolls.",
        builder: 'buildOttoDanceBadge',
    },
    {
        name: "Tasha's Hideous Laughter",
        te: { target: CREATURE_NAME, effect: 'tashas_hideous_laughter', source: 'Wizard' },
        guards: {},
        expectedTitle: "Tasha's Hideous Laughter from Wizard: Prone and Incapacitated.",
        builder: 'buildTashasLaughterBadge',
    },
    {
        name: 'Confused',
        te: { target: CREATURE_NAME, effect: 'confusion', source: 'Wizard' },
        guards: {},
        expectedTitle: "Confused by Wizard: Incapacitated and Speed 0 (owner ruling 4.3 — a confused creature is NOT Charmed). The GM adjudicates behavior each turn (at start of turn roll 1d10: 1=move random direction; 2-6=does nothing; 7-8=Attack action vs random creature within reach; 9-10=chooses behavior). End of turn, repeats WIS save; success ends the spell.",
        builder: 'buildConfusionBadge',
    },
];

describe('ConditionEffectBadges - absent te dc: no fabricated DC claim, no save offer (F18)', () => {
    let errorSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        computeConditionEffects.mockReturnValue({});
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        errorSpy.mockRestore();
    });

    it.each(DC_LESS_FACES)('$name: a dc-less te renders the inert span badge with no DC claim, no reroll offer, and a loud builder+key error', ({ name, te, guards, expectedTitle, builder }) => {
        computeConditionEffects.mockReturnValue(guards);
        const onRollConditionSave = vi.fn();
        renderWithTargetEffect(te, { onRollConditionSave });

        // The badge renders (the effect still stands) — as the INERT span
        // face, never the clickable button.
        const badge = screen.getByText(name, { selector: 'span.creature-badge' });
        expect(screen.queryByText(name, { selector: 'button.creature-badge' })).not.toBeInTheDocument();

        // No DC claim ANYWHERE in the tooltip — exact bytes AND the #952
        // falsifier form (the title must not match /DC/ at all).
        const title = badge.getAttribute('title');
        expect(title).toBe(expectedTitle);
        expect(title).not.toMatch(/DC/);

        // No DC, no roll: the click dispatches nothing (the DC-0 auto-success
        // lane stays dead), and the row is disclosed loudly — builder name +
        // te key in the error.
        fireEvent.click(badge);
        expect(onRollConditionSave).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(builder));
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(te.effect));
    });

    it("Otto's dc-less face keeps the #952 Charmed-null falsifier: no Charmed claim anywhere in the rendered lane", () => {
        const onRollConditionSave = vi.fn();
        renderWithTargetEffect(
            { target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Caster5e', conditions: ['speed_zero'] },
            { characters: [{ name: 'Caster5e', rules: '5e' }], onRollConditionSave }
        );
        expect(screen.queryByTitle(/Charmed/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Charmed/)).not.toBeInTheDocument();
    });

    it('Maze ratification (ruling 1.5 ratify-stay): the dc-less maze te keeps the BOOK-AUTHORED DC 20 floor, dispatches it, and fires NO error', () => {
        const onRollConditionSave = vi.fn();
        renderWithTargetEffect({ target: CREATURE_NAME, effect: 'maze', source: 'Wizard' }, { onRollConditionSave });

        // The Maze escape check is a fixed book DC (public/data/spells.json:
        // "it makes a DC 20 Intelligence check") — NOT a fabricated default.
        const badge = screen.getByText('Mazed');
        expect(badge.getAttribute('title')).toBe("Mazed by Wizard: Incapacitated in a labyrinthine demiplane. No one can attack or be attacked. On its turn the creature can use its action to Study — a DC 20 INT (Investigation) check — to try to escape; the maze also ends when the caster's concentration ends or the 10-minute duration expires. Click to take that check.");

        fireEvent.click(badge);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'incapacitated', label: 'Incapacitated', dc: 20, ability: 'int' });
        // The rules-honest floor is not a defect face: zero error noise.
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('coexistence: all five dc-less faces together claim no DC anywhere, dispatch nothing, and each errors exactly once', () => {
        computeConditionEffects.mockReturnValue({ rayOfEnfeebleDamageReduction: true });
        const onRollConditionSave = vi.fn();
        renderWithTargetEffect(DC_LESS_FACES.map(f => f.te), {
            characters: [{ name: 'Caster5e', rules: '5e' }],
            onRollConditionSave,
        });

        expect(screen.getAllByTestId('creature-badge')).toHaveLength(DC_LESS_FACES.length);
        // Strongest form: no "DC 0" claim in any rendered text, and no DC
        // claim in any of the five tooltips.
        expect(screen.queryAllByText(/DC 0/)).toHaveLength(0);
        for (const face of DC_LESS_FACES) {
            expect(screen.getByTitle(face.expectedTitle).getAttribute('title')).not.toMatch(/DC/);
        }
        for (const face of DC_LESS_FACES) {
            fireEvent.click(screen.getByText(face.name, { selector: 'span.creature-badge' }));
        }
        expect(onRollConditionSave).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledTimes(DC_LESS_FACES.length);
    });
});