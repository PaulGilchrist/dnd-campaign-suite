// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Home of the automationRouter type→bucket dispatch matrix — per the family map in
// automationService.collection.test.js ("type→bucket breadth matrix → THIS FILE").
// Fixtures are synthetic shapes pinning dispatch machinery, not disk content from public/data.
//
// ROSTER CONSOLIDATION (2026-12-13): rows that differ ONLY in the token string (same
// handler, same branch) are now ONE full-envelope roster per handler family — a lost,
// misspelled, or double-pushed token still fails the envelope equality, and the toEqual
// diff names the exact token. Distinct BRANCH legs keep per-row pins (it.each): each row
// proves a different predicate outcome. Detection power unchanged; 160 its → 50.
//
// Ownership splits (cited, never re-pinned here):
//   • routeSaveStyle / routeCtPassiveBonusOrAction bonus_action legs, the
//     routeCtPassiveOrReaction default leg (countercharm/damage_reduction rows), the
//     routeAutoReroll default leg, and the primal_knowledge spread: the
//     automationService.collection.test.js mixed roster. psionic_strike is NOT pinned
//     here for that reason — its only unowned contribution was that default leg.
//   • SPECIAL_AUTOMATIONS exact row bytes (relentless/arcane_ward/spell_breaker/
//     projected_ward): automationCollector.coverage.test.js. arcane_apotheosis stays
//     HERE — the coverage lane does not pin it.
//   • grapple_damage TURN-START dispatch: turnStartEffects lane (collectTurnStartEffects).
//     Its ROUTER branch (PASSIVE_RULE_SPECIAL_EFFECTS → specialActions) is pinned HERE —
//     no other lane covers it (damage.test.js pins only the builder envelope).
//     combat_superiority_grant_attack / movement /
//     skill_check rows: automationCollector.combatSuperiority* files. The maneuver
//     bonus-action lane is maneuvers.js pushing features directly onto
//     playerStats.bonusActions (maneuvers.test.js), not this router.
//   • Canonical collector import: direct './automationCollector.js' (#2089 — the
//     automationService.js facade re-export leg stays pinned by collection.test.js).
import { describe, it, expect } from 'vitest'
import { collectAutomationFromFeatures } from './automationCollector.js'
import { makePlayerStats, makeFeature } from './automationService.test-utils.js'

const ps = makePlayerStats()

const ROUTED_BUCKETS = ['actions', 'bonusActions', 'reactions', 'specialActions', 'passives', 'autoEffects', 'saveModifiers', 'primalKnowledge', 'ritualSpells']

// Full routing envelope: collect the feature(s), then assert every bucket at once — the
// row(s) appear in the expected bucket(s), in feature order, and NOWHERE ELSE. Catches
// the ROUTES fallback (specialActions), a double-push, and a lost row in one assertion.
// Accepts plain type strings or full automation objects.
function expectEnvelope(automations, expected = {}) {
    const features = automations.map(a => makeFeature(typeof a === 'string' ? { type: a } : a))
    const result = collectAutomationFromFeatures(features, ps)
    expect(Object.fromEntries(ROUTED_BUCKETS.map(b => [b, result[b].map(r => r.type)])))
        .toEqual({ ...Object.fromEntries(ROUTED_BUCKETS.map(b => [b, []])), ...expected })
}

function expectRouted(automation, expected = {}) {
    expectEnvelope([automation], expected)
}

// ── pushTo('actions') direct types ──
// Includes CLA-357's arcane_charge/telekinetic_movement (the old dedicated double-push
// regression block): full-envelope equality catches a second row as well as a missing one.

describe('collectAutomationFromFeatures – direct action types', () => {
    const actionTypes = [
        'warding_bond', 'war_magic_cantrip', 'war_magic_spell',
        'bastion_of_law', 'contact_patron', 'dragon_companion',
        'remove_curse', 'stealth_attack',
        'primal_companion_command', 'primal_companion_restore',
        'arcane_charge', 'telekinetic_movement',
    ]

    it('routes every direct action token to actions only', () => {
        expectEnvelope(actionTypes, { actions: actionTypes })
    })
})

// ── routeSaveStyle: save-based spells (plus critical-trigger → passives) ──
// The bonus_action leg is owned by the collection.test.js roster (healing/buff_ally rows).

