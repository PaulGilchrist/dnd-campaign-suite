// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Unit lane (canonical home) for attackHandlers in ./attack.js — exact envelopes,
// defaults, and calcs, invoked DIRECTLY (facade dispatch is pinned by the flat
// automationInfoBuilder.test.js delegation table — not re-pinned here).
// Strings are passed through unevaluated ('1d6' stays '1d6'); bonus_action_attack
// uses_expression is the one real-evaluated field (real automationExpressions.js).
// Simple pass-through handlers get ONE consolidated default+custom test each;
// the absent-field null pins (F2/F28/F29 no-fabrication faces) ride the default
// envelope toEqual on the same code path — reverting any `|| <fabricated>` tail
// reddens that envelope.
import { describe, it, expect, vi } from 'vitest'
import { attackHandlers } from './attack.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

describe('attackHandlers – attack_rider', () => {
    it('returns default attack_rider envelope', () => {
        const feature = makeFeature({ type: 'attack_rider' })
        const result = attackHandlers.attack_rider(feature, BASE_STATS)
        expect(result).toEqual({
            type: 'attack_rider',
            name: 'Test Feature',
            featureLevel: null,
            effect: null,
            options: [],
            cost: null,
            damageExpression: '',
            damageType: '',
            trigger: '',
            oncePerTurn: false,
            chooseOne: false,
            maxEffects: 1,
            saveType: null,
            saveDc: null,
            saveAbility: null,
            saveDcExpression: null,
            damageDoubled: false,
            restoreCost: null,
            uses: null,
            recharge: 'long_rest',
            casting_time: 'passive',
            hasAutomation: true,
        })
    })

    it('resolves damageExpression to the highest scaling tier at or below level, ignoring non-numeric keys', () => {
        const feature = makeFeature({
            type: 'attack_rider',
            damageExpression: '1d6',
            scaling: { abc: '9d6', 5: '2d6', 11: '3d6' }
        })
        expect(attackHandlers.attack_rider(feature, { ...BASE_STATS, level: 3 }).damageExpression).toBe('1d6')
        expect(attackHandlers.attack_rider(feature, { ...BASE_STATS, level: 5 }).damageExpression).toBe('2d6')
        expect(attackHandlers.attack_rider(feature, { ...BASE_STATS, level: 11 }).damageExpression).toBe('3d6')
        expect(attackHandlers.attack_rider(feature, { ...BASE_STATS, level: 20 }).damageExpression).toBe('3d6')
    })

    it('derives the book push_or_prone set (Push 5 ft + Prone), honouring custom save fields on the Prone option', () => {
        // fixpass#1222 (S198 face (a)): the LIVE click-lane chooser face —
        // the book's set is BOTH options (2024 PHB Shield Master: "you either
        // push the target 5 feet from you or cause it to have the Prone
        // condition (your choice)"). Push mirrors Lane 1 byte-for-byte
        // ({name:'Push', effect:'push', value:5}); Prone keeps the row's save
        // face (?? not || — numeric saveDc 0 rides through).
        const plain = attackHandlers.attack_rider(makeFeature({ type: 'attack_rider', effect: 'push_or_prone' }), BASE_STATS)
        expect(plain.options).toEqual([
            { name: 'Push', effect: 'push', value: 5 },
            {
                name: 'Prone',
                effect: 'prone',
                saveType: 'STR',
                saveDc: 'ability',
                saveAbility: 'STR',
            },
        ])

        const custom = attackHandlers.attack_rider(makeFeature({
            type: 'attack_rider',
            effect: 'push_or_prone',
            saveType: 'CON',
            saveDc: 17,
            saveAbility: 'STR',
        }), BASE_STATS)
        expect(custom.options).toEqual([
            { name: 'Push', effect: 'push', value: 5 },
            {
                name: 'Prone',
                effect: 'prone',
                saveType: 'CON',
                saveDc: 17,
                saveAbility: 'STR',
            },
        ])
    })

    it('derives a speed_reduction option parsing the first number of speedReduction, defaulting to 10 ft', () => {
        for (const [speedReduction, value] of [['15 ft', 15], ['half speed to 15 ft', 15], [undefined, 10]]) {
            const result = attackHandlers.attack_rider(makeFeature({
                type: 'attack_rider',
                effect: 'reduce_speed',
                ...(speedReduction === undefined ? {} : { speedReduction }),
            }), BASE_STATS)
            expect(result.options, `speedReduction=${speedReduction}`).toEqual([{
                name: 'Reduce Speed',
                effect: 'speed_reduction',
                value,
            }])
        }
    })

    it('maps every effects-array option type to its exact option shape in one pass', () => {
        // One table covering every branch of mapAutomationEffectOption:
        // damage_bonus explicit + defaults, push custom distance / custom name /
        // distanceless honest null, condition saves explicit + registry defaults,
        // unknown-option fallback.
        const feature = makeFeature({
            type: 'attack_rider',
            effects: [
                { option: 'damage_bonus', name: 'Fire', damageType: 'Fire', dice: '2d6' },
                { option: 'damage_bonus' },
                { option: 'push', distance: '15 ft' },
                { option: 'push', name: 'Thunder Push', sizeLimit: 'one_size_larger' },
                { option: 'poisoned', saveType: 'CON' },
                { option: 'prone', saveType: 'DEX' },
                { option: 'unconscious' },
                { option: 'blinded' },
                { option: 'knock_prone', name: 'Knock Down', value: 5 },
            ]
        })
        const result = attackHandlers.attack_rider(feature, BASE_STATS)
        expect(result.options).toEqual([
            { name: 'Fire', effect: 'damage_bonus', damageExpression: '2d6', damageType: 'Fire' },
            { name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d6', damageType: '' },
            { name: 'Push 15 ft', effect: 'push', value: 15, sizeLimit: null },
            // fixpass#1224 face (b): a distanceless push row rides an HONEST
            // null value — the old `|| 10` tail fabricated value: 10.
            { name: 'Thunder Push', effect: 'push', value: null, sizeLimit: 'one_size_larger' },
            { name: 'Poisoned', effect: 'poisoned', saveType: 'CON', saveDc: 'ability', saveAbility: 'CON' },
            { name: 'Prone', effect: 'prone', saveType: 'DEX', saveDc: 'ability', saveAbility: 'DEX' },
            { name: 'Unconscious', effect: 'unconscious', saveType: 'CON', saveDc: 'ability', saveAbility: 'CON' },
            { name: 'Blinded', effect: 'blinded', saveType: 'DEX', saveDc: 'ability', saveAbility: 'DEX' },
            { name: 'Knock Down', effect: 'knock_prone', value: 5, sizeLimit: null },
        ])
    })

    it('corrupt distanceless push row → honest null value + loud console.error, never a fabricated 10 (B5-13 / fixpass#1224 face (b))', () => {
        // Producer census: every live effects-array push row authors a distance
        // (Charger Attack '10 ft', Tavern Brawler '5 ft'); a distanceless row
        // is corrupt-only. The fabricated 10 rode THROUGH the apply-side guard
        // (10 is finite and positive) — the mapper must refuse to fabricate so
        // the guard's honest refusal popup is the only outcome.
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
        const feature = makeFeature({
            type: 'attack_rider',
            effects: [{ option: 'push' }],
        })
        const result = attackHandlers.attack_rider(feature, BASE_STATS)
        expect(result.options).toEqual([
            { name: 'Push', effect: 'push', value: null, sizeLimit: null },
        ])
        expect(consoleError).toHaveBeenCalledWith(
            '[attack.js] push effect row authors no parsable distance — refusing to fabricate one:',
            { option: 'push' },
        )
        consoleError.mockRestore()
    })

    it('existing options array wins over effect and effects derivation', () => {
        const feature = makeFeature({
            type: 'attack_rider',
            options: [{ name: 'Custom', effect: 'custom' }],
            effect: 'push_or_prone',
            effects: [{ option: 'prone' }],
        })
        const result = attackHandlers.attack_rider(feature, BASE_STATS)
        expect(result.options).toEqual([{ name: 'Custom', effect: 'custom' }])
    })

    it('passes through custom fields verbatim, including feature-level', () => {
        const feature = {
            ...makeFeature({
                type: 'attack_rider',
                cost: 2,
                damageType: 'Force',
                saveType: 'STR',
                saveDc: 15,
                saveAbility: 'STR',
                damageDoubled: true,
                restoreCost: 5,
                uses: 3,
                recharge: 'short_rest',
                casting_time: '1 action',
                oncePerTurn: true,
                chooseOne: true,
                maxEffects: 3,
            }),
            level: 3,
        }
        const result = attackHandlers.attack_rider(feature, BASE_STATS)
        expect(result).toMatchObject({
            featureLevel: 3,
            cost: 2,
            damageType: 'Force',
            saveType: 'STR',
            saveDc: 15,
            saveAbility: 'STR',
            damageDoubled: true,
            restoreCost: 5,
            uses: 3,
            recharge: 'short_rest',
            casting_time: '1 action',
            oncePerTurn: true,
            chooseOne: true,
            maxEffects: 3,
        })
    })

    it('rides a declared numeric top-level saveDc: 0 through (#495 — fixpass#629)', () => {
        // The old `auto.saveDc || null` collapsed an authored 0 to null; the
        // ?? leg keeps the declared 0 (buildSaveDc contract — the sibling
        // ?? sites in mapAutomationEffectOption + open_hand_technique).
        // MUTANT NOTE: reverting to `|| null` reddens this pin.
        const feature = makeFeature({ type: 'attack_rider', saveType: 'CON', saveDc: 0, saveAbility: 'CON' })
        const result = attackHandlers.attack_rider(feature, BASE_STATS)
        expect(result.saveDc).toBe(0)
        // An absent saveDc still renders null — the honest 'no save authored'
        // value for the saveless riders (unchanged by the ?? fix).
        expect(attackHandlers.attack_rider(makeFeature({ type: 'attack_rider' }), BASE_STATS).saveDc).toBeNull()
    })

    it('passes the row saveDcExpression through for the data-driven DC lane (ruling 13b)', () => {
        // The shieldBash bake lane evaluates this field through the real
        // expression engine (reaction.js resolveReactionSaveDc idiom) — the
        // collector must not drop it. A row that authors nothing carries null.
        const feature = makeFeature({ type: 'attack_rider', saveDcExpression: '8 + STR modifier + proficiency_bonus' })
        expect(attackHandlers.attack_rider(feature, BASE_STATS).saveDcExpression).toBe('8 + STR modifier + proficiency_bonus')
        expect(attackHandlers.attack_rider(makeFeature({ type: 'attack_rider' }), BASE_STATS).saveDcExpression).toBeNull()
    })
})

describe('attackHandlers – open_hand_technique', () => {
    it('defaults to a STR save against WIS DC and passes custom save fields and options through', () => {
        expect(attackHandlers.open_hand_technique(makeFeature({ type: 'open_hand_technique' }), BASE_STATS)).toEqual({
            type: 'open_hand_technique',
            name: 'Test Feature',
            options: [],
            saveType: 'STR',
            saveDc: 'ability',
            saveAbility: 'WIS',
            hasAutomation: true,
        })
        expect(attackHandlers.open_hand_technique(makeFeature({
            type: 'open_hand_technique',
            saveType: 'DEX',
            saveDc: 16,
            saveAbility: 'CHA',
            options: [{ effect: 'shove' }],
        }), BASE_STATS)).toEqual({
            type: 'open_hand_technique',
            name: 'Test Feature',
            options: [{ effect: 'shove' }],
            saveType: 'DEX',
            saveDc: 16,
            saveAbility: 'CHA',
            hasAutomation: true,
        })
    })
})

describe('attackHandlers – mastery_rider', () => {
    it('defaults to triggering on hit and passes custom masteries and trigger verbatim', () => {
        expect(attackHandlers.mastery_rider(makeFeature({ type: 'mastery_rider' }), BASE_STATS)).toEqual({
            type: 'mastery_rider',
            name: 'Test Feature',
            masteries: [],
            extraMastery: [],
            trigger: 'hit',
            hasAutomation: true,
        })
        expect(attackHandlers.mastery_rider(makeFeature({
            type: 'mastery_rider',
            masteries: ['push', 'topple'],
            extraMastery: ['trip'],
            trigger: 'miss',
        }), BASE_STATS)).toEqual({
            type: 'mastery_rider',
            name: 'Test Feature',
            masteries: ['push', 'topple'],
            extraMastery: ['trip'],
            trigger: 'miss',
            hasAutomation: true,
        })
    })
})

describe('attackHandlers – weapon_kind_mastery', () => {
    it('defaults to maxKinds 2 and passes custom maxKinds, meleeOnly, and feature description through', () => {
        expect(attackHandlers.weapon_kind_mastery(makeFeature({ type: 'weapon_kind_mastery' }), BASE_STATS)).toEqual({
            type: 'weapon_kind_mastery',
            name: 'Test Feature',
            description: '',
            meleeOnly: false,
            maxKinds: 2,
            hasAutomation: true,
        })
        const feature = {
            ...makeFeature({ type: 'weapon_kind_mastery', maxKinds: 4, meleeOnly: true }),
            description: 'Pick your weapon kinds.',
        }
        expect(attackHandlers.weapon_kind_mastery(feature, BASE_STATS)).toEqual({
            type: 'weapon_kind_mastery',
            name: 'Test Feature',
            description: 'Pick your weapon kinds.',
            meleeOnly: true,
            maxKinds: 4,
            hasAutomation: true,
        })
    })

    it("resolves maxKinds 'class_level_scaling' from the matching class level, falling back to 2 on no match or missing class data", () => {
        const feature = makeFeature({ type: 'weapon_kind_mastery', maxKinds: 'class_level_scaling' })
        const stats = {
            ...BASE_STATS,
            class: {
                class_levels: [
                    { level: 1, weapon_mastery: 2 },
                    { level: 5, weapon_mastery: 3 },
                    { level: 9, weapon_mastery: 4 },
                ]
            }
        }
        expect(attackHandlers.weapon_kind_mastery(feature, { ...stats, level: 9 }).maxKinds).toBe(4)
        // No exact level match → 2.
        expect(attackHandlers.weapon_kind_mastery(feature, { ...stats, level: 7 }).maxKinds).toBe(2)
        // Class data missing entirely → 2.
        expect(attackHandlers.weapon_kind_mastery(feature, BASE_STATS).maxKinds).toBe(2)
    })
})

describe('attackHandlers – bonus_action_attack', () => {
    it('defaults usesMax to 0 with the canonical warPriestUses resource key and passes custom fields through (resourceKey stays hardcoded)', () => {
        expect(attackHandlers.bonus_action_attack(makeFeature({ type: 'bonus_action_attack' }), BASE_STATS)).toEqual({
            type: 'bonus_action_attack',
            name: 'Test Feature',
            trigger: '',
            action: 'bonus_action',
            weaponAttack: false,
            extraDamageExpression: '',
            effect: null,
            usesMax: 0,
            recharge: 'long_rest',
            resourceKey: 'warPriestUses',
            weaponRequirement: null,
            hasAutomation: true,
        })
        expect(attackHandlers.bonus_action_attack(makeFeature({
            type: 'bonus_action_attack',
            trigger: 'after_hit',
            action: 'action',
            weaponAttack: true,
            extraDamageExpression: '1d8',
            effect: 'grappled',
            recharge: '5-6',
            resourceKey: 'customKey',
            weaponRequirement: 'melee',
        }), BASE_STATS)).toEqual({
            type: 'bonus_action_attack',
            name: 'Test Feature',
            trigger: 'after_hit',
            action: 'action',
            weaponAttack: true,
            extraDamageExpression: '1d8',
            effect: 'grappled',
            usesMax: 0,
            recharge: '5-6',
            resourceKey: 'warPriestUses',
            weaponRequirement: 'melee',
            hasAutomation: true,
        })
    })

    it('evaluates uses_expression through the real expression engine', () => {
        const feature = makeFeature({ type: 'bonus_action_attack', uses_expression: 'proficiency_bonus' })
        // BASE_STATS.proficiency = 3 — discriminates real evaluation from the 0 default.
        expect(attackHandlers.bonus_action_attack(feature, BASE_STATS).usesMax).toBe(3)
    })
})

describe('attackHandlers – bonus_attacks', () => {
    it('defaults the envelope and passes custom fields verbatim (casting_time drives action)', () => {
        expect(attackHandlers.bonus_attacks(makeFeature({ type: 'bonus_attacks' }), BASE_STATS)).toEqual({
            type: 'bonus_attacks',
            name: 'Test Feature',
            attacks: null,
            attackType: 'unarmed_strike',
            cost: null,
            trigger: 'after_attack_action',
            action: null,
            casting_time: null,
            weaponRequirements: null,
            weaponRestriction: null,
            hasAutomation: true,
        })
        expect(attackHandlers.bonus_attacks(makeFeature({
            type: 'bonus_attacks',
            attacks: 3,
            attackType: 'fist',
            cost: '1d4',
            trigger: 'on_hit',
            casting_time: '1 action',
            weaponRequirements: ['finesse'],
            weaponRestriction: 'melee',
        }), BASE_STATS)).toEqual({
            type: 'bonus_attacks',
            name: 'Test Feature',
            attacks: 3,
            attackType: 'fist',
            cost: '1d4',
            trigger: 'on_hit',
            action: 'action',
            casting_time: '1 action',
            weaponRequirements: ['finesse'],
            weaponRestriction: 'melee',
            hasAutomation: true,
        })
    })

    it('derives action from casting_time (bonus > reaction > action) and null otherwise', () => {
        for (const [castingTime, action] of [
            ['1 bonus action', 'bonus_action'],
            ['1 reaction', 'reaction'],
            ['1 action', 'action'],
            ['special', null],
        ]) {
            const result = attackHandlers.bonus_attacks(makeFeature({ type: 'bonus_attacks', casting_time: castingTime }), BASE_STATS)
            expect(result.action, `casting_time=${castingTime}`).toBe(action)
        }
    })

    it('resolves attacks explicit > extraAttacks > null — never fabricates a count (F29)', () => {
        // F29 (fixpass#973): the old `|| 2` tail fabricated TWO strikes for any
        // row omitting attacks — every book producer authors the count on disk.
        expect(attackHandlers.bonus_attacks(makeFeature({ type: 'bonus_attacks', extraAttacks: 3 }), BASE_STATS).attacks).toBe(3)
        expect(attackHandlers.bonus_attacks(makeFeature({ type: 'bonus_attacks', attacks: 4, extraAttacks: 1 }), BASE_STATS).attacks).toBe(4)
        expect(attackHandlers.bonus_attacks(makeFeature({ type: 'bonus_attacks' }), BASE_STATS).attacks).toBeNull()
    })
})

describe('attackHandlers – concentration_bonus_attack', () => {
    it('defaults the envelope (null attacks/attack_type — never fabricated, F28/F2) and passes authored fields verbatim', () => {
        const auto = { type: 'concentration_bonus_attack' }
        expect(attackHandlers.concentration_bonus_attack(makeFeature(auto), BASE_STATS)).toEqual({
            type: 'concentration_bonus_attack',
            name: 'Test Feature',
            trigger: 'each_turn',
            action: 'bonus_action',
            weaponAttack: false,
            concentrationSpell: '',
            casting_time: '1 bonus action',
            attacks: null,
            weaponRequirement: null,
            attack_type: null,
            hasAutomation: true,
            automation: auto,
        })
        const verbatim = {
            type: 'concentration_bonus_attack',
            trigger: 'on_cast',
            action: 'action',
            weaponAttack: true,
            concentrationSpell: 'spirit_guardians',
            casting_time: '1 action',
            attacks: 3,
            weaponRequirement: 'staff',
            attack_type: 'melee',
        }
        expect(attackHandlers.concentration_bonus_attack(makeFeature(verbatim), BASE_STATS)).toEqual({
            type: 'concentration_bonus_attack',
            name: 'Test Feature',
            ...verbatim,
            hasAutomation: true,
            automation: verbatim,
        })
    })
})

describe('attackHandlers – quivering_palm', () => {
    it('defaults to canonical 10d12 Force passive and passes custom damage and casting time through', () => {
        expect(attackHandlers.quivering_palm(makeFeature({ type: 'quivering_palm' }), BASE_STATS)).toEqual({
            type: 'quivering_palm',
            name: 'Test Feature',
            damageExpression: '10d12',
            damageType: 'Force',
            casting_time: 'passive',
            hasAutomation: true,
        })
        expect(attackHandlers.quivering_palm(makeFeature({
            type: 'quivering_palm',
            damageExpression: '8d10',
            damageType: 'Necrotic',
            casting_time: '1 action',
        }), BASE_STATS)).toEqual({
            type: 'quivering_palm',
            name: 'Test Feature',
            damageExpression: '8d10',
            damageType: 'Necrotic',
            casting_time: '1 action',
            hasAutomation: true,
        })
    })
})

describe('attackHandlers – dual_wielder_attack', () => {
    it('defaults to a single off-hand envelope locked to bonus_action, falls back to extraAttacks, and never fabricates a count when absent (F29)', () => {
        // FT-104: dedicated effect key (was mis-routed through bonus_attacks);
        // action is hardcoded to bonus_action regardless of casting_time.
        expect(attackHandlers.dual_wielder_attack(makeFeature({ type: 'dual_wielder_attack' }), BASE_STATS)).toEqual({
            type: 'dual_wielder_attack',
            name: 'Test Feature',
            attacks: null,
            attackType: 'melee',
            cost: null,
            trigger: 'attack_action_with_light_weapon',
            action: 'bonus_action',
            casting_time: '1 bonus action',
            weaponRequirements: null,
            weaponRestriction: null,
            hasAutomation: true,
        })
        expect(attackHandlers.dual_wielder_attack(makeFeature({
            type: 'dual_wielder_attack',
            extraAttacks: 2,
            attackType: 'ranged',
            cost: '1d4',
            casting_time: '1 reaction',
            weaponRequirements: ['light'],
            weaponRestriction: 'one_handened',
        }), BASE_STATS)).toEqual({
            type: 'dual_wielder_attack',
            name: 'Test Feature',
            attacks: 2,
            attackType: 'ranged',
            cost: '1d4',
            trigger: 'attack_action_with_light_weapon',
            action: 'bonus_action',
            casting_time: '1 reaction',
            weaponRequirements: ['light'],
            weaponRestriction: 'one_handened',
            hasAutomation: true,
        })
    })
})

describe('attackHandlers – stealth_attack', () => {
    it('defaults to 1d6 passive cost and passes custom cost and casting time through', () => {
        expect(attackHandlers.stealth_attack(makeFeature({ type: 'stealth_attack' }), BASE_STATS)).toEqual({
            type: 'stealth_attack',
            name: 'Test Feature',
            cost: '1d6',
            casting_time: 'passive',
            hasAutomation: true,
        })
        expect(attackHandlers.stealth_attack(makeFeature({ type: 'stealth_attack', cost: '2d6', casting_time: '1 action' }), BASE_STATS)).toEqual({
            type: 'stealth_attack',
            name: 'Test Feature',
            cost: '2d6',
            casting_time: '1 action',
            hasAutomation: true,
        })
    })
})

describe('attackHandlers – war_bond_summon', () => {
    it('defaults to bonding 2 weapons as a bonus action and passes custom action, count, and casting time through', () => {
        expect(attackHandlers.war_bond_summon(makeFeature({ type: 'war_bond_summon' }), BASE_STATS)).toEqual({
            type: 'war_bond_summon',
            name: 'Test Feature',
            action: 'bonus_action',
            bondedWeaponCount: 2,
            casting_time: '1 bonus action',
            hasAutomation: true,
        })
        expect(attackHandlers.war_bond_summon(makeFeature({
            type: 'war_bond_summon',
            action: 'action',
            bondedWeaponCount: 3,
            casting_time: '1 reaction',
        }), BASE_STATS)).toEqual({
            type: 'war_bond_summon',
            name: 'Test Feature',
            action: 'action',
            bondedWeaponCount: 3,
            casting_time: '1 reaction',
            hasAutomation: true,
        })
    })
})