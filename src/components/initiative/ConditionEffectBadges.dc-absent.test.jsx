// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: ConditionEffectBadges.dc-absent — F18 Class A no-fallback fleet sweep.
// Locks the honest absent-DC contract for the te-row save-reroll badge family
// (Enfeeblement / Enfeeblement (Half Damage) / Otto's / Tasha's / Confusion):
// a te row WITHOUT a dc renders NO DC claim anywhere in the lane, dispatches
// NO save, and discloses loudly — console.error naming the builder + te key,
// exactly once per face. The display-side `|| 0` default this family once
// carried fabricated a false "DC 0" tooltip claim (no rules-honest 0 exists
// for a caster-derived spell DC) and a DC-0 save is a guaranteed auto-success:
// the conditions-lane bug the owner closed with the 2026-11-09 "no DC, no
// roll" click gate, pinned in the sibling CreatureCard.noDcBadgeClick.test.jsx.
//
// Lane ownership (do not re-pin here):
// - PRESENT-dc copy + dispatch: spell-effects.test.jsx (both Enfeeblement
//   faces; Otto's #952 edition-aware copy INCLUDING the rostered-5e
//   no-Charmed falsifier), control-spells.test.jsx (Tasha's/Confusion/Maze
//   dc-present dispatch + the dc-25 row-overrides-the-floor case).
// - Confused eager-capture payload + the Forcecage inert face: auras.test.jsx.
// - Protection from Poison's inert face + dc-present falsifier + edition-
//   aware copy: THIS file's #1025 describe (auras.test.jsx delegates it here).
//
// Maze is the family's RATIFIED exception (owner ruling 1.5 ratify-stay):
// its escape check is a BOOK-AUTHORED DC 20 (public/data/spells.json: "it
// makes a DC 20 Intelligence check"; the registry description agrees), so the
// dc-less maze te keeps the rules-honest `|| 20` floor and fires NO error —
// this file is the SOLE owner of that fallback (control-spells.test.jsx
// delegates it here).
//
// fixpass #1025 (adjudication cluster #19, book-first 2026-12-21): the
// Protection from Poison face LEFT this family — the spell imposes NO saving
// throw in either edition (PHB'14 p.270 / PHB'24 p.310; D&D Beyond
// "Attack/Save: None" ×2), so its former poisoned-CON-reroll affordance is
// retired and the badge is click-inert. Its dc-less te row is the book's
// honest shape (the registry declares fields:['source'] — no dc), NOT a
// defect face: the dedicated #1025 describe below pins the re-authored badge.
// The #968 gate itself is untouched — the five save-reroll faces above keep
// riding it.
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