describe('collectAutomationFromFeatures – save-style routing', () => {
    const spellTypes = [
        'flesh_to_stone', 'hold_monster', 'resilient_sphere',
        'ottos_dance', 'power_word_stun', 'sleep',
        'stinking_cloud', 'tashas_laughter',
    ]

    it('routes every no-trigger save-style spell to actions only', () => {
        expectEnvelope(spellTypes, { actions: spellTypes })
    })

    // routeSaveStyle trigger gate has two disjuncts: the /_crit|critical_/ regex and an
    // exact-string match. Both legs positive here; the negative leg (no trigger → actions)
    // is the roster row above.
    it.each([
        ['regex disjunct', 'on_critical'],
        ['exact-string disjunct', 'cunning_strike_poison_save_fail'],
    ])('routes damage_bonus with %s (%s) to passives, not actions', (_leg, trigger) => {
        expectRouted({ type: 'damage_bonus', trigger }, { passives: ['damage_bonus'] })
    })
})

// ── routeCtPassiveBonusOrAction: default branch → actions ──
// The 'passive' leg (→ specialActions) is pinned via free_spell in the casting_time table
// below; the bonus_action leg is owned by the collection roster (buff_ally row).

describe('collectAutomationFromFeatures – casting_time bonus-or-action family', () => {
    const types = ['extra_action', 'free_spell', 'heroes_feast', 'fey_reinforcements']

    it('routes every member (no casting_time) to actions only', () => {
        expectEnvelope(types, { actions: types })
    })
})

// ── routeBonusByAction: action-field conditional ──
// The builder injects a default `action` for most of these (guarded_mind/
// clockwork_cavalcade default 'action'; the psionic/primal/trance builders default
// 'bonus_action'), so the no-action-field roster pins builder+router interaction per token.

describe('collectAutomationFromFeatures – action-field conditional types', () => {
    it('routes each token with no action field to its builder-default bucket', () => {
        expectEnvelope([
            'guarded_mind', 'concentration_bonus_attack', 'telekinetic_leap',
            'primal_companion_summon', 'clockwork_cavalcade', 'telekinetic_shove',
            'trance_of_order',
        ], {
            actions: ['guarded_mind', 'clockwork_cavalcade'],
            bonusActions: ['concentration_bonus_attack', 'telekinetic_leap', 'primal_companion_summon', 'telekinetic_shove', 'trance_of_order'],
        })
    })

    it('routes each token with an explicit action field to the action-named bucket', () => {
        expectEnvelope([
            { type: 'guarded_mind', action: 'bonus_action' },
            { type: 'telekinetic_leap', action: 'action' },
            { type: 'primal_companion_summon', action: 'action' },
            { type: 'clockwork_cavalcade', action: 'bonus_action' },
            { type: 'telekinetic_shove', action: 'action' },
            { type: 'trance_of_order', action: 'bonus_action' },
        ], {
            actions: ['telekinetic_leap', 'primal_companion_summon', 'telekinetic_shove'],
            bonusActions: ['guarded_mind', 'clockwork_cavalcade', 'trance_of_order'],
        })
    })
})

// ── pushTo('bonusActions') types ──

describe('collectAutomationFromFeatures – bonus action types', () => {
    const bonusActionTypes = [
        'bulwark_of_force', 'know_enemy', 'war_bond_summon',
        'bonus_action_choice', 'steady_aim', 'mage_hand_control',
        'fast_hands', 'steps_of_the_fey', 'primal_companion_bonus_action_command',
    ]

    it('routes every token to bonusActions only', () => {
        expectEnvelope(bonusActionTypes, { bonusActions: bonusActionTypes })
    })
})

// ── pushTo('reactions') types ──
// psionic_strike is NOT here: it routes through routeCtPassiveOrReaction, whose default
// leg the collection.test.js roster already pins (countercharm/damage_reduction rows).

