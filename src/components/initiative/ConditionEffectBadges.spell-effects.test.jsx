// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Spell-effect badge lane for ConditionEffectBadges: the te-driven spell
// badges this file owns (taunting_step, compelled_duel, sanctuary, silenced,
// bane_penalty, ray_of_enfeeble_debuff, ray_of_enfeeble_half_damage
// (fixpass#1279 S251 F6 — the 2014 face), resistance_damage_reduction,
// bless_bonus, beacon_of_hope, otos_irresistible_dance) render their exact
// label + tooltip bytes in one golden coexistence render with an exact count
// (#744), the bane self/other polarity flip, displayLabel passthrough, the
// find+guard suppression, the Enfeeblement repeat-save raw dispatch (BOTH
// faces — the unmarked baseline the repeatSaveGate lane delegates here), and
// the Otto's edition-aware tooltip + escape-payload lanes (#952). Buff-driven
// faces (haste/barkskin) are proven to flow through the component-internal
// applyActiveBuffs mapping (compute guards stay falsy); the barkskin tooltip
// carries the edition-aware caster floor (B5-7/#952). Owned elsewhere, not
// repeated here: control-spell faces, click→escape-save callback shape, and
// the generic wrong-target exclusion — control-spells #823; first-wins
// dedupe / mixed-kind order — common #822; generic × removal dispatch and
// Taunted/haste/barkskin removal payloads — target-effect-removal /
// effect-removal #825; the gated repeat-save legs (markers/latch/refusal) —
// repeatSaveGate; registry-fallback generic badges — generic-registry-badge;
// isLocalhost remove-gating — auras #820; per-ability save faces —
// save-ability #829; empty state — base test.jsx. Dead storage.js mock
// deleted here (carried REC #823 — the component never imports storage.js);
// mocks trimmed to the two functions the component imports (#828 pattern).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';

// Trimmed to the two functions the component imports (#828); no storage.js
// mock (dead, REC #823).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

// Neutral base for this lane, built in the factory (hoisting-safe): every
// guard falsy, so each badge appears only when a test opts its own guard in.
// Counters are unnecessary — no accumulator spec fires with these fixtures.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({
        banePenalty: false,
        rayOfEnfeebleDamageReduction: false,
        resistanceDamageReduction: false,
        blessBonus: false,
        beaconOfHope: false,
        hasteActive: false,
        barkskinActive: false,
    })),
}));

const CREATURE_NAME = 'Alice';
const CAMPAIGN_NAME = 'test-campaign';

function laneGuardOverrides(guards) {
    return {
        banePenalty: false,
        rayOfEnfeebleDamageReduction: false,
        resistanceDamageReduction: false,
        blessBonus: false,
        beaconOfHope: false,
        hasteActive: false,
        barkskinActive: false,
        ...guards,
    };
}

// Determinism (#827): defaults re-armed before every test so no prior
// mockImplementation leaks across cases.
beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockImplementation(
        (name, key) => (name === CREATURE_NAME && key === 'activeBuffs' ? [] : null)
    );
    computeConditionEffects.mockImplementation(() => laneGuardOverrides({}));
});

