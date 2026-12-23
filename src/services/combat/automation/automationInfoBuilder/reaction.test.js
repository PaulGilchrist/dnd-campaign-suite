// @maintained-by-ai 2026-10-19
// ── reaction.test.js — automationInfoBuilder reaction slice (lane #952 template) ──
// reactionHandlers builder contract: census guard + exact bare defaults +
// full-custom passthrough + derived-numeric behavior + name/null-automation
// loops for all reaction handlers. Zero mocks (#791) — all handlers are pure.
//
// Builder family map (facade automationInfoBuilder.js spreads domain maps;
// unit lanes pin per-type values, facade lane pins delegation only):
//   • THIS FILE: the reactionHandlers in reaction.js — census (#952) so a
//     new handler cannot dodge the matrix, exact bare-default envelopes for
//     the self-owned handlers (toEqual catches extra/dropped keys the old
//     toHaveProperty loop could not), full-custom verbatim passthrough with
//     every custom value DIFFERENT from its default (#954 non-vacuity rule),
//     and the shared expression/scaling/??-vs-|| discriminators (#953).
//   • shield exact envelope (non-vacuous casting_time) → protection.test.js
//     (#954). #1147 (S81-F5): the protection slice died WITH its handler —
//     reactionHandlers.protection was deleted as production-dead (no disk row
//     in current or historical public/data ever carried automation "type":
//     "protection"; the synths + 2024 feat all route reaction_debuff) — its
//     census membership came off ENVELOPE_OWNED_ELSEWHERE below; the
//     deletion record lives inline at the reaction.js seam.
//   • interception exact default/full-custom envelopes (!! coercion, prof||0,
//     damageBonus labels) → interception.test.js (its synthetic prof 2 pins
//     non-vacuously; the BASE prof-3 bare leg here is the census pin) —
//     old interception full-custom/damageBonus dupes cut.
//   • interception runtime store writes → reactions/interceptionHandler.target
//     Effects.test.js (#948) — different module, cited not re-driven.
//
// Old → new map (old file: 16 registerStandardTests blocks ≈ 78 its):
//   defaults loops ×16 (toHaveProperty)   → census + BARE exact loop (test 1)
//   name loops ×16                        → single name loop (test 7)
//   throw loops ×16                     → single null-automation loop (test 8)
//   per-handler passthrough its ×13     → one full-custom exact table (test 2)
//   scaling/saveDc/uses_expression its  → expression resolution table (test 3)
//   acBonus clamp/scale + saveBonus its → CHA-derived test (test 4)
//   sentinel attack-selection its ×5    → one stats-table test (test 5)
//   (none)                              → NEW ?? vs || zero-preservation pins
//                                         (#953: searing keeps 0; others coerce)
//   protection custom + requiresShield, shield vacuous casting_time,
//   interception full-custom + damageBonus-prof → cut, citing owners above

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { reactionHandlers } from './reaction.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

const NAME = 'Test Feature'

// Handlers whose exact envelopes are owned by protection.test.js (#954);
// this lane pins only their census membership, name propagation and
// null-automation contract. All other handlers are pinned exactly below.
// #1147 (S81-F5): 'protection' left this list WITH its handler — the
// reactionHandlers.protection entry was deleted as production-dead (the #1141
// census: no disk row — and no row in git history — ever carried automation
// "type": "protection"); the census guard below fails on any drift.
const ENVELOPE_OWNED_ELSEWHERE = ['shield']

