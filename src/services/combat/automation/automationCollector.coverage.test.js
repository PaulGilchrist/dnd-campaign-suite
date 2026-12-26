// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// 2026-12-24 full re-audit: all 32 rows re-classified, all KEPT — every face has a unique
// detection role (default/custom pairs pin both arms of each `|| default` tail; each corrupt
// face pins a distinct falsy-check mutation the others cannot catch — 42 truthy-but-not-string,
// '30_ft' truthy-but-not-number, NaN truthy-but-not-finite, '' blank; single-bucket exact
// equality already catches a lost pre-router `continue` because every double-push lands in the
// SAME bucket — projected_ward is in the router reactions set, routePassiveRule defaults to
// passives). Ownership splits below re-verified against the siblings on that date.
// Cross-cutting breadth lane for automationCollector.js — only rows whose HOME is nowhere else:
// the SPECIAL_AUTOMATIONS pre-router exact row shapes (relentless / arcane_ward / spell_breaker /
// projected_ward), cantrip_range_bonus regex extraction, and the three collectTurnStartEffects rows
// missing from automationCollector.turnStartEffects.test.js (vitalityOfTheTree, confusion_turn_start,
// survivor bloodiedOnly branch). Redundant former residents moved to their homes:
// processFeatureAutomation wrapper contract → automationService.collection.test.js,
// router bucket tables → automationCollector.types.test.js,
// crossbow turn-start rows → automationCollector.turnStartEffects.test.js,
// great_weapon_fighting feat-shape → automationInfoBuilder/damage.test.js.
// Fixtures are synthetic shapes pinning dispatch machinery, not disk content from public/data.
import { describe, it, expect, vi } from 'vitest'
import { collectAutomationFromFeatures, collectTurnStartEffects } from './automationCollector.js'
import { makePlayerStats, makeFeature } from './automationService.test-utils.js'

const ps = makePlayerStats()

// ── SPECIAL_AUTOMATIONS pre-router rows: exact shape, exact bucket ──