describe('collectAutomationFromFeatures – reaction types', () => {
    const reactionTypes = [
        'telekinetic_thrust', 'glorious_defense',
        'relentless_avenger', 'soul_of_vengeance', 'sentinel_guardian',
        'reaction_save', 'reaction_spell', 'reaction_damage', 'shadowy_dodge',
        'beguiling_defenses', 'searing_vengeance', 'illusory_self',
        'superior_hunter_defense', 'lucky_point', 'spell_thief', 'restore_balance',
        // fixpass#767: Dread Ambush damage row (Gloom Stalker 2024) — moved out of
        // the specialActions catch-all into its true reactions home.
        'dread_ambush_damage',
    ]

    it('routes every token to reactions only', () => {
        expectEnvelope(reactionTypes, { reactions: reactionTypes })
    })
})

// ── pushTo('specialActions') types ──

describe('collectAutomationFromFeatures – special action types', () => {
    const specialActionTypes = [
        'starry_form', 'twinkling_constellations', 'tactical_mind',
        'living_legend', 'cloak_of_shadows', 'holy_nimbus', 'holy_aura',
        'elder_champion', 'large_form',
        'celestial_resilience', 'revelation_in_flesh', 'peerless_athlete',
        'dragon_wings', 'clairvoyant_combatant', 'create_thrall',
        'celestial_revelation', 'elfish_lineage', 'gnomish_lineage',
        'fiendish_legacy', 'portent', 'signature_spells',
        // fixpass#767: codified explicit catch-all landings (zero delta) —
        // heroic_inspiration_buff = Musician feat "Encouraging Song" (2024);
        // defensive_tactics = Ranger lv7 (both rulesets).
        'heroic_inspiration_buff', 'defensive_tactics',
    ]

    it('routes every token to specialActions only', () => {
        expectEnvelope(specialActionTypes, { specialActions: specialActionTypes })
    })

    it('routes avenging_angel to specialActions under its builder-normalized temp_buff row type', () => {
        // avenging_angel's info builder normalizes the row type to temp_buff —
        // pin the routed row's actual builder fingerprint, not the authoring type.
        expectRouted({ type: 'avenging_angel' }, { specialActions: ['temp_buff'] })
    })
})

// ── passive routes: exclusive, dual-bucket, and effect-conditional ──

describe('collectAutomationFromFeatures – passive types', () => {
    const passiveTypes = [
        'land_resistance', 'psionic_sorcery', 'psionic_spells_list', 'psychic_spells',
        'shadow_step_rider',
        'cantrip_spellcasting_ability',
        'dark_ones_blessing', 'dark_ones_luck',
        'superior_hunter_prey', 'stroke_of_luck',
        'save_proficiency',
        'damage_type_choice', 'radiant_soul', 'hurl_through_hell',
        'create_thrall_temp_hp', 'potent_cantrip',
        'empowered_evocation', 'improved_illusions',
        'overchannel', 'pass_without_trace', 'phantasmal_creatures',
        'primal_companion_double_strike', 'primal_companion_spell_share',
        'primal_companion_dodge', 'auto_effect',
    ]

    it('routes every token to passives only', () => {
        expectEnvelope(passiveTypes, { passives: passiveTypes })
    })

    // These builders normalize the info row type to 'passive_rule' — the author
    // type→bucket dispatch is still pinned (removing the route would fall through
    // to the specialActions default and change the buckets).
    it('routes builder-normalized passive_rule types to passives', () => {
        expectEnvelope(['umbral_sight', 'naturally_stealthy', 'supreme_sneak'], {
            passives: ['passive_rule', 'passive_rule', 'passive_rule'],
        })
    })

    it('routes healing_bonus (builder normalizes to passive_rule + effect bonus_healing) to passives AND specialActions', () => {
        expectRouted({ type: 'healing_bonus' }, { passives: ['passive_rule'], specialActions: ['passive_rule'] })
    })

    // routePassiveSpecial / pushToBoth members land in BOTH buckets — pinned as one roster.
    it('routes every dual-bucket token to passives AND specialActions', () => {
        const dualTypes = [
            'post_cast_ally_heal', 'post_cast_smite_cover', 'post_cast_inspiring_smite',
            'moonlight_step_rider', 'damage_type_modifier', 'weapon_mastery_choice',
            'use_magic_device',
        ]
        expectEnvelope(dualTypes, { passives: dualTypes, specialActions: dualTypes })
    })

    it('routes auto_effect psychic_teleportation to bonusActions instead of passives', () => {
        expectRouted({ type: 'auto_effect', effect: 'psychic_teleportation' }, { bonusActions: ['auto_effect'] })
    })

    // routeDamageTypeChoice effect gate: elemental_affinity diverts to specialActions;
    // the default leg is the damage_type_choice row in the passiveTypes roster above.
    it('routes damage_type_choice effect elemental_affinity to specialActions instead of passives', () => {
        expectRouted({ type: 'damage_type_choice', effect: 'elemental_affinity' }, { specialActions: ['damage_type_choice'] })
    })
})