// Hand-derived exact envelopes for a bare feature makeFeature({ type })
// against BASE_STATS (level 5, proficiency 3, CHA 2, WIS 5, CON 3, STR 4).
// Pins every default, the full key set, name forwarding and hasAutomation.
const BARE = {
    reaction_bonus: {
        type: 'reaction_bonus',
        name: NAME,
        trigger: '',
        bonusExpression: '',
        condition: '',
        selfMovement: '',
        allyMovement: '',
        allyRange: '30 ft',
        noOAs: false,
        resourceCost: '',
        effect: '',
        saveType: '',
        saveDc: '',
        duration: '',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    reaction_damage: {
        type: 'reaction_damage',
        name: NAME,
        trigger: '',
        damageExpression: '',
        damageType: '',
        saveType: null,
        saveDc: null,
        saveAbility: 'WIS',
        alsoInflicts: null,
        resourceCost: null,
        range: '5_ft',
        casting_time: '1 reaction',
        effect: null,
        hasAutomation: true
    },
    reaction_debuff: {
        type: 'reaction_debuff',
        name: NAME,
        trigger: '',
        debuffExpression: '',
        subtractive: false,
        effect: '',
        uses_expression: '',
        usesMax: 0,
        recharge: 'long_rest',
        // #1141 (S78, owner ruling #10→(b)): the retired `|| '60_ft'` tail is
        // GONE — a bare row (no declared range) is the honest null absence +
        // the loud console face (the dedicated test below pins both). Every
        // healthy reaction_debuff producer authors range (Cutting Words '60 ft',
        // Warding Flare '30 ft', Branches of the Tree '30 ft', the Protection
        // feat '5 ft' — #1141 authors it).
        range: null,
        casting_time: '1 reaction',
        triggerTypes: ['attack_roll', 'damage_roll', 'ability_check'],
        hasAutomation: true
    },
    reaction_save: {
        type: 'reaction_save',
        name: NAME,
        trigger: '',
        saveType: 'WIS',
        saveDc: 'ability',
        saveAbility: 'CHA',
        condition: '',
        duration: '',
        range: '120_ft',
        casting_time: '1 reaction',
        target: 'different_creature',
        hasAutomation: true
    },
    shadowy_dodge: {
        type: 'shadowy_dodge',
        name: NAME,
        range: '30_ft',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    glorious_defense: {
        type: 'glorious_defense',
        name: NAME,
        acBonusExpression: 'Math.max(1, CHA modifier)',
        acBonus: 2,
        usesMax: 2,
        range: '10_ft',
        trigger: '',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    beguiling_defenses: {
        type: 'beguiling_defenses',
        name: NAME,
        saveType: 'WIS',
        saveDc: null,
        saveAbility: 'CHA',
        // Class A #1108 (the #1098 automation-row family, the #1106
        // searing_vengeance builder-face sibling in reaction.js): the retired
        // `|| 'Psychic'` fabrication is gone — the bare feature declares no
        // damageType, so the envelope carries the honest null absence. The
        // disk rows' declared 'Psychic' (classes.json + 2024/classes.json)
        // passes through verbatim (pinned in the full-custom table below);
        // the loud face is pinned by the dedicated test below.
        damageType: null,
        // Class A #1111-residual S47 face [d] (the #1111 face-[b] searing
        // masker idiom): the retired `|| 1` fabrication is gone — the bare
        // feature declares no uses, so the envelope carries the honest null
        // absence. BOTH disk rows' declared uses 1 pass through verbatim
        // (full-custom table below); the loud face is pinned by the dedicated
        // test below.
        uses: null,
        recharge: 'long_rest',
        pactMagicRecharge: false,
        casting_time: '1 reaction',
        hasAutomation: true
    },
    searing_vengeance: {
        type: 'searing_vengeance',
        name: NAME,
        healExpression: '',
        damageExpression: '',
        // Class A #1098 (the #1098 automation-row Radiant family, the B3-7
        // starry.js builder-face twin): the retired `|| 'Radiant'` fabrication
        // is gone — the bare feature declares no damageType, so the envelope
        // carries the honest null absence (this file's saveDc null idiom).
        // The disk row's declared 'Radiant' passes through verbatim (pinned
        // in the full-custom table below); the loud face is pinned by the
        // dedicated test below.
        damageType: null,
        // Class A #1111 face [b] (the upstream builder MASKER): the retired
        // `|| '30_ft'` / `|| '60_ft'` / `?? 1` tails and the usesMax mirror
        // are gone — the bare feature declares none of the four, so the
        // envelope carries the honest null absences; #1107's handler guards
        // (resolveAutomationRangeFeet / resolveRowUsesCap) are the loud
        // honest faces at press. The disk row's declared values pass through
        // verbatim (full-custom table below); the loud faces are pinned by
        // the dedicated test below.
        range: null,
        condition: 'blinded',
        conditionDuration: 'until_end_of_current_turn',
        trigger: 'death_save_by_ally_or_self',
        allyRange: null,
        uses: null,
        usesMax: null,
        recharge: 'long_rest',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    illusory_self: {
        type: 'illusory_self',
        name: NAME,
        trigger: 'attack_hit',
        // Class A #1111-residual S47 face [d] (the #1111 face-[b] searing
        // masker idiom): the retired `|| 1` fabrication is gone — the bare
        // feature declares no uses, so the envelope carries the honest null
        // absence. The sole disk row's (2024/classes.json Illusory Self)
        // declared uses 1 passes through verbatim (full-custom table below);
        // the loud face is pinned by the dedicated test below.
        uses: null,
        recharge: 'short_or_long_rest',
        spellSlotRestore: null,
        casting_time: '1 reaction',
        hasAutomation: true
    },
    reaction_counterspell: {
        type: 'reaction_counterspell',
        name: NAME,
        trigger: 'creature_casting_spell',
        saveType: 'CON',
        saveDc: 'ability',
        saveAbility: 'CHA',
        saveBonus: 13,
        range: '60 ft',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    lucky_point: {
        type: 'lucky_point',
        name: NAME,
        effect: 'advantage',
        target: 'd20',
        cost: 1,
        casting_time: 'reaction',
        hasAutomation: true
    },
    reaction_spell: {
        type: 'reaction_spell',
        name: NAME,
        trigger: '',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    sentinel_guardian: {
        type: 'sentinel_guardian',
        name: NAME,
        trigger: 'creature_disengages_or_hits_other_within_5ft',
        range: '5_ft',
        oaType: 'any_attack_miss_or_disengage',
        casting_time: '1 reaction',
        attack: null,
        hasAutomation: true
    },
    dread_ambush_damage: {
        type: 'dread_ambush_damage',
        name: NAME,
        trigger: '',
        // Class A #1111-residual S47 face [a] family completion (the Class C
        // identical-instance extension): the retired `resolveScaledExpr(...,
        // '2d6')` masker fabrication is gone — the bare feature declares no
        // damageExpression, so the envelope carries the honest null absence.
        // The sole disk row's (2024/classes.json Dread Ambush) declared '2d6'
        // passes through verbatim (scaling table below); the loud face is
        // pinned by the dedicated test below.
        damageExpression: null,
        // Class A #1111 face [a] (the #1098 automation-row family, this
        // file's own beguiling_defenses landed sibling): the retired
        // `|| 'Psychic'` default-blessing pin is flipped — the bare feature
        // declares no damageType, so the envelope carries the honest null
        // absence. The disk row's declared 'Psychic' passes through verbatim
        // (full-custom table below); the loud face is pinned by the dedicated
        // test below.
        damageType: null,
        oncePerTurn: false,
        uses_expression: '',
        usesMax: 1,
        recharge: 'long_rest',
        casting_time: '1 reaction',
        hasAutomation: true
    },
    interception: {
        type: 'interception',
        name: NAME,
        trigger: 'ally_within_5ft_attacked',
        range: '5_ft',
        damageExpression: '1d10',
        damageType: '',
        damageBonusExpression: 'proficiency_bonus',
        damageBonus: 3,
        requiresShield: false,
        casting_time: '1 reaction',
        hasAutomation: true
    }
}

describe('reactionHandlers', () => {
    // Class A #1098: the searing_vengeance builder console.errors when the
    // feature declares no damageType (the retired `|| 'Radiant'` default's
    // loud face). Several arms here build typeless searing_vengeance rows —
    // a per-test spy keeps the runs clean (the starry.test.js B3-7
    // precedent); the dedicated test below asserts the calls themselves.
    let consoleErrorSpy
    beforeEach(() => {
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    })
    afterEach(() => {
        consoleErrorSpy.mockRestore()
    })

    it('emits the exact default envelope for every self-owned handler (census)', () => {
        // Census (#952): a new reaction handler added to neither table fails here.
        expect(Object.keys(reactionHandlers).sort()).toEqual(
            [...Object.keys(BARE), ...ENVELOPE_OWNED_ELSEWHERE].sort()
        )

        for (const [type, expected] of Object.entries(BARE)) {
            expect(reactionHandlers[type](makeFeature({ type }), BASE_STATS), type).toEqual(expected)
        }
    })

    // Class A #1098 (the #1098 automation-row Radiant family, the B3-7
    // starry.js builder-face twin): the retired `|| 'Radiant'` default is
    // GONE — missing/falsy is loud + honest, declared passes verbatim.
    // #1111 face [b]: the fixtures declare the disk row's OTHER faces
    // (range/allyRange/uses/usesMax) so the console.error counts isolate the
    // damageType face — the four new builder guards each own their loud face
    // in the dedicated test below.
    it('searing_vengeance damageType: missing/falsy is loud + honest null, declared passes verbatim, never fabricated', () => {
        const build = (auto) => reactionHandlers.searing_vengeance(makeFeature(auto, 'Searing Vengeance'), BASE_STATS)
        const diskFaces = { range: '30_ft', allyRange: '60_ft', uses: 1, usesMax: 1 }

        // Declared: verbatim pass-through, NO loud face (the production path —
        // the sole disk row, 2024/classes.json Searing Vengeance, declares
        // 'Radiant').
        const declared = build({ type: 'searing_vengeance', damageType: 'Radiant', ...diskFaces })
        expect(declared.damageType).toBe('Radiant')
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest null absence.
        const missing = build({ type: 'searing_vengeance', ...diskFaces })
        expect(missing.damageType).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // Falsy '': loud + the honest null (the old || site collapsed it to
        // the fabricated 'Radiant').
        const empty = build({ type: 'searing_vengeance', damageType: '', ...diskFaces })
        expect(empty.damageType).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

        // The fabricated default is gone from every corrupt shape.
        for (const env of [missing, empty]) {
            expect(env.damageType).not.toBe('Radiant')
        }
    })

    // Class A #1111 face [b] (the upstream builder MASKER): the retired
    // `|| '30_ft'` / `|| '60_ft'` / `?? 1` tails and the usesMax MIRROR are
    // GONE — they fabricated game values AND masked corrupt rows BEFORE
    // #1107's landed handler guards (resolveAutomationRangeFeet /
    // resolveRowUsesCap fire only on honest absence — a masked row sailed
    // through). Declared rides verbatim (?? keeps a declared 0 — #953);
    // missing is loud + honest null. Corrupt-but-declared STRINGS ride
    // verbatim (the handler's resolveAutomationRangeFeet is the loud parse
    // face — the builder seam guards absence, the handler guards
    // parseability); non-strings count as absent (this file's damageType
    // string-face idiom).
    it('searing_vengeance range/allyRange/uses/usesMax: declared verbatim, missing loud + honest null, the maskers gone', () => {
        const build = (auto) => reactionHandlers.searing_vengeance(makeFeature(auto, 'Searing Vengeance'), BASE_STATS)
        const diskRow = { type: 'searing_vengeance', damageType: 'Radiant', range: '30_ft', allyRange: '60_ft', uses: 1, usesMax: 1 }

        // Declared (disk-row shape): every face verbatim, silent.
        const declared = build(diskRow)
        expect(declared.range).toBe('30_ft')
        expect(declared.allyRange).toBe('60_ft')
        expect(declared.uses).toBe(1)
        expect(declared.usesMax).toBe(1)
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Each face missing in turn: loud + the honest null (the old tails
        // fabricated '30_ft' / '60_ft' / 1 / 1).
        const noRange = build({ ...diskRow, range: undefined })
        expect(noRange.range).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
        const noAllyRange = build({ ...diskRow, allyRange: undefined })
        expect(noAllyRange.allyRange).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)
        const noUses = build({ ...diskRow, uses: undefined })
        expect(noUses.uses).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(3)
        const noUsesMax = build({ ...diskRow, usesMax: undefined })
        expect(noUsesMax.usesMax).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(4)

        // Clear the accumulated missing-face calls — the faces below are all
        // SILENT except the final non-string arm.
        consoleErrorSpy.mockClear()

        // The usesMax mirror is retired WITH the masker: the row's OWN
        // usesMax declaration is the cap face — a divergent `uses` never
        // overrides it (the mirror derived the cap from `uses`).
        const divergent = build({ ...diskRow, uses: 2, usesMax: 3 })
        expect(divergent.uses).toBe(2)
        expect(divergent.usesMax).toBe(3)
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // A declared 0 rides (?? preserves 0 — #953); the handler's
        // resolveRowUsesCap refuses a 0 cap (needs >= 1) — the honest face
        // at press, never a fabricated single use.
        const zeroCap = build({ ...diskRow, uses: 0, usesMax: 0 })
        expect(zeroCap.uses).toBe(0)
        expect(zeroCap.usesMax).toBe(0)
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Corrupt-but-declared strings ride verbatim (the handler's
        // resolveAutomationRangeFeet is the loud parse face) …
        const unparseable = build({ ...diskRow, range: 'somewhere' })
        expect(unparseable.range).toBe('somewhere')
        expect(consoleErrorSpy).not.toHaveBeenCalled()
        // … while a non-string counts as absent (loud + null — the
        // damageType string-face idiom).
        const numericRange = build({ ...diskRow, range: 60 })
        expect(numericRange.range).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    // No-fallback law (charter Class A — fixpass#1141 S78, the owner-ruled
    // #10→(b) Protection-lane redefinition, the entangled pair's builder
    // half): the retired `|| '60_ft'` tail is GONE — it fabricated a 60-ft
    // gate for a row that declared none AND masked the corrupt row BEFORE
    // reactionDebuffHandler's validate-first guard could see it (the #1111
    // face-[b] masker lesson; the handler's `: 5` twin retired in the SAME
    // change). Census: every healthy reaction_debuff producer AUTHORS range
    // (Cutting Words '60 ft' ×2 rulesets, Warding Flare '30 ft' #1122,
    // Branches of the Tree '30 ft', the Protection feat '5 ft' — #1141), so
    // the tail is corrupt-only: declared rides verbatim (corrupt-but-declared
    // strings ride to the handler's parse guard), missing/falsy/non-string →
    // the honest null absence + console-only loudness.
    it('reaction_debuff range: declared verbatim, missing/falsy/non-string loud + honest null, the 60_ft masker gone', () => {
        const build = (auto) => reactionHandlers.reaction_debuff(makeFeature(auto, 'Blessed Defender'), BASE_STATS)

        // Declared: verbatim pass-through, NO loud face (the production path —
        // every disk row authors its range).
        const declared = build({ type: 'reaction_debuff', range: '5 ft', effect: 'disadvantage_on_attacks_vs_ally' })
        expect(declared.range).toBe('5 ft')
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest null absence (the old tail
        // fabricated '60_ft').
        const missing = build({ type: 'reaction_debuff', effect: 'disadvantage_on_attacks_vs_ally' })
        expect(missing.range).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // Falsy '': loud + the honest null.
        const empty = build({ type: 'reaction_debuff', range: '', effect: 'disadvantage_on_attacks_vs_ally' })
        expect(empty.range).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

        // Blank string: loud + the honest null (the trim-checked string-face
        // idiom — this file's damageType sibling).
        const blank = build({ type: 'reaction_debuff', range: '   ', effect: 'disadvantage_on_attacks_vs_ally' })
        expect(blank.range).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(3)

        // Non-string counts as absent (loud + null — the string-face idiom).
        const numeric = build({ type: 'reaction_debuff', range: 60, effect: 'disadvantage_on_attacks_vs_ally' })
        expect(numeric.range).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(4)

        // Corrupt-but-declared strings ride verbatim (the handler's
        // resolveAttacksVsAllyRangeFeet is the loud parse face at press — the
        // builder seam guards absence, the handler guards parseability).
        consoleErrorSpy.mockClear()
        const unparseable = build({ type: 'reaction_debuff', range: 'somewhere', effect: 'disadvantage_on_attacks_vs_ally' })
        expect(unparseable.range).toBe('somewhere')
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // The fabricated default is gone from every corrupt shape.
        for (const env of [missing, empty, blank, numeric]) {
            expect(env.range).not.toBe('60_ft')
        }
    })

    // Class A #1111 face [a] (the #1098 automation-row family, this file's
    // own beguiling_defenses landed sibling): the retired `|| 'Psychic'`
    // default is GONE — missing/falsy is loud + honest, declared passes
    // verbatim. The sole disk row (2024/classes.json Dread Ambush — the only
    // ruleset that authors this feature) declares 'Psychic'. The fixtures
    // declare the disk row's OTHER faces (damageExpression "2d6" — S47 face
    // [a] family completion added the loud damageExpression face) so the
    // console.error counts isolate the damageType face.
    it('dread_ambush_damage damageType: missing/falsy is loud + honest null, declared passes verbatim, never fabricated', () => {
        const build = (auto) => reactionHandlers.dread_ambush_damage(makeFeature(auto, 'Dread Ambush'), BASE_STATS)
        const diskFaces = { damageExpression: '2d6' }

        // Declared: verbatim pass-through, NO loud face (the production path).
        const declared = build({ type: 'dread_ambush_damage', damageType: 'Psychic', ...diskFaces })
        expect(declared.damageType).toBe('Psychic')
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest null absence.
        const missing = build({ type: 'dread_ambush_damage', ...diskFaces })
        expect(missing.damageType).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // Falsy '': loud + the honest null (the old || site collapsed it to
        // the fabricated 'Psychic').
        const empty = build({ type: 'dread_ambush_damage', damageType: '', ...diskFaces })
        expect(empty.damageType).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

        // The fabricated default is gone from every corrupt shape.
        for (const env of [missing, empty]) {
            expect(env.damageType).not.toBe('Psychic')
        }
    })

    // Class A #1111-residual S47 face [a] family completion (the Class C
    // identical-instance extension — the #1111 face-[b] masker lesson): the
    // retired `resolveScaledExpr(..., '2d6')` masker is GONE — it fabricated
    // '2d6' for a row that declared no damageExpression AND masked the corrupt
    // row BEFORE the handler's landed row-face guard (resolveDreadAmbushRowFaces
    // — damage_expression_missing) could see it. The sole disk row DECLARES
    // "2d6", so the fallback is corrupt-only: missing is loud + honest null,
    // declared rides verbatim, scaling entries (the row's OWN authored
    // expressions) still override by level.
    it('dread_ambush_damage damageExpression: missing is loud + honest null, declared verbatim, the 2d6 masker gone', () => {
        const build = (auto) => reactionHandlers.dread_ambush_damage(makeFeature(auto, 'Dread Ambush'), BASE_STATS)
        const diskFaces = { damageType: 'Psychic' }

        // Declared: verbatim pass-through, NO loud face (the production path —
        // the sole disk row declares "2d6").
        const declared = build({ type: 'dread_ambush_damage', damageExpression: '2d6', ...diskFaces })
        expect(declared.damageExpression).toBe('2d6')
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest null absence (the old
        // masker fabricated '2d6' here).
        const missing = build({ type: 'dread_ambush_damage', ...diskFaces })
        expect(missing.damageExpression).toBeNull()
        expect(missing.damageExpression).not.toBe('2d6')
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // Falsy '': loud + the honest null.
        const empty = build({ type: 'dread_ambush_damage', damageExpression: '', ...diskFaces })
        expect(empty.damageExpression).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

        // Scaling still overrides by level on a DECLARED base (the disk row's
        // own authored scaling — not a fabrication face).
        const scaled = reactionHandlers.dread_ambush_damage(
            makeFeature({ type: 'dread_ambush_damage', damageExpression: '2d6', scaling: { 11: '2d8' }, ...diskFaces }, 'Dread Ambush'),
            { ...BASE_STATS, level: 11 }
        )
        expect(scaled.damageExpression).toBe('2d8')
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

        // A scaling-only row at a level BELOW every threshold has no authored
        // base — honest null + loud (the handler refuses damage_expression_missing).
        const scalingOnly = reactionHandlers.dread_ambush_damage(
            makeFeature({ type: 'dread_ambush_damage', scaling: { 11: '2d8' }, ...diskFaces }, 'Dread Ambush'),
            BASE_STATS
        )
        expect(scalingOnly.damageExpression).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(3)
    })

    // Class A #1108 (the #1098 automation-row family, the #1106
    // searing_vengeance builder-face sibling in THIS file): the retired
    // `|| 'Psychic'` default is GONE — missing/falsy is loud + honest,
    // declared passes verbatim (both disk rows declare 'Psychic'). The
    // fixtures declare the disk rows' OTHER faces (uses 1 — S47 face [d]
    // added the loud uses face) so the console.error counts isolate the
    // damageType face.
    it('beguiling_defenses damageType: missing/falsy is loud + honest null, declared passes verbatim, never fabricated', () => {
        const build = (auto) => reactionHandlers.beguiling_defenses(makeFeature(auto, 'Beguiling Defenses'), BASE_STATS)
        const diskFaces = { uses: 1 }

        // Declared: verbatim pass-through, NO loud face (the production path —
        // both disk rows, classes.json + 2024/classes.json, declare 'Psychic').
        const declared = build({ type: 'beguiling_defenses', damageType: 'Psychic', ...diskFaces })
        expect(declared.damageType).toBe('Psychic')
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest null absence.
        const missing = build({ type: 'beguiling_defenses', ...diskFaces })
        expect(missing.damageType).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // Falsy '': loud + the honest null (the old || site collapsed it to
        // the fabricated 'Psychic').
        const empty = build({ type: 'beguiling_defenses', damageType: '', ...diskFaces })
        expect(empty.damageType).toBeNull()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(2)

        // The fabricated default is gone from every corrupt shape.
        for (const env of [missing, empty]) {
            expect(env.damageType).not.toBe('Psychic')
        }
    })

    // Class A #1111-residual S47 face [d] (the #1111 face-[b] searing masker
    // idiom): the retired `|| 1` tail is GONE — missing is loud + honest null,
    // declared rides verbatim (?? keeps a declared 0 — #953). BOTH disk rows
    // (classes.json + 2024/classes.json Beguiling Defenses) declare uses 1.
    it('beguiling_defenses uses: declared verbatim, missing loud + honest null, never fabricated', () => {
        const build = (auto) => reactionHandlers.beguiling_defenses(makeFeature(auto, 'Beguiling Defenses'), BASE_STATS)
        const diskFaces = { damageType: 'Psychic' }

        // Declared (disk-row shape): verbatim, silent.
        const declared = build({ type: 'beguiling_defenses', uses: 1, ...diskFaces })
        expect(declared.uses).toBe(1)
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest null (the old tail
        // fabricated 1 here).
        const missing = build({ type: 'beguiling_defenses', ...diskFaces })
        expect(missing.uses).toBeNull()
        expect(missing.uses).not.toBe(1)
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // A declared 0 rides (?? preserves 0 — #953); the handler's uses gate
        // is the honest face at press — never a fabricated single use.
        const zero = build({ type: 'beguiling_defenses', uses: 0, ...diskFaces })
        expect(zero.uses).toBe(0)
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    // Class A #1111-residual S47 face [d] (the #1111 face-[b] searing masker
    // idiom): the retired `|| 1` tail is GONE — missing is loud + honest null,
    // declared rides verbatim (?? keeps a declared 0 — #953). The sole disk row
    // (2024/classes.json Illusory Self — the only ruleset that authors this
    // feature) declares uses 1.
    it('illusory_self uses: declared verbatim, missing loud + honest null, never fabricated', () => {
        const build = (auto) => reactionHandlers.illusory_self(makeFeature(auto, 'Illusory Self'), BASE_STATS)

        // Declared (disk-row shape): verbatim, silent.
        const declared = build({ type: 'illusory_self', uses: 1 })
        expect(declared.uses).toBe(1)
        expect(consoleErrorSpy).not.toHaveBeenCalled()

        // Missing: loud console.error + the honest null (the old tail
        // fabricated 1 here).
        const missing = build({ type: 'illusory_self' })
        expect(missing.uses).toBeNull()
        expect(missing.uses).not.toBe(1)
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)

        // A declared 0 rides (?? preserves 0 — #953); the handler's uses gate
        // is the honest face at press — never a fabricated single use.
        const zero = build({ type: 'illusory_self', uses: 0 })
        expect(zero.uses).toBe(0)
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    it('copies every custom field verbatim into the exact envelope (#954: all values differ from defaults)', () => {
        // interception full-custom is owned by interception.test.js — not re-driven.
        const cases = [
            {
                feature: makeFeature({
                    type: 'reaction_bonus',
                    trigger: 'after_ally_hit',
                    bonusExpression: '+1d4+2',
                    condition: 'target_within_5ft',
                    selfMovement: '15 ft',
                    allyMovement: '20 ft',
                    allyRange: '60 ft',
                    noOAs: true,
                    resourceCost: '1 ki point',
                    effect: 'push_back',
                    saveType: 'STR',
                    saveDc: 15,
                    duration: '2_rounds',
                    casting_time: 'free reaction'
                }, 'Riposte Bonus'),
                expected: {
                    ...BARE.reaction_bonus,
                    name: 'Riposte Bonus',
                    trigger: 'after_ally_hit',
                    bonusExpression: '+1d4+2',
                    condition: 'target_within_5ft',
                    selfMovement: '15 ft',
                    allyMovement: '20 ft',
                    allyRange: '60 ft',
                    noOAs: true,
                    resourceCost: '1 ki point',
                    effect: 'push_back',
                    saveType: 'STR',
                    saveDc: 15,
                    duration: '2_rounds',
                    casting_time: 'free reaction'
                }
            },
            {
                feature: makeFeature({
                    type: 'reaction_damage',
                    trigger: 'after_ally_damaged',
                    damageExpression: '4d8',
                    damageType: 'Necrotic',
                    saveType: 'DEX',
                    saveDc: 17,
                    saveAbility: 'INT',
                    alsoInflicts: 'restrained',
                    resourceCost: '1 superiority die',
                    range: '30_ft',
                    effect: 'knock_prone',
                    casting_time: '2 reactions'
                }, 'Vengeance Strike'),
                expected: {
                    ...BARE.reaction_damage,
                    name: 'Vengeance Strike',
                    trigger: 'after_ally_damaged',
                    damageExpression: '4d8',
                    damageType: 'Necrotic',
                    saveType: 'DEX',
                    saveDc: 17,
                    saveAbility: 'INT',
                    alsoInflicts: 'restrained',
                    resourceCost: '1 superiority die',
                    range: '30_ft',
                    effect: 'knock_prone',
                    casting_time: '2 reactions'
                }
            },
            {
                // uses_expression is copied AND evaluated into usesMax.
                feature: makeFeature({
                    type: 'reaction_debuff',
                    trigger: 'after_attack_miss',
                    debuffExpression: '-1d4',
                    subtractive: true,
                    effect: 'disadvantage',
                    uses_expression: 'level',
                    recharge: 'short_rest',
                    range: '30_ft',
                    casting_time: 'free reaction'
                }, 'Hexing Retort'),
                expected: {
                    ...BARE.reaction_debuff,
                    name: 'Hexing Retort',
                    trigger: 'after_attack_miss',
                    debuffExpression: '-1d4',
                    subtractive: true,
                    effect: 'disadvantage',
                    uses_expression: 'level',
                    usesMax: 5,
                    recharge: 'short_rest',
                    range: '30_ft',
                    casting_time: 'free reaction'
                }
            },
            {
                feature: makeFeature({
                    type: 'reaction_save',
                    trigger: 'ally_save_fails',
                    saveType: 'CON',
                    saveDc: 18,
                    saveAbility: 'INT',
                    condition: 'frightened',
                    duration: '3_rounds',
                    range: '30_ft',
                    target: 'self',
                    casting_time: 'free reaction'
                }, 'Warding Word'),
                expected: {
                    ...BARE.reaction_save,
                    name: 'Warding Word',
                    trigger: 'ally_save_fails',
                    saveType: 'CON',
                    saveDc: 18,
                    saveAbility: 'INT',
                    condition: 'frightened',
                    duration: '3_rounds',
                    range: '30_ft',
                    target: 'self',
                    casting_time: 'free reaction'
                }
            },
            {
                feature: makeFeature({ type: 'shadowy_dodge', range: '60_ft', casting_time: 'immediate' }, 'Shadow Fade'),
                expected: { ...BARE.shadowy_dodge, name: 'Shadow Fade', range: '60_ft', casting_time: 'immediate' }
            },
            {
                // acBonus/usesMax stay CHA-derived (2) despite custom labels.
                feature: makeFeature({
                    type: 'glorious_defense',
                    range: '15_ft',
                    trigger: 'after_attack_missed',
                    casting_time: 'immediate'
                }, 'Glorious Defense'),
                expected: {
                    ...BARE.glorious_defense,
                    name: 'Glorious Defense',
                    range: '15_ft',
                    trigger: 'after_attack_missed',
                    casting_time: 'immediate'
                }
            },
            {
                // numeric saveDc copied verbatim (the 'ability' leg is in test 3).
                feature: makeFeature({
                    type: 'beguiling_defenses',
                    saveType: 'CON',
                    saveDc: 15,
                    saveAbility: 'INT',
                    damageType: 'Thunder',
                    uses: 3,
                    recharge: 'short_rest',
                    pactMagicRecharge: true,
                    casting_time: 'immediate'
                }, 'Beguiling defenses'),
                expected: {
                    ...BARE.beguiling_defenses,
                    name: 'Beguiling defenses',
                    saveType: 'CON',
                    saveDc: 15,
                    saveAbility: 'INT',
                    damageType: 'Thunder',
                    uses: 3,
                    recharge: 'short_rest',
                    pactMagicRecharge: true,
                    casting_time: 'immediate'
                }
            },
            {
                // Class A #1111 face [b]: the usesMax MIRROR is retired with
                // the masker — the row's OWN usesMax declaration is the cap
                // face (divergent from `uses` here, proving verbatim-per-face:
                // uses 2, usesMax 3). The uses:0 ?? leg is pinned in the
                // zero-value test below.
                feature: makeFeature({
                    type: 'searing_vengeance',
                    healExpression: '2d8',
                    damageExpression: '3d6',
                    damageType: 'Fire',
                    range: '60_ft',
                    condition: 'burning',
                    conditionDuration: '1_round',
                    trigger: 'ally_death',
                    allyRange: '30_ft',
                    uses: 2,
                    usesMax: 3,
                    recharge: 'short_rest',
                    casting_time: 'immediate'
                }, 'Searing Vengeance'),
                expected: {
                    ...BARE.searing_vengeance,
                    name: 'Searing Vengeance',
                    healExpression: '2d8',
                    damageExpression: '3d6',
                    damageType: 'Fire',
                    range: '60_ft',
                    condition: 'burning',
                    conditionDuration: '1_round',
                    trigger: 'ally_death',
                    allyRange: '30_ft',
                    uses: 2,
                    usesMax: 3,
                    recharge: 'short_rest',
                    casting_time: 'immediate'
                }
            },
            {
                feature: makeFeature({
                    type: 'illusory_self',
                    trigger: 'missed_attack',
                    uses: 2,
                    recharge: 'long_rest',
                    spellSlotRestore: 1,
                    casting_time: 'immediate'
                }, 'Illusory Self'),
                expected: {
                    ...BARE.illusory_self,
                    name: 'Illusory Self',
                    trigger: 'missed_attack',
                    uses: 2,
                    recharge: 'long_rest',
                    spellSlotRestore: 1,
                    casting_time: 'immediate'
                }
            },
            {
                // saveBonus stays fixed by the builder (8 + CHA 2 + prof 3).
                feature: makeFeature({
                    type: 'reaction_counterspell',
                    trigger: 'spell_cast_in_range',
                    saveType: 'WIS',
                    saveDc: 15,
                    saveAbility: 'INT',
                    range: '120 ft',
                    casting_time: 'immediate'
                }, 'Counterspell'),
                expected: {
                    ...BARE.reaction_counterspell,
                    name: 'Counterspell',
                    trigger: 'spell_cast_in_range',
                    saveType: 'WIS',
                    saveDc: 15,
                    saveAbility: 'INT',
                    range: '120 ft',
                    casting_time: 'immediate'
                }
            },
            {
                feature: makeFeature({
                    type: 'lucky_point',
                    effect: 'reroll',
                    target: 'attack_roll',
                    cost: 2,
                    casting_time: 'bonus action'
                }, 'Lucky Point'),
                expected: {
                    ...BARE.lucky_point,
                    name: 'Lucky Point',
                    effect: 'reroll',
                    target: 'attack_roll',
                    cost: 2,
                    casting_time: 'bonus action'
                }
            },
            {
                feature: makeFeature({ type: 'reaction_spell', trigger: 'after_spell_cast', casting_time: 'free reaction' }, 'Counterspell Slot'),
                expected: { ...BARE.reaction_spell, name: 'Counterspell Slot', trigger: 'after_spell_cast', casting_time: 'free reaction' }
            },
            {
                // oncePerTurn rides !! — declared true copies through.
                feature: makeFeature({
                    type: 'dread_ambush_damage',
                    trigger: 'surprise_round',
                    damageType: 'Necrotic',
                    oncePerTurn: true,
                    recharge: 'short_rest',
                    casting_time: 'immediate'
                }, 'Dread Ambusher'),
                expected: {
                    ...BARE.dread_ambush_damage,
                    name: 'Dread Ambusher',
                    trigger: 'surprise_round',
                    damageType: 'Necrotic',
                    oncePerTurn: true,
                    recharge: 'short_rest',
                    casting_time: 'immediate'
                }
            },
            {
                // oaType/trigger/range custom; no attacks on BASE_STATS → attack null.
                feature: makeFeature({
                    type: 'sentinel_guardian',
                    trigger: 'after_miss',
                    range: '10_ft',
                    oaType: 'missed_attack',
                    casting_time: 'immediate'
                }, 'Sentinel Guardian'),
                expected: {
                    ...BARE.sentinel_guardian,
                    name: 'Sentinel Guardian',
                    trigger: 'after_miss',
                    range: '10_ft',
                    oaType: 'missed_attack',
                    casting_time: 'immediate'
                }
            }
        ]

        for (const { feature, expected } of cases) {
            expect(reactionHandlers[feature.automation.type](feature, BASE_STATS), feature.name).toEqual(expected)
        }
    })

    it('resolves expressions to numbers and applies level scaling at boundaries', () => {
        // Damage scaling (resolveScaledExpr, two handlers with different fallbacks).
        const scalingCases = [
            ['reaction_damage', '1d6', { 5: '2d6', 11: '3d6' }, ['1d6', '2d6', '3d6']],
            ['dread_ambush_damage', '2d6', { 5: '3d6', 11: '4d6' }, ['2d6', '3d6', '4d6']]
        ]
        for (const [type, base, scaling, expectedByLevel] of scalingCases) {
            const feature = makeFeature({ type, damageExpression: base, scaling })
            const byLevel = [1, 5, 11].map(level =>
                reactionHandlers[type](feature, { ...BASE_STATS, level }).damageExpression
            )
            expect(byLevel, type).toEqual(expectedByLevel)
        }

        // saveDc: numeric wins over expression; 'ability' derives from saveAbility
        // (default WIS 8+5+3=16, CON 8+3+3=14); expression only when saveDc falsy.
        const dc = (auto) => reactionHandlers.reaction_damage(makeFeature({ type: 'reaction_damage', ...auto }), BASE_STATS).saveDc
        expect(dc({ saveDcExpression: 'proficiency_bonus' })).toBe(3)
        expect(dc({ saveDc: 'ability' })).toBe(16)
        expect(dc({ saveDc: 'ability', saveAbility: 'CON' })).toBe(14)
        expect(dc({ saveDc: 18, saveDcExpression: 'proficiency_bonus' })).toBe(18)
        // authored 0 rides both reaction saveDc faces (#495 — fixpass#647): the
        // resolver's typeof leg keeps a declared numeric 0 at 0. MUTANT NOTE:
        // reverting resolveReactionSaveDc to `saveDc || null` reddens this pin.
        expect(dc({ saveDc: 0 })).toBe(0)

        // beguiling_defenses computes its own DC from saveAbility (default CHA 13).
        const bdc = (saveAbility) => reactionHandlers.beguiling_defenses(
            makeFeature({ type: 'beguiling_defenses', saveDc: 'ability', saveAbility }), BASE_STATS
        ).saveDc
        expect(bdc(undefined)).toBe(13)
        expect(bdc('STR')).toBe(15)
        // the else-leg's typeof passthrough keeps an authored 0 at 0 — never
        // null into buildSaveDc's DC-10 error leg (#495 — fixpass#647, the
        // charm_person-exception sibling idiom). MUTANT NOTE: reverting the
        // else-leg to `auto.saveDc || null` reddens this pin.
        expect(reactionHandlers.beguiling_defenses(
            makeFeature({ type: 'beguiling_defenses', saveDc: 0 }), BASE_STATS
        ).saveDc).toBe(0)

        // uses_expression → usesMax, both consumers (absent-expression fallbacks
        // 0 and 1 are pinned in BARE).
        const usesMax = (type) => reactionHandlers[type](makeFeature({ type, uses_expression: 'proficiency_bonus' }), BASE_STATS).usesMax
        expect(usesMax('reaction_debuff')).toBe(3)
        expect(usesMax('dread_ambush_damage')).toBe(3)
        expect(reactionHandlers.reaction_debuff(makeFeature({ type: 'reaction_debuff', uses_expression: 'level' }), BASE_STATS).usesMax).toBe(5)
    })

    it('derives CHA-based bonuses and clamps the Charisma minimum', () => {
        const glorious = (stats) => reactionHandlers.glorious_defense(makeFeature({ type: 'glorious_defense' }), stats)
        const cha = (bonus) => ({ ...BASE_STATS, abilities: [{ name: 'Charisma', bonus }] })

        // Math.max(1, CHA): zero, negative and missing CHA clamp to 1/1.
        for (const stats of [cha(0), cha(-3), { ...BASE_STATS, abilities: undefined }]) {
            const result = glorious(stats)
            expect(result.acBonus).toBe(1)
            expect(result.usesMax).toBe(1)
        }

        const high = glorious(cha(5))
        expect(high.acBonus).toBe(5)
        expect(high.usesMax).toBe(5)

        // counterspell saveBonus = 8 + CHA + proficiency, never undefined legs.
        const csBonus = (stats) => reactionHandlers.reaction_counterspell(makeFeature({ type: 'reaction_counterspell' }), stats).saveBonus
        expect(csBonus(BASE_STATS)).toBe(13)
        expect(csBonus(cha(0))).toBe(11)
        expect(csBonus({ ...BASE_STATS, abilities: undefined })).toBe(11)
        expect(csBonus({ level: 5, abilities: BASE_STATS.abilities })).toBe(10)
    })

    it('selects the attack: first Action melee, else first attack, else null', () => {
        const pick = (attacks) => reactionHandlers.sentinel_guardian(
            makeFeature({ type: 'sentinel_guardian' }),
            attacks === undefined ? BASE_STATS : { ...BASE_STATS, attacks }
        ).attack

        // Action melee wins over ranged and over Bonus Action melee.
        expect(pick([
            { type: 'Action', range: 'melee', name: 'Longsword' },
            { type: 'Action', range: 'ranged', name: 'Longbow' }
        ]).name).toBe('Longsword')
        expect(pick([
            { type: 'Bonus Action', range: 'melee', name: 'Off-hand' },
            { type: 'Action', range: 'melee', name: 'Greataxe' }
        ]).name).toBe('Greataxe')
        // No melee → first attack of any kind; empty/missing → null.
        expect(pick([{ type: 'Action', range: 'ranged', name: 'Longbow' }]).name).toBe('Longbow')
        expect(pick([])).toBeNull()
        expect(pick(undefined)).toBeNull()
    })

    it('zero-valued fields: ?? keeps 0, while || and !! sites coerce to defaults', () => {
        // searing_vengeance uses `??` — a declared 0 must survive (#953 leg).
        // Class A #1111 face [b]: the usesMax MIRROR is retired with the
        // masker — the row's own usesMax declaration is the cap face, so the
        // undeclared face rides the honest null absence (BARE), while the
        // declared uses: 0 still survives the ?? leg.
        expect(reactionHandlers.searing_vengeance(
            makeFeature({ type: 'searing_vengeance', uses: 0 }), BASE_STATS
        )).toEqual({ ...BARE.searing_vengeance, uses: 0 })

        // Class A #1111-residual S47 face [d]: illusory_self +
        // beguiling_defenses joined the ?? group WITH the masker retirements —
        // a declared 0 rides the honest face (the handler's uses gate is the
        // loud face at press), never the fabricated single use.
        expect(reactionHandlers.illusory_self(
            makeFeature({ type: 'illusory_self', uses: 0 }), BASE_STATS
        )).toEqual({ ...BARE.illusory_self, uses: 0 })
        expect(reactionHandlers.beguiling_defenses(
            makeFeature({ type: 'beguiling_defenses', uses: 0 }), BASE_STATS
        )).toEqual({ ...BARE.beguiling_defenses, uses: 0 })

        // || sites fall back to their default on zero — exact-equal-to-BARE
        // falsifies a ?? refactor.
        expect(reactionHandlers.lucky_point(
            makeFeature({ type: 'lucky_point', cost: 0 }), BASE_STATS
        )).toEqual(BARE.lucky_point)

        // !! sites flatten zero to false (not 0).
        expect(reactionHandlers.dread_ambush_damage(
            makeFeature({ type: 'dread_ambush_damage', oncePerTurn: 0 }), BASE_STATS
        ).oncePerTurn).toBe(false)
        expect(reactionHandlers.reaction_bonus(
            makeFeature({ type: 'reaction_bonus', noOAs: 0 }), BASE_STATS
        ).noOAs).toBe(false)
    })

    it('forwards feature.name for every handler', () => {
        const keys = [...Object.keys(BARE), ...ENVELOPE_OWNED_ELSEWHERE]
        for (const type of keys) {
            const feature = makeFeature({ type }, `Custom ${type}`)
            expect(reactionHandlers[type](feature, BASE_STATS).name, type).toBe(`Custom ${type}`)
        }
    })

    it('throws TypeError for every handler when automation is null or undefined', () => {
        const keys = [...Object.keys(BARE), ...ENVELOPE_OWNED_ELSEWHERE]
        for (const type of keys) {
            expect(() => reactionHandlers[type]({ name: NAME, automation: null }, BASE_STATS), `${type} null`).toThrow(TypeError)
            expect(() => reactionHandlers[type]({ name: NAME }, BASE_STATS), `${type} undefined`).toThrow(TypeError)
        }
    })
})
