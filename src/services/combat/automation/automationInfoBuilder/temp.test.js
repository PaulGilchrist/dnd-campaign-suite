// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ── temp.test.js — automationInfoBuilder temp slice (lane #952 template) ──
// Unit home for the EXACT emitted info bytes of tempHandlers (temp.js):
// temporary-buff / temporary-hit-point feature automation rows → handler-input
// envelopes. 14 handlers, censused in the default loop. temp.js has ZERO
// imports — the module is pure (#791), so this lane runs zero mocks (no
// vi.mock paths here that could fail to intercept real source imports).
//
// Slice code-path map:
//   • temp_buff is the slice's ONLY playerStats reader (resolveTempBuffUsesMax
//     at temp.js:1: 'proficiency_bonus'→proficiency, '<class>_level'
//     case-insensitive match→level, else class.levels→level→0 ladder) and it
//     reads camelCase triggerOnRage while its list key is snake
//     (enemies_disadvantage_saves); options preserved verbatim (CLA-301).
//   • temp_hp_buff is the only feature-level reader (featName/description at
//     the feature ROOT, FT-046) and reads snake trigger_on_rage — camel
//     DROPS. living_legend reads all-snake, temp_buff reads camel
//     triggerOnRage: the cross-ignore directions are pinned in the
//     full-custom table.
//   • sacred_weapon / avenging_angel emit hardcoded type 'temp_buff';
//     sacred_weapon additionally hardcodes effect (declared effect DROPS);
//     dragon_wings' `uses ?? 1` preserves declared 0 while every || site
//     (temp_buff uses || null, dragon_wings hover || false) collapses falsy.
//   • holy_nimbus / cloak_of_shadows / peerless_athlete / revelation_in_flesh
//     / holy_aura / elder_champion / dark_ones_blessing / large_form are
//     per-field || fallbacks with hardcoded type/name/hasAutomation.
//
// TEMP HP APPLICATION / stacking math is EXECUTOR-owned — cited, never
// re-driven here (this lane pins BUILDER OUTPUT only):
//   • THP grant / replace-if-larger / damage absorb → automation/handlers/
//     buffs/tempHpService.js + automation/handlers/buffs/tempHpBuffHandler.*
//     .test.js (handle, multiTargetAlly, vitalityOfTheTree,
//     grantTempHpOnRage, mantleOfInspiration, bolsteringTreats) ·
//     temp_buff row toggle / choice-picker execution → components/char-sheet/
//     useCharActionsModalHandlers.buffs.test.js · CLA-301 sacred_weapon
//     collector fingerprint / fallThrough routing →
//     automationCollector.sacredWeapon.test.js · temp_hp_buff
//     healingStartOfTurn turn-start remap →
//     automationCollector.turnStartEffects.test.js +
//     automationCollector.coverage.test.js · type→rowType routing →
//     automationCollector.types.test.js · living_legend / holy_aura modifier
//     rows → automationModifiers.test.js · envelope assembly / facade
//     delegation → facade lane ../automationInfoBuilder.test.js.
//
// Old → new map (old file: 45 partial toMatchObject/toBe its → 4 tests):
//   per-handler 'returns correct structure with defaults' ×14 (toMatchObject
//     missed trigger/multiTarget/targets/resourceCost/freeFirstUseAfterLongRest
//     /featName/description/craftCount/craftTime keys)
//       → census guard + BARE exact-byte default loop (1)
//   per-handler 'passes through custom fields' ×14 + CLA-301 options ×2 +
//     snake_case-map its ×2 + 'coerces snake trigger_on_rage' + 'does not
//     mutate options' (reference identity = implementation detail, dropped)
//       → one full-custom exact table per handler, customs ≠ defaults (#954),
//         unread-key/unknownKey DROP + hardcoded-override pins (2)
//   temp_buff 'resolves uses' ×3 → usesMax resolver table on the REAL
//     resolver lines (class.levels precedence now distinguished vs old
//     indistinguishable 5-vs-5) (3)
//   coercion its (!! ×3, allyCount, extraEffect, dragon ?? / ||, hover)
//       → falsy-survivor pins at REAL operator sites only (#959: ?? vs ||,
//         numeric 0, truthy non-bool) (4). The 2026-12-11 pass DROPPED the
//         all-null collapse loop: every operator in temp.js (||, ??, !!)
//         treats null identically to undefined, so test (1) already pins
//         falsy→default and test (2) already pins the unknownKey/featName/
//         camel-twin drops — the loop added no distinct code path.
//   null-automation throw loop → REMOVED (2026-12-11): the null/undefined
//     contract is owned by the facade lane — buildAttackInfo guards
//     `if (!auto) return null` BEFORE dispatch (automationInfoBuilder.js:48)
//     and ../automationInfoBuilder.test.js pins it; handler-level toThrow is
//     unreachable via the only supported call path (psionic.test.js
//     precedent) and pins throw-instead-of-guard as an implementation detail.
//
// 2026-12-25 pass (structure kept — 4 tests, already minimum): re-verified all
//   14 default/custom envelopes byte-for-byte against temp.js (no drift) and
//   cross-checked disk data (hover always boolean; temp_buff `uses` on disk is
//   only 'proficiency_bonus'/'1'; all '_level' tokens lowercase — no source
//   defects). ONE STRENGTHEN: the usesMax resolver's name-match branch
//   (temp.js:5) was UNPINNED — a matching class without `levels` returns the
//   same value via the levels ladder, so deleting the branch kept the suite
//   green; the match case now carries levels:7 so the branch is load-bearing.
//   Fixed the resolver comment (only the class-name side is lowercased; the
//   old "case-insensitive" claim overstated the contract). Sibling scan:
//   automationInfoBuilder.test.js is delegation-only (pins no temp values),
//   rules-helpers.ft046-featname-threading.test.js covers the DOWNSTREAM
//   featName merge, automationCollector.sacredWeapon.test.js covers collector
//   routing — no duplicate coverage here to remove.