// The fabrication faces' dc-less fixtures — each source carries the te
// key the console.error must name beside the builder name. (Protection from
// Poison was here until #1025 retired its save-reroll affordance — it is no
// longer a dc-gated face; its pin lives in the dedicated describe below.)
const DC_LESS_FACES = [
    {
        name: 'Enfeeblement',
        te: { target: CREATURE_NAME, effect: 'ray_of_enfeeble_debuff', source: 'Wizard' },
        guards: { rayOfEnfeebleDamageReduction: true },
        expectedTitle: 'Ray of Enfeeblement from Wizard: -1d8 to damage rolls, Disadvantage on STR checks.',
        builder: 'buildEnfeebleBadge',
    },
    {
        // fixpass#1279 (S251 F6): the 2014 half-damage face joins the #968
        // gate family — its te carries the book's end-of-turn save dc when the
        // handler stamps it; a dc-less row (GM-added) gets the same honest
        // absent-DC contract. Find-only spec: no compute guard.
        name: 'Enfeeblement (Half Damage)',
        te: { target: CREATURE_NAME, effect: 'ray_of_enfeeble_half_damage', source: 'Wizard' },
        guards: {},
        expectedTitle: 'Ray of Enfeeblement from Wizard: deals only half damage with weapon attacks that use Strength.',
        builder: 'buildEnfeebleHalfDamageBadge',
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

// Shared harness for the whole file: fresh mocks + a console.error spy per
// test — the F18 lane asserts BOTH the loud error and its exact count, and
// the #1025 lane asserts the ABSENCE of error noise.
let errorSpy;

beforeEach(() => {
    vi.clearAllMocks();
    computeConditionEffects.mockReturnValue({});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    errorSpy.mockRestore();
});

describe('ConditionEffectBadges - absent te dc: no fabricated DC claim, no save offer (F18)', () => {
    it.each(DC_LESS_FACES)('$name: a dc-less te renders the inert span badge with no DC claim, no reroll offer, and exactly one loud builder+key error', ({ name, te, guards, expectedTitle, builder }) => {
        computeConditionEffects.mockReturnValue(guards);
        const onRollConditionSave = vi.fn();
        renderWithTargetEffect(te, { onRollConditionSave });

        // The badge renders (the effect still stands) — as the INERT span
        // face, never the clickable button. getByText's uniqueness also pins
        // that the row yields exactly ONE badge (no generic-fallback twin).
        const badge = screen.getByText(name, { selector: 'span.creature-badge' });
        expect(screen.queryByText(name, { selector: 'button.creature-badge' })).not.toBeInTheDocument();

        // No DC claim ANYWHERE in the tooltip — the exact bytes ARE the pin
        // (the fabricated "DC 0" reroll-claim form cannot equal them).
        expect(badge.getAttribute('title')).toBe(expectedTitle);

        // The row is disclosed loudly EXACTLY ONCE — builder name + te key
        // in the error (Class A no-fallback contract: loud, not noisy).
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(builder));
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(te.effect));

        // No DC, no roll: the click dispatches nothing (the DC-0 auto-success
        // lane stays dead).
        fireEvent.click(badge);
        expect(onRollConditionSave).not.toHaveBeenCalled();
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
});

// #1025 re-authoring detail: the badge's copy is EDITION-AWARE per the #952
// Otto's-badge precedent — the CASTER's rules field through the canonical
// is2024 reader (rules-absent defaults 5e); the book-verified wording per
// edition lives in the PFP_*_TITLE constants below.
const PFP_5E_TITLE = 'Protection from Poison from Cleric: Neutralizes the poison afflicting it. Advantage on saving throws against being poisoned. Resistance to poison damage. Duration 1 hour, no concentration.';
const PFP_2024_TITLE = 'Protection from Poison from Cleric: Ends the Poisoned condition. Advantage on saving throws to avoid or end the Poisoned condition. Resistance to Poison damage. Duration 1 hour, no concentration.';

describe('ConditionEffectBadges - Protection from Poison: the book-true informational badge (#1025, cluster #19)', () => {
    // The spell imposes NO saving throw in EITHER edition, so the badge NEVER
    // offers a reroll — with a dc present OR absent (the affordance is
    // RETIRED, not dc-gated). ONE parameterized pin covers both fixture
    // shapes; the dc-13 row is the mutant kill — a regression re-adding a
    // dc-gated poisoned-reroll offer would dispatch dc 13 from that very row.
    it.each([
        { shape: 'dc-less (the handler canonical shape)', te: { target: CREATURE_NAME, effect: 'protection_from_poison', source: 'Cleric' } },
        { shape: 'dc-present (dc 13)', te: { target: CREATURE_NAME, effect: 'protection_from_poison', source: 'Cleric', dc: 13 } },
    ])('a $shape te renders the 5e-default benefit badge: inert span, exact book-true copy, no DC claim, no dispatch, and NO error', ({ te }) => {
        const onRollConditionSave = vi.fn();
        renderWithTargetEffect(te, { onRollConditionSave });

        // The badge renders (the ward still stands) — as the INERT span face,
        // never the clickable button (the retired reroll affordance stays dead).
        const badge = screen.getByText('Protection from Poison', { selector: 'span.creature-badge' });
        expect(screen.queryByText('Protection from Poison', { selector: 'button.creature-badge' })).not.toBeInTheDocument();

        // Exact book-true copy is the pin — no DC claim can equal it.
        expect(badge.getAttribute('title')).toBe(PFP_5E_TITLE);

        fireEvent.click(badge);
        expect(onRollConditionSave).not.toHaveBeenCalled();
        // The badge is not a defect face in EITHER shape (the spell imposes
        // no save): zero error noise.
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('the copy is EDITION-AWARE: a 2024 caster reads the PHB 2024 wording (p.310), never the 5e phrase', () => {
        renderWithTargetEffect(
            { target: CREATURE_NAME, effect: 'protection_from_poison', source: 'Cleric' },
            { characters: [{ name: 'Cleric', rules: '2024' }], onRollConditionSave: vi.fn() }
        );
        const badge = screen.getByText('Protection from Poison');
        // The exact-bytes pin IS the falsifier: the 5e "against being
        // poisoned" phrase cannot leak into the 2024 face.
        expect(badge.getAttribute('title')).toBe(PFP_2024_TITLE);
    });
});