describe('collectAutomationFromFeatures – special pre-router row shapes', () => {
    it.each([
        {
            name: 'relentless passive_rule',
            automation: { type: 'passive_rule', effect: 'relentless' },
            bucket: 'passives',
            expected: { type: 'passive_rule', name: 'Test Feature', effect: 'relentless', hasAutomation: true },
        },
        {
            name: 'arcane_ward defaults',
            automation: { type: 'passive_rule', effect: 'arcane_ward' },
            bucket: 'passives',
            expected: { type: 'arcane_ward', name: 'Test Feature', wardHpExpression: '', wardRestoreExpression: '', bonusActionRestore: false },
        },
        {
            name: 'arcane_ward custom values pass through',
            automation: { type: 'passive_rule', effect: 'arcane_ward', wardHpExpression: 'INT modifier * 5', wardRestoreExpression: 'full', bonusActionRestore: true },
            bucket: 'passives',
            expected: { type: 'arcane_ward', name: 'Test Feature', wardHpExpression: 'INT modifier * 5', wardRestoreExpression: 'full', bonusActionRestore: true },
        },
        {
            // Class E (fixpass#1225 S194a): the `spellLevel || 1` stamp is DELETED —
            // #1215's census proved ZERO readers of spell_breaker.spellLevel (the
            // refunds key to castLevel / the actual cast slot level), the twin
            // collector (turnStartEffects.js) never stamps it, and the sole disk row
            // (2024/classes.json "Spell Breaker") doesn't author the field — the tail
            // fired on EVERY healthy row. The blessing pin is flipped: the stamped row
            // no longer carries the field (shape now byte-matches the twin's).
            name: 'spell_breaker defaults',
            automation: { type: 'passive_rule', effect: 'spell_breaker' },
            bucket: 'passives',
            expected: { type: 'spell_breaker', name: 'Test Feature', alwaysPreparedSpells: [], bonusActionSpells: [], dispelAbilityCheckBonus: '', slotRetentionSpells: [] },
        },
        {
            name: 'spell_breaker custom values pass through',
            automation: { type: 'passive_rule', effect: 'spell_breaker', alwaysPreparedSpells: ['dispel_magic'], bonusActionSpells: ['counterspell'], dispelAbilityCheckBonus: 'proficiency_bonus', slotRetentionSpells: ['counterspell', 'dispel_magic'] },
            bucket: 'passives',
            expected: { type: 'spell_breaker', name: 'Test Feature', alwaysPreparedSpells: ['dispel_magic'], bonusActionSpells: ['counterspell'], dispelAbilityCheckBonus: 'proficiency_bonus', slotRetentionSpells: ['counterspell', 'dispel_magic'] },
        },
        {
            // S47 face [c] healthy control: the DISK-SHAPE row (both rulesets
            // author range 30 numeric + wardTrigger 'ally_damage_taken' +
            // casting_time '1 reaction') rides verbatim — the retired `|| 30`
            // fabrication is gone, so a declared value is no longer
            // indistinguishable from a fabricated default.
            name: 'projected_ward disk-shape row rides verbatim',
            automation: { type: 'projected_ward', wardTrigger: 'ally_damage_taken', range: 30, reaction: true, casting_time: '1 reaction' },
            bucket: 'reactions',
            expected: {
                type: 'projected_ward',
                name: 'Test Feature',
                range: 30,
                reaction: true,
                automation: {
                    type: 'projected_ward',
                    name: 'Test Feature',
                    range: 30,
                    reaction: true,
                    wardTrigger: 'ally_damage_taken',
                    casting_time: '1 reaction',
                    hasAutomation: true,
                },
            },
        },
        {
            name: 'projected_ward custom values pass through',
            automation: { type: 'projected_ward', range: 60, wardTrigger: 'self_healing', casting_time: '1 reaction; starts when dropped below 50% hp' },
            bucket: 'reactions',
            expected: {
                type: 'projected_ward',
                name: 'Test Feature',
                range: 60,
                reaction: true,
                automation: {
                    type: 'projected_ward',
                    name: 'Test Feature',
                    range: 60,
                    reaction: true,
                    wardTrigger: 'self_healing',
                    casting_time: '1 reaction; starts when dropped below 50% hp',
                    hasAutomation: true,
                },
            },
        },
    ])('$name', ({ automation, bucket, expected }) => {
        const result = collectAutomationFromFeatures([makeFeature(automation)], ps)
        expect(result[bucket]).toEqual([expected])
    })

    // No-fallback law (charter Class A — fixpass#1111-residual S47 face [c],
    // the #1108 damage_aura collector-guard sibling idiom): the retired
    // `|| 30` fabrication-blessing pin ("projected_ward defaults") is FLIPPED —
    // a row with no usable range refuses LOUDLY with the row DROPPED (zero
    // fabricated writes; the reaction simply does not appear), console-only per
    // refusalLog.js:7-8. The disk rows author a positive finite numeric range,
    // so every face below is corrupt-only (the searing resolveRowUsesCap
    // ROW-face discipline: strict typeof + finiteness + positive).
    it.each([
        ['range absent', { type: 'projected_ward' }, undefined],
        ['range zero', { type: 'projected_ward', range: 0 }, 0],
        ['range negative', { type: 'projected_ward', range: -5 }, -5],
        ['range a string', { type: 'projected_ward', range: '30_ft' }, '30_ft'],
        ['range NaN', { type: 'projected_ward', range: NaN }, NaN],
    ])('projected_ward corrupt face (%s): loud refusal + the row drops, zero fabricated writes', (_label, automation, observedRange) => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

        const result = collectAutomationFromFeatures([makeFeature(automation)], ps)

        expect(result.reactions).toEqual([])
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
        expect(consoleErrorSpy).toHaveBeenCalledWith(
            '[automationCollector] Refusing projected_ward collection — row carries no usable range (never fabricate):',
            'Test Feature',
            observedRange,
        )

        consoleErrorSpy.mockRestore()
    })

    // No-fallback law (charter Class A — fixpass#1118 S49 face [c], completing
    // the #1116 face-[c] entry): the retired `wardTrigger || 'ally_damage_taken'`
    // + `casting_time || '1 reaction'` tails are FLIPPED — each corrupt face
    // (with a VALID range, so the range guard stays the first-fire and the
    // existing corrupt battery's single-error pin is untouched) refuses LOUDLY
    // with the row DROPPED, console-only per refusalLog.js:7-8. Census: BOTH
    // disk rows author wardTrigger 'ally_damage_taken' + casting_time '1
    // reaction', so every face below is corrupt-only. The healthy byte-identity
    // controls are the disk-shape + custom-values rows above (all faces
    // declared — declared values ride verbatim).
    it.each([
        ['wardTrigger absent', { type: 'projected_ward', range: 30 }, undefined, 'wardTrigger'],
        ['wardTrigger empty', { type: 'projected_ward', range: 30, wardTrigger: '' }, '', 'wardTrigger'],
        ['wardTrigger a number', { type: 'projected_ward', range: 30, wardTrigger: 42 }, 42, 'wardTrigger'],
        ['casting_time absent', { type: 'projected_ward', range: 30, wardTrigger: 'ally_damage_taken' }, undefined, 'casting_time'],
        ['casting_time empty', { type: 'projected_ward', range: 30, wardTrigger: 'ally_damage_taken', casting_time: '' }, '', 'casting_time'],
        ['casting_time a number', { type: 'projected_ward', range: 30, wardTrigger: 'ally_damage_taken', casting_time: 42 }, 42, 'casting_time'],
    ])('projected_ward corrupt face (%s): loud refusal + the row drops, zero fabricated writes', (_label, automation, observedValue, field) => {
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

        const result = collectAutomationFromFeatures([makeFeature(automation)], ps)

        expect(result.reactions).toEqual([])
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
        expect(consoleErrorSpy).toHaveBeenCalledWith(
            `[automationCollector] Refusing projected_ward collection — row carries no usable ${field} (never fabricate):`,
            'Test Feature',
            observedValue,
        )

        consoleErrorSpy.mockRestore()
    })
})