import { describe, it, expect } from 'vitest'
import { tempHandlers } from './temp.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

const NAME = 'Test Feature'

// Hand-derived exact envelopes for a bare feature makeFeature({ type })
// against BASE_STATS (level 5, proficiency 3, no `class`). Pins every default
// AND the full key set — extra/dropped keys fail (the old partial
// toMatchObject tables silently missed eight keys).
const BARE = {
    temp_buff: {
        // BATCH-D (lane G12d, owner ruling 2026-11-30, G12c-2=A): this is
        // G12c's annotated-KEPT '1_minute' pin, LAWFULLY FLIPPED — the 6
        // genuinely durationless type=temp_buff features (Shadow Step ×2
        // rulesets, Instinctive Pounce, Travel Along the Tree, Moonlight
        // Step, Adrenaline Rush, Blink Steps — disk rows author NO duration)
        // now render the ABSENT-display idiom ('') instead of a fabricated
        // default. Pass-through legs below keep authored bytes winning.
        type: 'temp_buff', name: NAME, effect: '', duration: '', action: 'bonus_action',
        recharge: 'long_rest', distance: '', extendedDistance: '', oncePerRage: false,
        bringAllies: false, allyCount: 0, teleportRange: '', enemiesDisadvantageSaves: [],
        triggerOnRage: false, distanceExpression: '', casting_time: '', trigger: null,
        uses: null, usesMax: null, multiTarget: false, targets: null, resourceCost: '',
        freeFirstUseAfterLongRest: false, options: [], hasAutomation: true
    },
    temp_hp_buff: {
        type: 'temp_hp_buff', name: NAME, featName: '', description: '', buffExpression: '',
        range: '60_ft', targets: 1, targetsExpression: '', bonusMovement: false, extraEffect: null,
        tempHpExpression: '', triggerOnRage: false, ongoingHealingExpression: '',
        healingStartOfTurn: false, healingRange: '', casting_time: '1 bonus action',
        includesSelf: false, multiTargetAlly: false, craftCount: null, craftTime: '',
        hasAutomation: true
    },
    sacred_weapon: {
        // G6d (lane G12c): '10_minutes' fallback killed — disk authors the
        // duration (2024 row is type temp_buff + effect sacred_weapon, no
        // disk row carries type 'sacred_weapon' at all); absent renders ''.
        type: 'temp_buff', name: NAME, effect: 'sacred_weapon', duration: '',
        resourceCost: '', options: [], casting_time: '', hasAutomation: true
    },
    avenging_angel: {
        // G6d (lane G12a): '10_minutes' fallback killed — it laundered the retired pre-W15
        // 5e byte (disk: 5e '1_hour' / 2024 '10_minutes', both authored); absent renders ''
        // (save.js/healing.js absent-display idiom).
        type: 'temp_buff', name: NAME, effect: 'avenging_angel', duration: '',
        action: 'bonus_action', flySpeed: 60, hover: false, auraRange: 'aura_of_protection',
        saveType: 'WIS', saveDc: 'ability', hasAutomation: true
    },
    holy_nimbus: {
        // G6d (lane G12c): '10_minutes' fallback killed — both rulesets
        // author the duration on disk; absent renders ''.
        type: 'holy_nimbus', name: NAME, duration: '', casting_time: '1_bonus_action',
        resourceCost: '', hasAutomation: true
    },
    cloak_of_shadows: {
        // G6d (lane G12c): '1_minute' fallback killed — 2024 disk authors
        // the duration; absent renders ''.
        type: 'cloak_of_shadows', name: NAME, effect: '', duration: '', hasAutomation: true
    },
    peerless_athlete: {
        // G6d (lane G12c): '1_hour' fallback killed — 2024 disk authors the
        // duration; absent renders ''.
        type: 'peerless_athlete', name: NAME, duration: '', casting_time: '1_bonus_action',
        resourceCost: 'channel_divinity', hasAutomation: true
    },
    dragon_wings: {
        // G6d (lane G12c): '1_hour' fallback killed — both rulesets author
        // the duration on disk; absent renders ''.
        type: 'dragon_wings', name: NAME, action: 'bonus_action', duration: '', flySpeed: 60,
        hover: false, uses: 1, recharge: 'long_rest', resourceCost: '', restoreCost: 3,
        hasAutomation: true
    },
    revelation_in_flesh: {
        // G6d (lane G12c): '10_minutes' fallback killed — 2024 disk authors
        // the duration; absent renders ''.
        type: 'revelation_in_flesh', name: NAME, options: [], duration: '',
        action: 'bonus_action', casting_time: '1 bonus action', hasAutomation: true
    },
    living_legend: {
        // G6d (lane G12c): '10_minutes' fallback killed — 2024 disk authors
        // the duration; absent renders ''.
        type: 'living_legend', name: NAME, duration: '', casting_time: '1 bonus action',
        unerringStrikeTrigger: 'attack_miss', unerringStrikeOncePerTurn: false,
        saveRerollTarget: 'saving_throw', charismaCheckAdvantage: false, hasAutomation: true
    },
    holy_aura: {
        // G6d (lane G12c): 'Concentration, up to 1 minute' fallback killed —
        // both rulesets author the duration on disk; absent renders ''.
        type: 'holy_aura', name: NAME, duration: '', auraRange: 30,
        casting_time: '1 action', hasAutomation: true
    },
    elder_champion: {
        // G6d (lane G12c): '1_minute' fallback killed — 2024 disk authors
        // the duration; absent renders ''.
        type: 'elder_champion', name: NAME, duration: '', casting_time: '1 bonus action',
        hasAutomation: true
    },
    dark_ones_blessing: {
        type: 'dark_ones_blessing', name: NAME, tempHpExpression: '', range: '10_ft',
        hasAutomation: true
    },
    large_form: {
        // G6d (lane G12c): '10_minutes' fallback killed — 2024 races.json
        // authors the duration; absent renders ''.
        type: 'large_form', name: NAME, duration: '', casting_time: '1_bonus_action',
        resourceCost: 'long_rest', hasAutomation: true
    }
}