// ── routeMeta effect gate: both legs (the infoBuilder lane pins row bytes only) ──

describe('collectAutomationFromFeatures – meta effect routing', () => {
    it.each([
        { effect: 'heroic_inspiration_on_long_rest', expected: { passives: ['meta'] } },
        { effect: 'anything_else', expected: { specialActions: ['meta'] } },
    ])('routes meta effect $effect', ({ effect, expected }) => {
        expectRouted({ type: 'meta', effect }, expected)
    })
})

// ── passive_rule effect-conditional routing (routePassiveRule branches) ──

describe('collectAutomationFromFeatures – passive_rule effect routing', () => {
    it.each([
        { effect: 'ritual_spells', expected: { ritualSpells: ['passive_rule'] } },
        { effect: 'superior_defense', expected: { specialActions: ['passive_rule'] } },
        { effect: 'grapple_damage', expected: { specialActions: ['passive_rule'] } },
        { effect: 'bonus_healing', expected: { specialActions: ['passive_rule'], passives: ['passive_rule'] } },
    ])('routes passive_rule effect $effect', ({ effect, expected }) => {
        expectRouted({ type: 'passive_rule', effect }, expected)
    })

    it('pre-router SPECIAL_AUTOMATIONS: arcane_apotheosis emits its exact passive row and nothing else', () => {
        const result = collectAutomationFromFeatures([{
            name: 'Arcane Apotheosis',
            automation: { type: 'passive_rule', effect: 'arcane_apotheosis', condition: 'innate_sorcery_active', casting_time: 'passive' },
        }], ps)
        // Full-envelope fingerprint (fix#364, rec #972): exact row in passives and
        // EVERY other routed bucket empty.
        expect(Object.fromEntries(ROUTED_BUCKETS.map(b => [b, result[b]]))).toEqual({
            ...Object.fromEntries(ROUTED_BUCKETS.map(b => [b, []])),
            passives: [{
                type: 'passive_rule',
                name: 'Arcane Apotheosis',
                effect: 'arcane_apotheosis',
                hasAutomation: true,
            }],
        })
    })
})

// ── casting_time-conditional routes: full branch coverage per helper ──