// ── Collector boundary resilience ──

describe('collectAutomationFromFeatures – boundary resilience', () => {
    it.each([
        { label: 'null', playerStats: null },
        { label: 'undefined', playerStats: undefined },
    ])('still collects rows when playerStats is $label', ({ playerStats }) => {
        const result = collectAutomationFromFeatures([makeFeature({ type: 'warding_bond' })], playerStats)
        expect(result.actions).toHaveLength(1)
        expect(result.actions[0].type).toBe('warding_bond')
    })

    it('collects a feature with no name property, leaving name undefined on the row', () => {
        const result = collectAutomationFromFeatures([{ automation: { type: 'warding_bond' } }], ps)
        expect(result.actions).toHaveLength(1)
        expect(result.actions[0].name).toBeUndefined()
    })
})

// ── cantrip_range_bonus regex at the collector boundary ──

describe('collectAutomationFromFeatures – cantrip_range_bonus extraction', () => {
    it.each([
        { rangeBonusCantrip: '+100ft', expected: '100' },
        { rangeBonusCantrip: '+ 25 ft', expected: '25' },
        { rangeBonusCantrip: '-5ft', expected: '5' },
    ])('extracts first digit run from rangeBonusCantrip $rangeBonusCantrip', ({ rangeBonusCantrip, expected }) => {
        const result = collectAutomationFromFeatures([
            { name: 'Fire Bolt', automation: { type: 'damage_bonus', rangeBonusCantrip } },
        ], ps)
        expect(result.passives).toEqual([{
            type: 'cantrip_range_bonus',
            name: 'Fire Bolt',
            effect: 'cantrip_range_bonus',
            bonusExpression: expected,
            hasAutomation: true,
        }])
    })

    it.each([
        { label: 'non-numeric rangeBonusCantrip', automation: { type: 'damage_bonus', rangeBonusCantrip: 'doubled' } },
        { label: 'missing rangeBonusCantrip', automation: { type: 'damage_bonus' } },
        { label: 'non-damage_bonus type', automation: { type: 'healing', rangeBonusCantrip: '+30ft' } },
    ])('emits no cantrip_range_bonus row for $label', ({ automation }) => {
        const result = collectAutomationFromFeatures([{ name: 'Bolt', automation }], ps)
        expect(result.passives.filter(p => p.type === 'cantrip_range_bonus')).toEqual([])
    })
})

// ── collectTurnStartEffects rows absent from the turnStartEffects table ──

describe('collectTurnStartEffects – rows not covered by automationCollector.turnStartEffects.test.js', () => {
    it.each([
        {
            name: 'temp_hp_buff with healingStartOfTurn → vitalityOfTheTree defaults',
            feature: { name: 'Vitality of the Tree', automation: { type: 'temp_hp_buff', healingStartOfTurn: true } },
            expected: { type: 'vitalityOfTheTree_turn_start', name: 'Vitality of the Tree', ongoingHealingExpression: '', healingRange: '10 ft' },
        },
        {
            name: 'vitalityOfTheTree custom expression and range pass through',
            feature: { name: 'Vitality of the Tree', automation: { type: 'temp_hp_buff', healingStartOfTurn: true, ongoingHealingExpression: '2d6', healingRange: '30 ft' } },
            expected: { type: 'vitalityOfTheTree_turn_start', name: 'Vitality of the Tree', ongoingHealingExpression: '2d6', healingRange: '30 ft' },
        },
        {
            name: 'passive_rule confusion_turn_start',
            feature: { name: 'Confusion Aura', automation: { type: 'passive_rule', effect: 'confusion_turn_start' } },
            expected: { type: 'confusion_turn_start', name: 'Confusion Aura' },
        },
        {
            name: 'bloodiedOnly healing_start_of_turn → survivor branch (regenerate branch covered in turnStartEffects file)',
            feature: { name: 'Survivor', automation: { type: 'healing_start_of_turn', bloodiedOnly: true, healExpression: '5' } },
            expected: { type: 'survivor_turn_start_heal', name: 'Survivor', healExpression: '5', bloodiedOnly: true, bodyPartRegrowMinutes: 2 },
        },
    ])('$name', ({ feature, expected }) => {
        expect(collectTurnStartEffects([feature])).toEqual([expected])
    })

    it('temp_hp_buff WITHOUT healingStartOfTurn produces no turn-start effect', () => {
        expect(collectTurnStartEffects([{ name: 'Temp HP', automation: { type: 'temp_hp_buff' } }])).toEqual([])
    })
})