const TYPES = Object.keys(BARE)

const build = (type, auto = {}, name = NAME) =>
    tempHandlers[type](makeFeature({ type, ...auto }, name), BASE_STATS)

describe('tempHandlers', () => {
    it('emits the exact default envelope for every handler (census of all 14)', () => {
        // Census (#952): a new temp handler added to neither table fails here.
        expect(Object.keys(tempHandlers).sort()).toEqual(TYPES.slice().sort())

        for (const type of TYPES) {
            expect(build(type), type).toEqual(BARE[type])
        }
    })

    it('copies declared fields verbatim, drops unread keys (all customs ≠ defaults)', () => {
        const cases = [
            {
                // temp_buff reads CAMEL triggerOnRage; snake trigger_on_rage and
                // camel enemiesDisadvantageSaves are UNREAD drops. uses:3 numeric
                // passes through || to uses AND usesMax (resolver guard-skip).
                feature: makeFeature({
                    type: 'temp_buff', effect: 'haste', duration: '10_minutes', action: 'action',
                    recharge: 'short_rest', distance: '30 ft', extendedDistance: '60 ft',
                    oncePerRage: true, bringAllies: true, allyCount: 3, teleportRange: '30 ft',
                    enemies_disadvantage_saves: ['goblins', 'undead'], triggerOnRage: true,
                    distanceExpression: 'level * 5', casting_time: '1 action', trigger: 'turn start',
                    uses: 3, multiTarget: true, targets: 2, resourceCost: 'ki points',
                    freeFirstUseAfterLongRest: true, options: [{ name: 'Option A' }],
                    enemiesDisadvantageSaves: ['leak?'], trigger_on_rage: false, unknownKey: 'leak?'
                }, 'Haste'),
                expected: {
                    ...BARE.temp_buff, name: 'Haste', effect: 'haste', duration: '10_minutes',
                    action: 'action', recharge: 'short_rest', distance: '30 ft',
                    extendedDistance: '60 ft', oncePerRage: true, bringAllies: true, allyCount: 3,
                    teleportRange: '30 ft', enemiesDisadvantageSaves: ['goblins', 'undead'],
                    triggerOnRage: true, distanceExpression: 'level * 5', casting_time: '1 action',
                    trigger: 'turn start', uses: 3, usesMax: 3, multiTarget: true, targets: 2,
                    resourceCost: 'ki points', freeFirstUseAfterLongRest: true,
                    options: [{ name: 'Option A' }]
                }
            },
            {
                // temp_hp_buff reads featName/description from the feature ROOT
                // (FT-046) — automation-level featName is an UNREAD drop; reads
                // snake trigger_on_rage (declared camel false is ignored).
                feature: {
                    name: 'Inspiring Leader',
                    featName: 'Inspiring Leader',
                    description: 'Rally bonus action',
                    automation: {
                        type: 'temp_hp_buff', buffExpression: '2d8', range: '30_ft', targets: 5,
                        targetsExpression: '3 + level', bonusMovement: true, extraEffect: 'speed_boost',
                        tempHpExpression: '1d10', trigger_on_rage: true,
                        ongoingHealingExpression: '1d6', healingStartOfTurn: true,
                        healingRange: '10_ft', casting_time: '1 action', includesSelf: true,
                        multiTargetAlly: true, craftCount: 2, craftTime: '1 hour',
                        triggerOnRage: false, featName: 'leak?', unknownKey: 'leak?'
                    }
                },
                expected: {
                    ...BARE.temp_hp_buff, name: 'Inspiring Leader', featName: 'Inspiring Leader',
                    description: 'Rally bonus action', buffExpression: '2d8', range: '30_ft',
                    targets: 5, targetsExpression: '3 + level', bonusMovement: true,
                    extraEffect: 'speed_boost', tempHpExpression: '1d10', triggerOnRage: true,
                    ongoingHealingExpression: '1d6', healingStartOfTurn: true,
                    healingRange: '10_ft', casting_time: '1 action', includesSelf: true,
                    multiTargetAlly: true, craftCount: 2, craftTime: '1 hour'
                }
            },
            {
                // sacred_weapon: effect and type are HARDCODED — declared
                // effect:'leak?' drops (hardcoded-override pin, CLA-301 row);
                // custom options copy verbatim.
                feature: makeFeature({
                    type: 'sacred_weapon', effect: 'leak?', duration: '1_minute',
                    resourceCost: 'divine favor', casting_time: '1 action',
                    options: [{ name: 'Radiant Damage', damageType: 'Radiant' }],
                    unknownKey: 'leak?'
                }, 'Sacred Weapon'),
                expected: {
                    ...BARE.sacred_weapon, name: 'Sacred Weapon', duration: '1_minute',
                    resourceCost: 'divine favor', casting_time: '1 action',
                    options: [{ name: 'Radiant Damage', damageType: 'Radiant' }]
                }
            },
            {
                // avenging_angel: emits type 'temp_buff'; every declared field
                // survives || untouched (saveDc:15 numeric ≠ default 'ability').
                feature: makeFeature({
                    type: 'avenging_angel', effect: 'custom_angel', duration: '1_minute',
                    action: 'action', flySpeed: 30, hover: true, auraRange: '30_ft',
                    saveType: 'CON', saveDc: 15, unknownKey: 'leak?'
                }, 'Avenging Angel'),
                expected: {
                    ...BARE.avenging_angel, name: 'Avenging Angel', effect: 'custom_angel',
                    duration: '1_minute', action: 'action', flySpeed: 30, hover: true,
                    auraRange: '30_ft', saveType: 'CON', saveDc: 15
                }
            },
            {
                feature: makeFeature({
                    type: 'holy_nimbus', duration: '1_minute', casting_time: '1 action',
                    resourceCost: 'channel divinity', unknownKey: 'leak?'
                }, 'Holy Nimbus'),
                expected: {
                    ...BARE.holy_nimbus, name: 'Holy Nimbus', duration: '1_minute',
                    casting_time: '1 action', resourceCost: 'channel divinity'
                }
            },
            {
                feature: makeFeature({
                    type: 'cloak_of_shadows', effect: 'invisibility', duration: '1_round',
                    unknownKey: 'leak?'
                }, 'Cloak of Shadows'),
                expected: {
                    ...BARE.cloak_of_shadows, name: 'Cloak of Shadows',
                    effect: 'invisibility', duration: '1_round'
                }
            },
            {
                feature: makeFeature({
                    type: 'peerless_athlete', duration: '1_minute', casting_time: '1 action',
                    resourceCost: 'sorcery points', unknownKey: 'leak?'
                }, 'Peerless Athlete'),
                expected: {
                    ...BARE.peerless_athlete, name: 'Peerless Athlete', duration: '1_minute',
                    casting_time: '1 action', resourceCost: 'sorcery points'
                }
            },
            {
                // dragon_wings custom: uses:2 survives `??`; every other ||
                // site propagates.
                feature: makeFeature({
                    type: 'dragon_wings', action: 'action', duration: '10_minutes', flySpeed: 90,
                    hover: true, uses: 2, recharge: 'short_rest', resourceCost: 'ki points',
                    restoreCost: 5, unknownKey: 'leak?'
                }, 'Dragon Wings'),
                expected: {
                    ...BARE.dragon_wings, name: 'Dragon Wings', action: 'action',
                    duration: '10_minutes', flySpeed: 90, hover: true, uses: 2,
                    recharge: 'short_rest', resourceCost: 'ki points', restoreCost: 5
                }
            },
            {
                feature: makeFeature({
                    type: 'revelation_in_flesh', options: [{ name: 'Option A' }],
                    duration: '1_minute', action: 'action', casting_time: '1 action',
                    unknownKey: 'leak?'
                }, 'Revelation in the Flesh'),
                expected: {
                    ...BARE.revelation_in_flesh, name: 'Revelation in the Flesh',
                    options: [{ name: 'Option A' }], duration: '1_minute', action: 'action',
                    casting_time: '1 action'
                }
            },
            {
                // living_legend reads ALL-snake inputs → camel outputs; the
                // declared camelCase twin leaks nothing.
                feature: makeFeature({
                    type: 'living_legend', duration: '1_minute', casting_time: '1 action',
                    unerring_strike_trigger: 'spell_miss', unerring_strike_once_per_turn: true,
                    save_reroll_target: 'ability_check', charisma_check_advantage: true,
                    unerringStrikeTrigger: 'leak?', unknownKey: 'leak?'
                }, 'Living Legend'),
                expected: {
                    ...BARE.living_legend, name: 'Living Legend', duration: '1_minute',
                    casting_time: '1 action', unerringStrikeTrigger: 'spell_miss',
                    unerringStrikeOncePerTurn: true, saveRerollTarget: 'ability_check',
                    charismaCheckAdvantage: true
                }
            },
            {
                feature: makeFeature({
                    type: 'holy_aura', duration: '10_minutes', auraRange: 60,
                    casting_time: '1 bonus action', unknownKey: 'leak?'
                }, 'Holy Aura'),
                expected: {
                    ...BARE.holy_aura, name: 'Holy Aura', duration: '10_minutes',
                    auraRange: 60, casting_time: '1 bonus action'
                }
            },
            {
                feature: makeFeature({
                    type: 'elder_champion', duration: '10_minutes', casting_time: '1 action',
                    unknownKey: 'leak?'
                }, 'Elder Champion'),
                expected: {
                    ...BARE.elder_champion, name: 'Elder Champion', duration: '10_minutes',
                    casting_time: '1 action'
                }
            },
            {
                feature: makeFeature({
                    type: 'dark_ones_blessing', tempHpExpression: '2d8', range: '15_ft',
                    unknownKey: 'leak?'
                }, "Dark One's Blessing"),
                expected: {
                    ...BARE.dark_ones_blessing, name: "Dark One's Blessing",
                    tempHpExpression: '2d8', range: '15_ft'
                }
            },
            {
                feature: makeFeature({
                    type: 'large_form', duration: '1_minute', casting_time: '1 action',
                    resourceCost: 'wild shape', unknownKey: 'leak?'
                }, 'Large Form'),
                expected: {
                    ...BARE.large_form, name: 'Large Form', duration: '1_minute',
                    casting_time: '1 action', resourceCost: 'wild shape'
                }
            }
        ]

        for (const { feature, expected } of cases) {
            expect(
                tempHandlers[feature.automation.type](feature, BASE_STATS),
                feature.name
            ).toEqual(expected)
        }
    })

    it('resolves temp_buff usesMax at the REAL resolver lines (slice\'s only playerStats reader)', () => {
        const buff = (uses, stats = BASE_STATS) =>
            tempHandlers.temp_buff(makeFeature({ type: 'temp_buff', uses }, NAME), stats)

        // 'proficiency_bonus' → proficiency 3; the token itself survives || verbatim.
        expect(buff('proficiency_bonus'), 'proficiency_bonus').toMatchObject({ uses: 'proficiency_bonus', usesMax: 3 })
        // Name match BEATS class.levels: matching class WITH levels:7 → level 5,
        // not 7. This is the only shape that makes the name-match branch
        // (temp.js:5) load-bearing — a matching class WITHOUT `levels` returns
        // the same 5 via the levels ladder, so the old 5-vs-5 case stayed green
        // even with the branch deleted (2026-12-25 pass). Only the class-name
        // side is lowercased; every disk '_level' token is lowercase (verified
        // against public/data).
        expect(buff('barbarian_level', { ...BASE_STATS, class: { name: 'Barbarian', levels: 7 } }), 'name match beats levels').toMatchObject({ uses: 'barbarian_level', usesMax: 5 })
        // Mismatch reads class.levels FIRST — 2 ≠ level 5.
        expect(buff('barbarian_level', { ...BASE_STATS, class: { name: 'Wizard', levels: 2 } }), 'levels precedence').toMatchObject({ usesMax: 2 })
        // ...then falls back to level, then 0.
        expect(buff('barbarian_level', { ...BASE_STATS, class: { name: 'Wizard' } }), 'level fallback').toMatchObject({ usesMax: 5 })
        expect(buff('barbarian_level', { level: 0 }), 'zero floor').toMatchObject({ usesMax: 0 })
        // Guard skip (no '_level' suffix, non-string): uses passes through and
        // usesMax mirrors it via `auto.uses || null`.
        expect(buff('free'), 'non-_level string').toMatchObject({ uses: 'free', usesMax: 'free' })
        expect(buff(3), 'number passthrough').toMatchObject({ uses: 3, usesMax: 3 })
    })

    it('pins falsy-survivor operator semantics at REAL sites (?? vs || vs !!)', () => {
        // ?? vs || (falsy survivors distinct #842): dragon_wings' `uses ?? 1`
        // preserves declared 0…
        expect(build('dragon_wings', { uses: 0 }).uses, '?? keeps 0').toBe(0)
        // …while temp_buff's uses || null collapses 0 → null (usesMax too).
        expect(build('temp_buff', { uses: 0 })).toMatchObject({ uses: null, usesMax: null })
        // || preserves truthy non-booleans — dragon_wings hover is NOT !!:
        expect(build('dragon_wings', { hover: 'yes' }).hover, 'truthy hover survives').toBe('yes')
        expect(build('dragon_wings', { hover: '' }).hover, "'' collapses").toBe(false)
        // avenging_angel saveDc is ?? not || (fixpass#541 census): NUMERIC 0
        // rides through to buildSaveDc as 0; only null/undefined take 'ability'.
        expect(build('avenging_angel', { saveDc: 0 }).saveDc, 'numeric 0 rides through').toBe(0)
        // !! sites coerce 1/'yes' → true, 0 → false (temp_buff triple +
        // living_legend snake pair).
        expect(build('temp_buff', { oncePerRage: 'yes', bringAllies: 1, triggerOnRage: 0 }))
            .toMatchObject({ oncePerRage: true, bringAllies: true, triggerOnRage: false })
        expect(build('living_legend', { unerring_strike_once_per_turn: 1, charisma_check_advantage: 0 }))
            .toMatchObject({ unerringStrikeOncePerTurn: true, charismaCheckAdvantage: false })
    })
})