describe('collectAutomationFromFeatures – casting_time conditional routing', () => {
    it.each([
        // routeModifyD20Roll: reaction / bonus / passive / builder default is '1 reaction'
        { automation: { type: 'modify_d20_roll', casting_time: '1 reaction' }, expected: { reactions: ['modify_d20_roll'] } },
        { automation: { type: 'modify_d20_roll', casting_time: '1 bonus action' }, expected: { bonusActions: ['modify_d20_roll'] } },
        { automation: { type: 'modify_d20_roll', casting_time: 'passive' }, expected: { passives: ['modify_d20_roll'] } },
        { automation: { type: 'modify_d20_roll' }, expected: { reactions: ['modify_d20_roll'] } },
        // routeMistyWanderer: passive / bonus / action
        { automation: { type: 'misty_wanderer', casting_time: 'passive' }, expected: { specialActions: ['misty_wanderer'] } },
        { automation: { type: 'misty_wanderer', casting_time: '1 bonus action' }, expected: { bonusActions: ['misty_wanderer'] } },
        { automation: { type: 'misty_wanderer', casting_time: '1 action' }, expected: { actions: ['misty_wanderer'] } },
        // routeCosmicOmen: bonus / reaction / action (raw authoring strings, un-sanitized)
        { automation: { type: 'cosmic_omen', casting_time: '1 bonus_action' }, expected: { bonusActions: ['cosmic_omen'] } },
        { automation: { type: 'cosmic_omen', casting_time: '1 reaction' }, expected: { reactions: ['cosmic_omen'] } },
        { automation: { type: 'cosmic_omen', casting_time: '1 action' }, expected: { actions: ['cosmic_omen'] } },
        // routeAutoReroll: action / passive legs (its default ''→reactions leg is the roster's in
        // automationService.collection.test.js).
        { automation: { type: 'auto_reroll', casting_time: '1 action' }, expected: { actions: ['auto_reroll'] } },
        { automation: { type: 'auto_reroll', casting_time: 'passive' }, expected: { specialActions: ['auto_reroll'] } },
        // routeCtPassiveOrReaction passive leg (default→reactions pinned by the collection
        // roster's countercharm/damage_reduction rows).
        { automation: { type: 'countercharm', casting_time: 'passive' }, expected: { specialActions: ['countercharm'] } },
        // routeCtPassiveBonusOrAction passive leg via free_spell — extra_action's builder drops
        // casting_time, so free_spell is the family member that can reach it.
        { automation: { type: 'free_spell', casting_time: 'passive' }, expected: { specialActions: ['free_spell'] } },
        // routeFireBurn else-leg (the builder-default '1 action'→actions leg is the roster below).
        { automation: { type: 'fire_burn', casting_time: 'passive' }, expected: { passives: ['fire_burn'] } },
    ])('$automation.type $automation.casting_time → $expected', ({ automation, expected }) => {
        expectRouted(automation, expected)
    })

    // routeBonusByCt: '1 bonus action' → bonusActions, everything else → actions.
    it('routes the bonus-by-ct family: bonus casts to bonusActions, action/absent casts to actions', () => {
        expectEnvelope([
            { type: 'illusory_reality', casting_time: '1 bonus_action' },
            { type: 'lesser_restoration', casting_time: '1 bonus_action' },
            { type: 'protection_from_poison', casting_time: '1 bonus_action' },
            { type: 'illusory_reality', casting_time: '1 action' },
            { type: 'lesser_restoration', casting_time: '1 action' },
            { type: 'protection_from_poison' },
        ], {
            bonusActions: ['illusory_reality', 'lesser_restoration', 'protection_from_poison'],
            actions: ['illusory_reality', 'lesser_restoration', 'protection_from_poison'],
        })
    })

    // routeFireBurn builder-default leg: the builder injects casting_time '1 action'.
    it('routes the fire-burn family default (builder ct "1 action") to actions', () => {
        expectEnvelope(['fire_burn', 'frosts_chill', 'hills_tumble'], { actions: ['fire_burn', 'frosts_chill', 'hills_tumble'] })
    })
})

// ── routeAttackRider predicate: one row per disjunct, distinct fingerprints ──

describe('collectAutomationFromFeatures – attack_rider predicate routing', () => {
    it.each([
        { automation: { type: 'attack_rider', chooseOne: true } },
        { automation: { type: 'attack_rider', maxEffects: 2 } },
        { automation: { type: 'attack_rider', oncePerTurn: true, casting_time: 'passive' } },
        { automation: { type: 'attack_rider', trigger: 'after_hit' } },
    ])('routes attack_rider $automation to passives only', ({ automation }) => {
        expectRouted(automation, { passives: ['attack_rider'] })
    })

    // Boundary discriminations on the predicate's compound clauses: maxEffects is >1
    // (not >=1), and oncePerTurn only counts while the normalized ct is 'passive'.
    it.each([
        { automation: { type: 'attack_rider', maxEffects: 1 } },
        { automation: { type: 'attack_rider', oncePerTurn: true, casting_time: '1 action' } },
        { automation: { type: 'attack_rider' } },
    ])('routes attack_rider $automation (predicate miss) to actions only', ({ automation }) => {
        expectRouted(automation, { actions: ['attack_rider'] })
    })
})

// ── routeCombatSuperiority: oncePerTurn seam ──

describe('collectAutomationFromFeatures – combat_superiority oncePerTurn routing', () => {
    it('routes oncePerTurn combat_superiority to actions only', () => {
        expectRouted({ type: 'combat_superiority', oncePerTurn: true }, { actions: ['combat_superiority'] })
    })

    it('routes combat_superiority without oncePerTurn to specialActions only', () => {
        expectRouted({ type: 'combat_superiority' }, { specialActions: ['combat_superiority'] })
    })
})

