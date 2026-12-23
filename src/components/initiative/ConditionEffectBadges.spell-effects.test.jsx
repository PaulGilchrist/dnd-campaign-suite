// @maintained-by-ai 2026-10-19
// Spell-effect badge lane for ConditionEffectBadges: the te-driven spell
// badges this file owns (taunting_step, compelled_duel, sanctuary, silenced,
// bane_penalty, ray_of_enfeeble_debuff, ray_of_enfeeble_half_damage
// (fixpass#1279 S251 F6 — the 2014 face), resistance_damage_reduction,
// bless_bonus, beacon_of_hope, otos_irresistible_dance) render their exact
// label + tooltip bytes in one golden coexistence render with an exact count
// (#744), the bane self/other polarity flip, displayLabel passthrough, and
// the find+guard suppression. Buff-driven faces (haste/barkskin) are proven
// to flow through the component-internal applyActiveBuffs mapping (compute
// guards stay falsy). The Otto's tooltip carries the #952 edition-aware cast
// (caster rules via the characters roster — the barkskin C9 idiom).
// Owned elsewhere, not repeated here: control-spell faces, click→escape-save
// callback shape, and the generic wrong-target exclusion — control-spells
// #823; first-wins dedupe / mixed-kind order — common #822; generic ×
// removal dispatch and Taunted/haste/barkskin removal payloads —
// target-effect-removal / effect-removal #825; isLocalhost remove-gating —
// auras #820; per-ability save faces — save-ability #829; empty state —
// base test.jsx. Dead storage.js mock deleted here (carried REC #823 — the
// component never imports storage.js); mocks trimmed to the two functions
// the component imports (#828 pattern).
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

    // find+guard suppression is pinned once here via bane; enfeeble/resistance/
    // bless/beacon share the identical guard shape (jsx:346-379).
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

    it('rolls the CON repeat save with the te dc when the Enfeeblement badge is clicked', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ray_of_enfeeble_debuff', source: 'Wizard', dc: 17 }],
            guards: { rayOfEnfeebleDamageReduction: true },
            onRollConditionSave,
        });
        fireEvent.click(screen.getByText('Enfeeblement'));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'ray_of_enfeeble_debuff', label: 'Enfeeblement', dc: 17, ability: 'con' });
    });

    // fixpass#1279 (S251 F6): the 2014 face's repeat-save dispatch — the SAME
    // shape as the 2024 pin above (the book's end-of-turn CON save ends the
    // spell on success — shared semantics, #1279 F2), the new te key in the
    // payload. Find-only spec: no compute guard arms it (the te is flag-less).
    it('rolls the CON repeat save with the te dc when the Enfeeblement (Half Damage) badge is clicked', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ray_of_enfeeble_half_damage', source: 'Wizard', dc: 17 }],
            onRollConditionSave,
        });
        fireEvent.click(screen.getByText('Enfeeblement (Half Damage)'));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'ray_of_enfeeble_half_damage', label: 'Enfeeblement (Half Damage)', dc: 17, ability: 'con' });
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
        expect(screen.getByTitle('Barkskin: AC set to 16')).toBeInTheDocument();
    });

    it('the barkskin badge tooltip speaks the 2024 floor for a 2024 caster', () => {
        renderBadges({
            buffs: [{ name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'Caster2024' }],
            characters: [{ name: 'Caster2024', rules: '2024' }],
        });
        expect(screen.getByTitle('Barkskin: AC set to 17')).toBeInTheDocument();
    });

    // #952 (owner ruling 4.2, 2026-12-21): the Otto's badge tooltip is
    // EDITION-AWARE on the CASTER's rules (te.source → the characters roster —
    // the barkskin C9 idiom above; is2024 canonical reader). The 5e face
    // grants NO Charmed (ottosDanceHandler fix#37 book verify 2026-12-20);
    // the 2024 face grants Charmed after the initial WIS save. Exact tooltip
    // bytes per edition, matching the barkskin pair's fixture shape.
    it('the Otto\'s badge tooltip claims no Charmed for a 5e caster', () => {
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Caster5e', dc: 15 }],
            characters: [{ name: 'Caster5e', rules: '5e' }],
        });
        expect(screen.getByTitle("Otto's Irresistible Dance from Caster5e: Speed 0, Disadvantage on Dexterity saving throws and attack rolls. Click to reroll the WIS save (DC 15); a success ends the spell.")).toBeInTheDocument();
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

    it('the Otto\'s badge tooltip keeps the 5e copy when the caster is not on the roster (rules-absent defaults 5e)', () => {
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Mystery', dc: 15 }],
        });
        expect(screen.getByTitle("Otto's Irresistible Dance from Mystery: Speed 0, Disadvantage on Dexterity saving throws and attack rolls. Click to reroll the WIS save (DC 15); a success ends the spell.")).toBeInTheDocument();
        expect(screen.queryByTitle(/Charmed/)).not.toBeInTheDocument();
    });

    // #952 scope addition (owner ruling 4.1, 2026-12-21): the escape PAYLOAD
    // derives from the te's own conditions stamp — the ONE source the escape
    // text, the condition-removed rows (createRollConditionSaveHandler
    // teStampedConditions) and this onClick all read. The 5e face stamps
    // ['speed_zero'] ⇒ the save dispatches against Speed 0 (never a false
    // Charmed claim); the 2024 face stamps ['charmed','speed_zero'] ⇒ Charmed
    // (byte-identical to the pre-4.1 payload). Exact-bytes pins, the #829
    // lesson, mirroring the Enfeeblement click pin above.
    it('the Otto\'s badge escape payload dispatches Speed 0 — never Charmed — for a 5e-stamped te', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Caster5e', dc: 15, conditions: ['speed_zero'] }],
            characters: [{ name: 'Caster5e', rules: '5e' }],
            onRollConditionSave,
        });
        fireEvent.click(screen.getByText("Otto's Irresistible Dance"));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'speed_zero', label: 'Speed 0', dc: 15, ability: 'wis' });
        // Strongest form: no Charmed claim ANYWHERE in the rendered lane.
        expect(screen.queryByText(/Charmed/)).not.toBeInTheDocument();
        expect(screen.queryByTitle(/Charmed/)).not.toBeInTheDocument();
    });

    it('the Otto\'s badge escape payload keeps the truthful Charmed dispatch for a 2024-stamped te', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [{ target: CREATURE_NAME, effect: 'ottos_irresistible_dance', source: 'Caster2024', dc: 15, conditions: ['charmed', 'speed_zero'] }],
            characters: [{ name: 'Caster2024', rules: '2024' }],
            onRollConditionSave,
        });
        fireEvent.click(screen.getByText("Otto's Irresistible Dance"));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'charmed', label: 'Charmed', dc: 15, ability: 'wis' });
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
