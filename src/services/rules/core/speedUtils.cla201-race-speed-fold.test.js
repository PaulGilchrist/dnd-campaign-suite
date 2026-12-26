// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-201 lane — owns applySpeedIncreasePassives and resolveHalfSpeedFeet as pure units.
// Bug this lane pins: the automation-layer playerStats may carry no speed (the sheet's
// canonical Speed is derived from the race JSON at the display layer), so a 2014-saved
// Dragonborn Barbarian's Fast Movement +10 folded to nothing and Instinctive Pounce
// showed 15 ft instead of 20 ft.
// Ownership split (do not duplicate here):
// - speedUtils.cla118-elfish-lineage.test.js — applyElfisLineageSpeed seed arithmetic.
// - rules-playerStats-senses-speed.test.js (#1259) — speed_bonus +15 end-to-end
//   through rules.getPlayerStats (this function runs for real there).
// - combatStanceHandler.instinctive-pounce.test.js — the pounce advisory consumer.
import { describe, it, expect, vi } from 'vitest';

import { applySpeedIncreasePassives, resolveHalfSpeedFeet } from './speedUtils.js';

// Fast Movement-shaped character: +10 speed_bonus, gated on no_heavy_armor.
function fastMovement(passiveOverrides = {}) {
    return {
        type: 'passive_buff',
        effect: 'speed_bonus',
        bonusExpression: '10',
        condition: 'no_heavy_armor',
        ...passiveOverrides,
    };
}

function barbarian(passiveOverrides = {}, statsOverrides = {}) {
    return {
        name: 'DraconicDragon',
        speed: undefined,
        race: { name: 'Dragonborn', speed: 30, subrace: { name: 'Red Dragonborn' } },
        inventory: { equipped: [] },
        equipment: [],
        automation: { passives: [fastMovement(passiveOverrides)] },
        ...statsOverrides,
    };
}

const heavyArmorKit = {
    inventory: { equipped: ['Plate Armor'] },
    equipment: [{ name: 'Plate Armor', equipment_category: 'Armor', armor_category: 'Heavy' }],
};

// Owner ruling 2026-12-18 (test-maintain-gated.md Wave 6 — the Shield quirk): the
// disk Shield row's equipment_category is corrected 'Armor' → 'Shield' (a shield is
// not armor). The corrected row must trip NEITHER condition leg into a wrong verdict.
const correctedShieldKit = {
    inventory: { equipped: ['Shield'] },
    equipment: [{ name: 'Shield', equipment_category: 'Shield', armor_category: 'Shield' }],
};

// #2883 (triage head #24): a magic-suffixed equipped armor name resolves through the
// shared catalog lookup (findCatalogEntry strips "( +1 )"), so the gates see the armor.
const suffixedPlateKit = {
    inventory: { equipped: ['Plate Armor ( +1 )'] },
    equipment: [{ name: 'Plate Armor', equipment_category: 'Armor', armor_category: 'Heavy' }],
};