// ── Contact Patron (CLA-061) regression ──

describe('collectAutomationFromFeatures – Contact Patron (CLA-061)', () => {
    it('routes array automation to one actions row and one passives row, nowhere else', () => {
        const contactPatronFeature = {
            name: 'Contact Patron',
            automation: [
                {
                    type: 'free_spell',
                    spell: 'Contact Other Plane',
                    uses_expression: '1',
                    recharge: 'long_rest',
                    action: 'action',
                    casting_time: '1 minute or Ritual',
                },
                {
                    type: 'passive_rule',
                    effect: 'contact_patron_auto_save',
                    casting_time: 'passive',
                },
            ],
        }

        // Collection-shape fingerprint only: 2 rows, 2 buckets, exact placement,
        // every other routed bucket empty. Row bytes (uses/usesMax resolution) are
        // owned by the automationInfoBuilder/spell.js lane; the non-'passive'
        // casting_time '1 minute or Ritual' (normalizeCastingTime returns it
        // unchanged) is what keeps the free_spell row on the actions leg.
        const result = collectAutomationFromFeatures([contactPatronFeature], ps)
        const fingerprint = Object.fromEntries(ROUTED_BUCKETS.map(b => [b, result[b].map(({ type, name }) => ({ type, name }))]))
        expect(fingerprint).toEqual({
            actions: [{ type: 'free_spell', name: 'Contact Patron' }],
            bonusActions: [],
            reactions: [],
            specialActions: [],
            passives: [{ type: 'passive_rule', name: 'Contact Patron' }],
            autoEffects: [],
            saveModifiers: [],
            primalKnowledge: [],
            ritualSpells: [],
        })
    })
})

// ── Healer feat kit-stabilize row (item-7 surface wiring) regression ──

describe('collectAutomationFromFeatures – Healer feat two-row array (item-7)', () => {
    it('surfaces BOTH Healer automation rows: the tend row routes to actions (routeSaveStyle, unchanged) and the kit_stabilize row — previously DROPPED (no DISPATCH builder) — lands in specialActions via the ROUTES default fallback, nowhere else', () => {
        // Healer-feat-shaped rows; the verbatim disk bytes are censused by
        // kitStabilizeHandler.diskRows.test.js (fenced) — this pin owns the
        // DISPATCH + routing claim only (this file's synthetic-shape law).
        // The kit row's builder envelope is pinned in
        // automationInfoBuilder/healing.test.js; here the claim is the
        // collector lane: buildAttackInfo non-null → routeAutomation → the
        // specialActions default (the bonus_healing/Replenishing Meal lane,
        // mergeAutomationSpecialActions → CharSpecialActions). The kit row's
        // fingerprint carries the PP133 R1 display name ("Healer's Kit
        // Stabilize") — distinct from the feat name, which is what keeps it
        // past CharSpecialActions' name-collision filter downstream.
        const healerFeature = {
            name: 'Healer',
            automation: [
                {
                    type: 'healing',
                    healExpression: '1d6 + 4 + healer_kit',
                    action: 'action',
                    uses: null,
                    recharge: 'short_rest',
                    casting_time: '1 action',
                },
                {
                    type: 'kit_stabilize',
                    healExpression: '1',
                    requiresHealersKit: true,
                    action: 'action',
                    casting_time: '1 action',
                },
            ],
        }

        // Full-envelope fingerprint (CLA-061 idiom): both rows placed in their
        // exact buckets, every other routed bucket empty — the pre-fix face
        // (kit row dropped, specialActions empty) and any double-push both fail.
        const result = collectAutomationFromFeatures([healerFeature], ps)
        const fingerprint = Object.fromEntries(ROUTED_BUCKETS.map(b => [b, result[b].map(({ type, name }) => ({ type, name }))]))
        expect(fingerprint).toEqual({
            actions: [{ type: 'healing', name: 'Healer' }],
            bonusActions: [],
            reactions: [],
            specialActions: [{ type: 'kit_stabilize', name: "Healer's Kit Stabilize" }],
            passives: [],
            autoEffects: [],
            saveModifiers: [],
            primalKnowledge: [],
            ritualSpells: [],
        })
    })
})