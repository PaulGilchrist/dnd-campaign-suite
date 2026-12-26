// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: 5e Tiefling Infernal Legacy — the race-level structured spell-grant
// face + the retired race-name carrier (#1121 / S3, DATA-AUTHORITY).
//
// Ticket contract: the 2014 PHB Tiefling "Infernal Legacy" (p.42) — Thaumaturgy
// cantrip; Hellish Rebuke @3; Darkness @5; Charisma is the spellcasting ability.
// Pre-fix the disk row was PROSE-ONLY and the runtime lane keyed on the race
// NAME — which never granted the Darkness@5 rung. #1121 authored the structured
// `spells` face on the disk trait (the Drow Magic pattern) and RETIRED the
// carrier. #1140: granted rows carry the race-book CHA stamp across the catalog
// remap while the container ability keeps the class precedence.
//
// Real-lane proof — ZERO mocks, production modules fed by the actual disk bytes:
// getClass → getSpellAbilities → applyRaceSpellTraits → the REAL
// readSubraceSpellGrants reader → the disk spells.json catalog buckets.
// Covered elsewhere, cited not re-driven: the subrace grant lane + race-only
// container scaffold + host counter bumps (spellCalc.test.js), the pre-selection
// ladder (getPreSelectedSpells.test.js), and the free_cast/cast_level disk face
// + its consumption (spellPreparationService.raceGrantFreeCast.test.js).
// Pure: no timers, no store writes, no network, no wall-clock.
import { describe, it, expect, vi } from 'vitest';
import { getSpellAbilities } from './spellCalc.js';
import classRules from '../../character/classRules.js';
import classes5e from '../../../../public/data/classes.json';
import races5e from '../../../../public/data/races.json';
import spells5e from '../../../../public/data/spells.json';

// The book-true ladder the disk face must carry (PHB 2014 Tiefling) — byte-exact.
// The leveled rows carry the book-stated free-cast usage (1/Long Rest); S313 adds
// the book-stated cast level on Hellish Rebuke (cast_level: 2 — "as a 2nd-level
// spell", the ONLY level-stated face in either edition). Consumption of the
// free_cast face is pinned in spellPreparationService.raceGrantFreeCast.test.js.
const BOOK_LADDER = [
    { name: 'Thaumaturgy' },
    { name: 'Hellish Rebuke', min_character_level: 3, free_cast: { uses: 1, recharge: 'long_rest', cast_level: 2 } },
    { name: 'Darkness', min_character_level: 5, free_cast: { uses: 1, recharge: 'long_rest' } },
];

// Disk rows by name (fix#120: load by name, never hand-transcribe).
const diskRace = (name) => {
    const race = races5e.find(r => r.name === name);
    if (!race) throw new Error(`test fixture names a race absent from disk races.json: ${name}`);
    return race;
};
const diskSpell = (name) => {
    const spell = spells5e.find(s => s.name === name);
    if (!spell) throw new Error(`test fixture names a spell absent from disk spells.json: ${name}`);
    return spell;
};
// The real class leg: the production getClass over the 5e disk class rows.
const diskClass = (name) => classRules.getClass(classes5e, { class: { name } });

const LADDER_CATALOG = [diskSpell('Thaumaturgy'), diskSpell('Hellish Rebuke'), diskSpell('Darkness')];
const ABILITIES = [
    { name: 'Intelligence', bonus: 4 },
    { name: 'Charisma', bonus: 2 },
];

const tieflingStats = (className, level) => ({
    name: 'TestTiefling',
    level,
    proficiency: Math.floor((level - 1) / 4) + 2,
    abilities: ABILITIES,
    class: diskClass(className),
    race: diskRace('Tiefling'),
    spells: null,
});

const names = (result) => result.spells.map(s => s.name);

describe('5e Tiefling Infernal Legacy — disk row', () => {
    it('carries the book-true structured spells face beside the preserved prose', () => {
        const legacy = diskRace('Tiefling').traits.find(t => t.name === 'Infernal Legacy');
        expect(legacy, 'public/data/races.json Tiefling/Infernal Legacy trait exists').toBeDefined();
        expect(legacy.spells).toEqual(BOOK_LADDER);
        // markers-only: the book prose stays as human copy alongside the face
        // (Ruling 5.5(2) — prose is never parsed for grants).
        expect(legacy.description).toContain('thaumaturgy cantrip');
    });
});