describe('applySpeedIncreasePassives (CLA-201)', () => {
    it('folds the bonus onto the base ladder: explicit speed > subrace JSON > race JSON', () => {
        // Explicit summary speed outranks every race-JSON rung (magic-item layer wins).
        expect(applySpeedIncreasePassives(barbarian({}, { speed: 40 }))).toBe(50);
        // Subrace ladder rung (a 2024 race with its own subrace speed) beats race.speed.
        const subrace = barbarian({}, { race: { name: 'Elf', speed: 30, subrace: { name: 'Wood Elf', speed: 35 } } });
        expect(applySpeedIncreasePassives(subrace)).toBe(45);
        // CLA-201 core regression: no speed key at all — fold onto the race JSON base.
        expect(applySpeedIncreasePassives(barbarian())).toBe(40);
    });

    it('stacks every qualifying speed passive', () => {
        // +10 conditional bonus and +10 unconditional increase must accumulate, not last-write.
        const stats = barbarian({}, {
            speed: 30,
            automation: { passives: [fastMovement(), fastMovement({ effect: 'speed_increase' })] },
        });
        expect(applySpeedIncreasePassives(stats)).toBe(50);
    });

    it('passes speed through unchanged when no passive contributes a bonus — never invents the race base', () => {
        // bonus === 0 must fall through to playerStats.speed, not surface race.speed 30.
        expect(applySpeedIncreasePassives(barbarian({}, { automation: { passives: [] } }))).toBeUndefined();
        // Guard truth table: wrong type, missing bonusExpression, unparseable
        // expression, and unknown effect all contribute 0 — speed passes through.
        const junk = barbarian({}, {
            speed: 30,
            automation: {
                passives: [
                    { type: 'passive_debuff', effect: 'speed_bonus', bonusExpression: '10', condition: 'no_heavy_armor' },
                    { type: 'passive_buff', effect: 'speed_bonus', condition: 'no_heavy_armor' },
                    { type: 'passive_buff', effect: 'speed_bonus', bonusExpression: 'ten', condition: 'no_heavy_armor' },
                    { type: 'passive_buff', effect: 'darkvision_bonus', bonusExpression: '10' },
                ],
            },
        });
        expect(applySpeedIncreasePassives(junk)).toBe(30);
    });

    // Condition-gate truth table — every leg of speedConditionAllows plus the
    // speed_increase bypass, over all three equipped-name shapes the gates must
    // handle (bare name, corrected Shield row, magic-suffixed name).
    it.each([
        {
            label: 'Heavy armor worn denies no_heavy_armor',
            passive: {},
            kit: heavyArmorKit,
            expected: undefined,
        },
        {
            label: 'speed_increase folds even in Heavy armor — the condition is never consulted',
            passive: { effect: 'speed_increase' },
            kit: heavyArmorKit,
            expected: 40,
        },
        {
            label: 'a bare Shield denies no_armor_no_shield (name-based shield leg)',
            passive: { condition: 'no_armor_no_shield' },
            kit: { inventory: { equipped: ['Shield'] } },
            expected: undefined,
        },
        {
            label: 'unarmoured and shield-less folds no_armor_no_shield onto the race JSON base',
            passive: { condition: 'no_armor_no_shield' },
            kit: { inventory: { equipped: [] } },
            expected: 40,
        },
        {
            // Ruling 2026-12-18: shield-only still denies — the shield leg fires
            // on the corrected row; the armor leg does not mis-trip it.
            label: 'corrected Shield row (equipment_category "Shield") still denies no_armor_no_shield',
            passive: { condition: 'no_armor_no_shield' },
            kit: correctedShieldKit,
            expected: undefined,
        },
        {
            // Ruling 2026-12-18: the corrected row is not Heavy — the bonus still folds.
            label: 'corrected Shield row is not Heavy — no_heavy_armor still folds',
            passive: {},
            kit: correctedShieldKit,
            expected: 40,
        },
        {
            // #2883 regression leg: reverting to exact-match equippedItems.includes()
            // makes the gate invisible to the suffixed name and returns 40.
            label: 'suffixed "Plate Armor ( +1 )" denies no_armor_no_shield (#2883 normalization)',
            passive: { condition: 'no_armor_no_shield' },
            kit: suffixedPlateKit,
            expected: undefined,
        },
        {
            // Twin leg: both condition legs agree on the same suffixed name.
            label: 'suffixed "Plate Armor ( +1 )" denies no_heavy_armor too — both legs agree (#2883)',
            passive: {},
            kit: suffixedPlateKit,
            expected: undefined,
        },
    ])('condition gate: $label', ({ passive, kit, expected }) => {
        expect(applySpeedIncreasePassives(barbarian(passive, kit))).toBe(expected);
    });

    it('logs an error and returns undefined when a bonus has no base to fold into', () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const stats = barbarian({}, { race: undefined });
        expect(applySpeedIncreasePassives(stats)).toBeUndefined();
        expect(spy).toHaveBeenCalledWith(expect.stringContaining('no base speed'), 'DraconicDragon');
        spy.mockRestore();
    });

    // Loud posture (#204-class apex guards): every data-hole arm console.errors, then throws.
    // The rules.js getPlayerStats consumer is pre-gated; only direct misuse reaches these arms.
    // (null and undefined both hit the one `!playerStats` branch — one row suffices.)
    it.each([
        { label: 'playerStats is missing', stats: undefined, throwPattern: /Missing playerStats/, logPattern: /missing playerStats/ },
        { label: 'automation.passives is missing', stats: { name: 'Broken' }, throwPattern: /passives.*Broken/, logPattern: /expected passives to be an array/ },
    ])('throws a readable error when $label', ({ stats, throwPattern, logPattern }) => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(() => applySpeedIncreasePassives(stats)).toThrow(throwPattern);
        // Arms log (message[, name]) — match the message of any call, arg-count varies.
        expect(spy.mock.calls.map(call => call[0])).toEqual(expect.arrayContaining([expect.stringMatching(logPattern)]));
        spy.mockRestore();
    });
});

describe('resolveHalfSpeedFeet (CLA-201)', () => {
    it('halves along the same base ladder and floors odd results', () => {
        expect(resolveHalfSpeedFeet({ name: 'X', speed: 40 })).toBe(20);
        // Rounding direction pinned as implemented: Math.floor (35 → 17, not 18).
        expect(resolveHalfSpeedFeet({ name: 'X', speed: 35 })).toBe(17);
        // Subrace rung beats race rung; race JSON mirrors charSummaryCalc.getBaseSpeed.
        expect(resolveHalfSpeedFeet({ name: 'X', race: { speed: 30, subrace: { speed: 35 } } })).toBe(17);
        expect(resolveHalfSpeedFeet({ name: 'X', race: { speed: 30 } })).toBe(15);
    });

    it('logs an error and falls back to 15 ft when there is no speed anywhere', () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(resolveHalfSpeedFeet({ name: 'X' })).toBe(15);
        expect(spy).toHaveBeenCalledWith(expect.stringContaining('no speed to halve'), 'X');
        spy.mockRestore();
    });
});
