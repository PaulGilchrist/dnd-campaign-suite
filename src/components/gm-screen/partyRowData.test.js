// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:27:29
// Pure-derivation contract for the GM Screen party rows: every formatter
// reads exactly the PlayerStats fields the rules engine computes (abilities
// with save/skills, skillProficiencies/expertise, race speed). The rendered
// happy paths (six saves with proficiency, proficient skills with expertise,
// "Fighter 3" label) ride the canon in GMScreenPartyTable.test.jsx; this
// file pins the pure-helper edges the table never exercises.
import { describe, it, expect } from 'vitest';
import {
    formatBonus,
    deriveSaves,
    deriveProficientSkills,
    deriveClassLabel,
} from './partyRowData.js';
import { makeStats } from './gm-test-utils.jsx';

describe('partyRowData', () => {
    it('formatBonus signs every value and folds non-numbers to +0', () => {
        expect(formatBonus(5)).toBe('+5');
        expect(formatBonus(0)).toBe('+0');
        expect(formatBonus(-2)).toBe('−2');
        expect(formatBonus(undefined)).toBe('+0');
    });

    it('deriveSaves keeps fixed ability order, prefers the computed save, falls back to the flat modifier, and drops absent abilities', () => {
        const saves = deriveSaves(makeStats());
        expect(saves.map(s => s.abbr)).toEqual(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
        expect(saves[0]).toMatchObject({ bonus: 5, proficient: true });
        // An ability without a computed save falls back to its flat modifier.
        const fallback = deriveSaves({ abilities: [{ name: 'Strength', bonus: 2, proficient: false }] });
        expect(fallback[0]).toMatchObject({ abbr: 'STR', bonus: 2 });
        // Missing or non-array abilities yield no rows.
        expect(deriveSaves({ abilities: [] })).toEqual([]);
        expect(deriveSaves({})).toEqual([]);
    });

    it('deriveProficientSkills keeps only proficient skills, sorted alphabetically, expertise flagged', () => {
        const skills = deriveProficientSkills(
            makeStats({ skillProficiencies: ['Perception', 'Athletics'], expertise: ['Athletics'] })
        );
        expect(skills.map(s => s.name)).toEqual(['Athletics', 'Perception']);
        expect(skills[0]).toMatchObject({ bonus: 5, expert: true });
        expect(skills[1]).toMatchObject({ bonus: 4, expert: false });
    });

    it('deriveClassLabel joins class name and level, tolerating either missing', () => {
        expect(deriveClassLabel(makeStats())).toBe('Fighter 3');
        expect(deriveClassLabel({ level: 1 })).toBe('1');
        expect(deriveClassLabel({ class: { name: 'Rogue' } })).toBe('Rogue');
    });
});

// conditionLabel / normalizeConditionKeys moved with roadmap Item 6 to
// services/combat/conditions/conditionDisplay.js — their tests ride the
// canon in conditionDisplay.test.js now.