describe('5e Tiefling — real-lane race-grant ladder (Fighter, race-only container)', () => {
    // The Fighter disk row carries NO spellcasting row → the race grant is the
    // SOLE container source, seeded Charisma (the book ability).
    const fighterAt = (level) => getSpellAbilities(LADDER_CATALOG, tieflingStats('Fighter', level));

    it('the min_character_level ladder gates open at 3 and 5 — the full book ladder by level 5', () => {
        const expected = {
            1: { grants: ['Thaumaturgy'], cantrips: 1, spells: 0 },
            2: { grants: ['Thaumaturgy'], cantrips: 1, spells: 0 },
            3: { grants: ['Thaumaturgy', 'Hellish Rebuke'], cantrips: 1, spells: 1 },
            4: { grants: ['Thaumaturgy', 'Hellish Rebuke'], cantrips: 1, spells: 1 },
            5: { grants: ['Thaumaturgy', 'Hellish Rebuke', 'Darkness'], cantrips: 1, spells: 2 },
        };
        for (const [level, exp] of Object.entries(expected)) {
            const result = fighterAt(Number(level));
            expect(names(result), `level ${level}`).toEqual(exp.grants);
            expect(result.cantrips_known, `level ${level}`).toBe(exp.cantrips);
            expect(result.spells_known, `level ${level}`).toBe(exp.spells);
        }
        // The level-5 rungs are real catalog-expanded rows, not stubs — the
        // disk spell levels ride through finalizeSpellList.
        expect(fighterAt(5).spells.map(s => [s.name, s.level])).toEqual([
            ['Thaumaturgy', 0],
            ['Hellish Rebuke', 1],
            ['Darkness', 2],
        ]);
    });

    it('#1140: the container stays the class ability while the granted rows carry the race-book stamp', () => {
        // The bug's strongest form: the Fighter's INT class-field override STILL
        // wins at the CONTAINER level (load-bearing Shape C — untouched), but the
        // granted rows carry the race-book CHA stamp, and the cast lane reads the
        // stamp first (execution/index.js:1143 + helpers.js:158) — so Hellish
        // Rebuke resolves 8+CHA+prof, not the pre-fix 8+INT+prof (PHB p.42).
        const result = fighterAt(5);
        expect(result.spellCastingAbility).toBe('Intelligence'); // container: the class override, unchanged
        expect(result.saveDc).toBe(8 + 4 + 3); // INT +4, prof +3 at level 5 — container math untouched
        // #1140 (S76 Shape A — pin [1]): every catalog-expanded row carried the
        // race-book CHA stamp ACROSS the finalizeSpellList remap.
        expect(result.spells.map(s => [s.name, s.spellCastingAbility])).toEqual([
            ['Thaumaturgy', 'Charisma'],
            ['Hellish Rebuke', 'Charisma'],
            ['Darkness', 'Charisma'],
        ]);
    });

    it('a missing character level refuses the gated rows LOUD — never ungated', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getSpellAbilities(LADDER_CATALOG, { ...tieflingStats('Fighter', 5), level: null });
        // The ungated cantrip still lands; both gated rows refuse (the reader's
        // no-fallback law — granting them ungated would fabricate a wider
        // grant than the disk states).
        expect(names(result)).toEqual(['Thaumaturgy']);
        expect(result.spells_known).toBe(0);
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('character level missing'))).toBe(true);
        errSpy.mockRestore();
    });

    it('shapes without the structured face attribute NOTHING — silently', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // Mechanism-shift regression guard (the #1032 subrace twin): the old
            // lane keyed on the race NAME — a name-only Tiefling stub received
            // the full carrier grant pre-retirement. The data-driven lane reads
            // the disk traits face; a stub without it attributes nothing and
            // builds no container.
            const stub = getSpellAbilities(LADDER_CATALOG, {
                name: 'TestTiefling',
                level: 5,
                proficiency: 3,
                abilities: ABILITIES,
                class: diskClass('Fighter'),
                race: { name: 'Tiefling', subrace: null },
                spells: null,
            });
            expect(stub, 'name-only Tiefling stub').toBeNull();
            // A different real race is equally silent: absence is the honest-
            // absence contract — no console noise for a trait-less grant set.
            const human = getSpellAbilities(LADDER_CATALOG, { ...tieflingStats('Fighter', 5), race: diskRace('Human') });
            expect(human, 'Human disk race').toBeNull();
            expect(errSpy).not.toHaveBeenCalled();
        } finally {
            errSpy.mockRestore();
        }
    });
});

describe('5e Tiefling — real-lane grants stack on a class caster (Warlock)', () => {
    it('grants stack on the pact-magic container — counters track both rungs', () => {
        // The Warlock disk row carries a real pact-magic table (lv3: 2 cantrips /
        // 4 spells known; lv5: 3 / 6) — the race grants stamp on top of the class
        // container and bump its tracked counters (the disk buckets). The only pin
        // of a race grant bumping a TRACKED class spells_known counter (the
        // sibling host pins cover absent-key loud-skips and the race-only case).
        const expected = {
            3: { grants: ['Thaumaturgy', 'Hellish Rebuke'], cantrips: 3, spells: 5 }, // 2+1 / 4+1
            5: { grants: ['Thaumaturgy', 'Hellish Rebuke', 'Darkness'], cantrips: 4, spells: 8 }, // 3+1 / 6+2
        };
        for (const [level, exp] of Object.entries(expected)) {
            const result = getSpellAbilities(LADDER_CATALOG, tieflingStats('Warlock', Number(level)));
            expect(names(result), `level ${level}`).toEqual(exp.grants);
            expect(result.cantrips_known, `level ${level}`).toBe(exp.cantrips);
            expect(result.spells_known, `level ${level}`).toBe(exp.spells);
            expect(result.spellCastingAbility, `level ${level}`).toBe('Charisma'); // the Warlock row's ability
        }
    });
});