function renderBadges({ targetEffects = [], buffs = [], guards = {}, ...props } = {}) {
    getRuntimeValue.mockImplementation(
        (name, key) => (name === CREATURE_NAME && key === 'activeBuffs' ? buffs : null)
    );
    computeConditionEffects.mockReturnValue(laneGuardOverrides(guards));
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

describe('ConditionEffectBadges - Spell Effect Badges', () => {
    it('renders the full spell-effect te lane in one coexistence render: exact count, labels, and tooltip bytes', () => {
        renderBadges({
            targetEffects: [
                { target: CREATURE_NAME, effect: 'taunting_step', source: 'Rogue' },
                { target: CREATURE_NAME, effect: 'compelled_duel', source: 'Paladin' },
                { target: CREATURE_NAME, effect: 'sanctuary', source: 'Cleric' },
                { target: CREATURE_NAME, effect: 'bane_penalty', source: 'Cleric' },
                { target: CREATURE_NAME, effect: 'ray_of_enfeeble_debuff', source: 'Wizard', dc: 17 },
                // fixpass#1279 (S251 F6): the 2014 face coexists beside the 2024
                // sibling — distinct label (dedupe-safe) + distinct rider copy.
                { target: CREATURE_NAME, effect: 'ray_of_enfeeble_half_damage', source: 'Wizard', dc: 17 },
                { target: CREATURE_NAME, effect: 'resistance_damage_reduction', source: 'Druid', chosenType: 'Fire' },
                { target: CREATURE_NAME, effect: 'bless_bonus', source: 'Cleric' },
                { target: CREATURE_NAME, effect: 'beacon_of_hope', source: 'Cleric' },
                { target: CREATURE_NAME, effect: 'silenced', source: 'Bard' },
            ],
            guards: {
                banePenalty: true,
                rayOfEnfeebleDamageReduction: true,
                resistanceDamageReduction: true,
                blessBonus: true,
                beaconOfHope: true,
            },
        });

        // Exact count (#744): one badge per te, no dedupe collisions in-lane
        // (fixpass#1279: the two RoE faces carry distinct labels — 10 badges).
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(10);

        // Distinct tooltip payload bytes per spec (#829 lesson: exact bytes,
        // never regex).
        expect(screen.getByTitle('Disadvantage on attack rolls vs creatures other than Rogue')).toBeInTheDocument();
        expect(screen.getByTitle('Disadvantage on attack rolls vs creatures other than Paladin (Concentration, up to 1 minute)')).toBeInTheDocument();
        expect(screen.getByTitle('Sanctuary from Cleric: Creatures targeting this creature with attack rolls or damaging spells must succeed on a WIS save or lose the attack/spell. Does not protect from areas of effect. Spell ends if the warded creature attacks, casts a spell, or deals damage.')).toBeInTheDocument();
        expect(screen.getByTitle('Bane from Cleric: -1d4 on attack rolls and saving throws')).toBeInTheDocument();
        expect(screen.getByTitle('Ray of Enfeeblement from Wizard: -1d8 to damage rolls, Disadvantage on STR checks. Click to reroll the CON save (DC 17); a success ends the spell.')).toBeInTheDocument();
        // fixpass#1279 (S251 F6): the 2014 face's exact tooltip bytes — the
        // book's half-damage rider copy, never the 2024 -1d8/Disadvantage text.
        expect(screen.getByTitle('Ray of Enfeeblement from Wizard: deals only half damage with weapon attacks that use Strength. Click to reroll the CON save (DC 17); a success ends the spell.')).toBeInTheDocument();
        expect(screen.getByTitle('Resistance from Druid: reduces Fire damage by 1d4 (once per turn)')).toBeInTheDocument();
        expect(screen.getByTitle('Bless from Cleric: +1d4 on attack rolls and saving throws')).toBeInTheDocument();
        expect(screen.getByTitle('Beacon of Hope from Cleric: Advantage on WIS saves, death saves, and maximized healing')).toBeInTheDocument();
        expect(screen.getByTitle('Silenced by Bard — Deafened, cannot cast spells with Verbal components')).toBeInTheDocument();
    });

    // find+guard suppression is pinned once here via bane; enfeeble/
    // resistance/bless/beacon share the identical find+guard spec shape in
    // BADGE_SPECS. generic-registry-badge delegates this face here (its
    // header: "stronger: two keys, zero badges").
    it('suppresses guarded spell badges when the compute guard is falsy despite the targetEffect', () => {
        renderBadges({
            targetEffects: [
                { target: CREATURE_NAME, effect: 'bane_penalty', source: 'Cleric' },
                { target: CREATURE_NAME, effect: 'bless_bonus', source: 'Cleric' },
            ],
        });
        expect(screen.queryByText('Bane')).not.toBeInTheDocument();
        expect(screen.queryByText('Bless')).not.toBeInTheDocument();
        expect(screen.queryByTestId('creature-badge')).not.toBeInTheDocument();
    });

    it.each([
        { source: CREATURE_NAME, cls: 'effect-buff' },
        { source: 'Cleric', cls: 'effect-debuff' },
    ])('renders Bane as $cls when the caster is $source', ({ source, cls }) => {
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'bane_penalty', source }],
            guards: { banePenalty: true },
        });
        expect(screen.getByTitle(`Bane from ${source}: -1d4 on attack rolls and saving throws`)).toHaveClass(cls);
    });

    it('passes a custom displayLabel through to the Bane badge label and tooltip', () => {
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'bane_penalty', source: 'Cleric', displayLabel: 'My Bane' }],
            guards: { banePenalty: true },
        });
        expect(screen.getByText('My Bane')).toBeInTheDocument();
        expect(screen.getByTitle('My Bane from Cleric: -1d4 on attack rolls and saving throws')).toBeInTheDocument();
    });

    // The unmarked raw-dispatch baseline the repeatSaveGate lane delegates
    // here (its header: "An UNMARKED save keeps its raw dispatch byte-identical
    // — the spell-effects test owns that face"). Both Enfeeblement faces
    // dispatch the CON repeat save with the te's own dc (#1279 F2: the book's
    // end-of-turn CON save ends the spell on success — shared semantics, the
    // new te key in the payload). The 2024 face rides its compute guard; the
    // 2014 face is find-only (flag-less fold — no guard arms it), so the cases
    // arm guards accordingly. Exact-payload pins, the #829 lesson.
    it.each([
        { effect: 'ray_of_enfeeble_debuff', label: 'Enfeeblement', guards: { rayOfEnfeebleDamageReduction: true } },
        { effect: 'ray_of_enfeeble_half_damage', label: 'Enfeeblement (Half Damage)', guards: {} },
    ])('clicking the $label badge dispatches the CON repeat save with the te dc', ({ effect, label, guards }) => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect, source: 'Wizard', dc: 17 }],
            guards,
            onRollConditionSave,
        });
        fireEvent.click(screen.getByText(label));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: effect, label, dc: 17, ability: 'con' });
    });

    // Buff-driven faces: guards stay falsy so the badges can only arrive via
    // the component's BUFF_EFFECT_HANDLERS mapping of activeBuffs.
    // B5-7: the barkskin tooltip speaks the CASTER's floor — 5e 16 / 2024 17
    // (the buff's sourceCharacter → the characters roster); the 2024 face is
    // pinned by the dedicated test below.
    it('maps haste and barkskin activeBuffs to their badges through applyActiveBuffs', () => {
        renderBadges({
            buffs: [
                { name: 'Haste', effect: 'haste' },
                { name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'Caster5e' },
            ],
            characters: [{ name: 'Caster5e', rules: '5e' }],
        });
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(2);
        expect(screen.getByText('Hasted')).toBeInTheDocument();
        expect(screen.getByText('Barkskin')).toBeInTheDocument();
        expect(screen.getByTitle('Haste: Speed doubled, +2 AC, Advantage on DEX saves, Extra action (Attack, Dash, Disengage, Hide, Use Object)')).toBeInTheDocument();
        expect(screen.getByTitle("Barkskin: AC can't be less than 16")).toBeInTheDocument();
    });

    it('the barkskin badge tooltip speaks the 2024 floor for a 2024 caster', () => {
        renderBadges({
            buffs: [{ name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'Caster2024' }],
            characters: [{ name: 'Caster2024', rules: '2024' }],
        });
        expect(screen.getByTitle("Barkskin: AC can't be less than 17")).toBeInTheDocument();
    });

    // #952 (owner ruling 4.2, 2026-12-21): the Otto's badge tooltip is
    // EDITION-AWARE on the CASTER's rules (te.source → the characters roster —
    // the barkskin C9 idiom above; is2024 canonical reader). Both 5e-path
    // cases share the one is2024-falsy branch: a rostered 5e caster and a
    // roster-miss caster (rules-absent defaults 5e). The 5e face grants NO
    // Charmed (ottosDanceHandler fix#37 book verify 2026-12-20); exact tooltip
    // bytes per the #829 lesson. The 2024 face (grants Charmed after the
    // initial WIS save — PHB'24 p.303) is the dedicated test below.
    it.each([
        // Rostered 5e caster.
        { source: 'Caster5e', characters: [{ name: 'Caster5e', rules: '5e' }], face: 'a rostered 5e caster' },
        // Roster miss — rules-absent defaults 5e (the is2024 reader's contract).
        { source: 'Mystery', face: 'a caster absent from the roster (rules-absent defaults 5e)' },
    ])("the Otto's badge tooltip claims no Charmed for $face", ({ source, characters }) => {
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source, dc: 15 }],
            characters,
        });
        expect(screen.getByTitle(`Otto's Irresistible Dance from ${source}: Speed 0, Disadvantage on Dexterity saving throws and attack rolls. Click to reroll the WIS save (DC 15); a success ends the spell.`)).toBeInTheDocument();
        // Strongest form: no Charmed claim ANYWHERE in the rendered lane.
        expect(screen.queryByTitle(/Charmed/)).not.toBeInTheDocument();
    });

    it('the Otto\'s badge tooltip claims Charmed for a 2024 caster', () => {
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Caster2024', dc: 15 }],
            characters: [{ name: 'Caster2024', rules: '2024' }],
        });
        expect(screen.getByTitle("Otto's Irresistible Dance from Caster2024: Charmed, Speed 0, Disadvantage on Dexterity saving throws and attack rolls. Click to reroll the WIS save (DC 15); a success ends the spell.")).toBeInTheDocument();
    });

    // #952 scope addition (owner ruling 4.1, 2026-12-21): the escape PAYLOAD
    // derives from the te's own conditions stamp — the ONE source the escape
    // text, the condition-removed rows (createRollConditionSaveHandler
    // teStampedConditions) and this onClick all read. The FIRST stamped
    // condition is the dispatch key: the 5e face stamps ['speed_zero'] ⇒ the
    // save dispatches against Speed 0 (never a false Charmed claim); the 2024
    // face stamps ['charmed','speed_zero'] ⇒ Charmed (byte-identical to the
    // pre-4.1 payload). The rendered-lane no-Charmed negatives live in the
    // tooltip cases above; the exact-payload pin below is the stronger form
    // for the dispatch lane. Exact-bytes pins, the #829 lesson, mirroring the
    // Enfeeblement click pin above.
    it.each([
        { source: 'Caster5e', rules: '5e', conditions: ['speed_zero'], save: { key: 'speed_zero', label: 'Speed 0', dc: 15, ability: 'wis' } },
        { source: 'Caster2024', rules: '2024', conditions: ['charmed', 'speed_zero'], save: { key: 'charmed', label: 'Charmed', dc: 15, ability: 'wis' } },
    ])('the Otto\'s badge escape payload dispatches the first stamped condition for a $rules-stamped te', ({ source, rules, conditions, save }) => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source, dc: 15, conditions }],
            characters: [{ name: source, rules }],
            onRollConditionSave,
        });
        fireEvent.click(screen.getByText("Otto's Irresistible Dance"));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, save);
    });

    it('the Otto\'s badge offers no escape click when the te carries no conditions stamp (honest refusal — tooltip + GM × still live)', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Mystery', dc: 15 }],
            onRollConditionSave,
        });
        expect(screen.getByText("Otto's Irresistible Dance")).toBeInTheDocument();
        fireEvent.click(screen.getByText("Otto's Irresistible Dance"));
        expect(onRollConditionSave).not.toHaveBeenCalled();
    });
});