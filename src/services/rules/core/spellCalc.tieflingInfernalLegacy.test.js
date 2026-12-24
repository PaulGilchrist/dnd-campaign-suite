// @maintained-by-ai 2026-12-22
// Lane: 5e Tiefling Infernal Legacy — the race-level structured spell-grant
// face + the retired race-name carrier (fixpass#1121 / S3; DATA-AUTHORITY,
// WAVE 3 build-chain start).
//
// Ticket contract: the 2014 PHB Tiefling "Infernal Legacy" (PHB p.42): "You
// know the thaumaturgy cantrip. When you reach 3rd level, you can cast the
// hellish rebuke spell as a 2nd-level spell once with this trait and regain
// the ability to do so when you finish a long rest. When you reach 5th level,
// you can cast the darkness spell once with this trait and regain the ability
// to do so when you finish a long rest. Charisma is your spellcasting ability
// for these spells." Pre-fix the 5e disk row (public/data/races.json) was
// PROSE-ONLY and the runtime lane keyed on the race NAME (the spellCalc.js
// carrier) — which never granted the Darkness@5 rung (the gated.md
// data-authority item). #1121 authors the structured `spells` face on the disk
// trait — the Dark Elf Drow Magic pattern ({ name, min_character_level? }) —
// and RETIRES the carrier: race-level traits now ride the same reader the
// subrace lane consumes.
//
// Usage limits + cast level: S293 encoded the book's once-per-long-rest legs for
// Hellish Rebuke/Darkness as the `free_cast` face (1/Long Rest) on the leveled
// rows; S313 adds the book-stated CAST LEVEL on the Hellish Rebuke row —
// PHB 2014 p.42: "you can cast the hellish rebuke spell AS A 2ND-LEVEL SPELL
// once with this trait" (cast_level: 2 — the free instance resolves at 2nd
// level, 3d10, not the catalog base 1st/2d10). The S313 census found this as
// the ONLY level-stated face in either edition (Drow Magic / Merge With Stone
// carry the identical "once … long rest" book text with NO level qualification
// → base level). The spell's OWN level stays catalog-authoritative — the
// reader (subraceSpellGrants.js) passes cast_level through as the free-cast
// INSTANCE's level only (spellPreparationService S313 consumption).
//
// Real-lane proof — ZERO mocks, every module under test is the production
// module fed by the actual disk bytes:
//   classRules.getClass (character/classRules.js — the real class leg; the
//   Fighter row carries NO spellcasting row, the Warlock row a real pact-magic
//   table) → getSpellAbilities (rules/core/spellCalc.js — the runtime sheet
//   lane) → applyRaceSpellTraits → applyTraitSpellGrants → the REAL
//   readSubraceSpellGrants (character/race-rules/subraceSpellGrants.js — the
//   canonical structured-face reader, deliberately NOT mocked) → the disk
//   spells.json catalog buckets the counters (level 0 → cantrips_known,
//   above → spells_known).
// Cited, never re-driven here: the subrace grant lane (#1032 pins in
// spellCalc.test.js — Dark Elf/Earth Genasi/High Elf/Forest Gnome + the
// Charisma-container scaffold pin) and the wizard pre-selection + validation
// lanes (getPreSelectedSpells.test.js / spellValidation.test.js — the
// race-level prose arms, unchanged by #1121).
// Pure: no timers, no store writes, no network, no wall-clock.
import { describe, it, expect, vi } from 'vitest';
import { getSpellAbilities } from './spellCalc.js';
import classRules from '../../character/classRules.js';
import classes5e from '../../../../public/data/classes.json';
import races5e from '../../../../public/data/races.json';
import spells5e from '../../../../public/data/spells.json';

// The book-true ladder the disk face must carry (PHB 2014 Tiefling) — the
// Dark Elf Drow Magic face shape, byte-exact. S293: the leveled rows carry the
// book-stated free-cast usage limit ("you can cast the hellish rebuke spell as
// a 2nd-level spell once with this trait and regain the ability to do so when
// you finish a long rest" — PHB 2014 p.42), encoded as the `free_cast` face
// (1/Long Rest); the cantrip row carries NO limit (no stated limit = no limit).
// S313: the Hellish Rebuke row ALSO carries the book-stated cast level
// (cast_level: 2 — "as a 2nd-level spell"); the Darkness row carries none (the
// book names no level for it → base level).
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
    // SOLE container source. The container seeds Charisma
    // (RACE_SPELLCASTING_ABILITIES['Tiefling'] — the book ability), then the
    // class row's spell_casting_ability takes precedence per
    // computeCastingAbilityStats (the Fighter row carries 'Intelligence' —
    // the SAME precedence the retired carrier produced; the Charisma seeding
    // itself is pinned on the null-ability scaffold shape in spellCalc.test.js).
    // #1140 (S76 Shape A): that container-level precedence STAYS TRUE — the fix
    // operates BELOW it: every granted row carries the race-book CHA stamp
    // (stampAlwaysPrepared's spellCastingAbility, carried across the catalog
    // remap by finalizeSpellList), and cast resolution reads the stamp ahead of
    // the container (execution/index.js:1143 + helpers.js:158), so Hellish
    // Rebuke/Darkness/Thaumaturgy resolve against CHA per PHB p.42 while the
    // Fighter's own container math is untouched.
    const fighterAt = (level) => getSpellAbilities(LADDER_CATALOG, tieflingStats('Fighter', level));

    it('level 1-2: the Thaumaturgy cantrip only — both ladder rows gated', () => {
        for (const level of [1, 2]) {
            const result = fighterAt(level);
            expect(names(result), `level ${level}`).toEqual(['Thaumaturgy']);
            expect(result.cantrips_known, `level ${level}`).toBe(1);
            expect(result.spells_known, `level ${level}`).toBe(0);
            expect(result.spells[0].prepared, `level ${level}`).toBe('Always');
            // #1140: the granted cantrip row carries the race-book CHA stamp.
            expect(result.spells[0].spellCastingAbility, `level ${level}`).toBe('Charisma');
        }
    });

    it('level 3-4: + Hellish Rebuke (min_character_level 3 gate; spells bucket)', () => {
        for (const level of [3, 4]) {
            const result = fighterAt(level);
            expect(names(result), `level ${level}`).toEqual(['Thaumaturgy', 'Hellish Rebuke']);
            expect(result.cantrips_known, `level ${level}`).toBe(1);
            expect(result.spells_known, `level ${level}`).toBe(1);
            // #1140: both granted rows carry the race-book CHA stamp.
            expect(result.spells.every(s => s.spellCastingAbility === 'Charisma'), `level ${level}`).toBe(true);
        }
    });

    it('level 5: + Darkness — the full book ladder the retired carrier never granted', () => {
        const result = fighterAt(5);
        expect(names(result)).toEqual(['Thaumaturgy', 'Hellish Rebuke', 'Darkness']);
        expect(result.cantrips_known).toBe(1);
        expect(result.spells_known).toBe(2);
        expect(result.spells.map(s => [s.name, s.prepared])).toEqual([
            ['Thaumaturgy', 'Always'],
            ['Hellish Rebuke', 'Always'],
            ['Darkness', 'Always'],
        ]);
        // The catalog-expanded rows carry the disk spell detail through
        // finalizeSpellList (the grants are real castable rows, not stubs).
        expect(result.spells.find(s => s.name === 'Darkness').level).toBe(2);
        expect(result.spells.find(s => s.name === 'Hellish Rebuke').level).toBe(1);
        expect(result.spells.find(s => s.name === 'Thaumaturgy').level).toBe(0);
        // #1140 (S76 Shape A — pin [1]): every catalog-expanded row carried the
        // race-book CHA stamp ACROSS the finalizeSpellList remap.
        expect(result.spells.map(s => [s.name, s.spellCastingAbility])).toEqual([
            ['Thaumaturgy', 'Charisma'],
            ['Hellish Rebuke', 'Charisma'],
            ['Darkness', 'Charisma'],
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
        const rebuke = result.spells.find(s => s.name === 'Hellish Rebuke');
        expect(rebuke.spellCastingAbility).toBe('Charisma'); // the row stamp — cast resolution reads this first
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

    it('a name-only Tiefling stub grants NOTHING — the retired carrier is gone for good', () => {
        // Mechanism-shift regression guard (the #1032 subrace twin): the old
        // lane keyed on race NAME — this exact shape received the full carrier
        // grant pre-retirement. The data-driven lane reads the disk traits
        // face; a stub without it attributes nothing and builds no container.
        const result = getSpellAbilities(LADDER_CATALOG, {
            name: 'TestTiefling',
            level: 5,
            proficiency: 3,
            abilities: ABILITIES,
            class: diskClass('Fighter'),
            race: { name: 'Tiefling', subrace: null },
            spells: null,
        });
        expect(result).toBeNull();
    });
});

describe('5e Tiefling — real-lane grants stack on a class caster (Warlock)', () => {
    // The Warlock disk row carries a real pact-magic table (lv3: 2 cantrips /
    // 4 spells known; lv5: 3 / 6) — the race grants stamp on top of the class
    // container and bump its tracked counters (the disk buckets).
    const warlockAt = (level) => getSpellAbilities(LADDER_CATALOG, tieflingStats('Warlock', level));

    it('level 3: Thaumaturgy + Hellish Rebuke on the pact-magic container', () => {
        const result = warlockAt(3);
        expect(names(result)).toEqual(['Thaumaturgy', 'Hellish Rebuke']);
        expect(result.cantrips_known).toBe(3); // 2 class + Thaumaturgy
        expect(result.spells_known).toBe(5); // 4 class + Hellish Rebuke
        expect(result.spellCastingAbility).toBe('Charisma'); // the Warlock row's ability — the book Tiefling ability
        // #1140: the granted rows carry the race-book CHA stamp (same value as
        // the Warlock container here — the stamp still rides the row, so the
        // grant stays correct under any future container re-resolution).
        expect(result.spells.find(s => s.name === 'Thaumaturgy').spellCastingAbility).toBe('Charisma');
        expect(result.spells.find(s => s.name === 'Hellish Rebuke').spellCastingAbility).toBe('Charisma');
    });

    it('level 5: the full ladder — Darkness joins, counters track both rungs', () => {
        const result = warlockAt(5);
        expect(names(result)).toEqual(['Thaumaturgy', 'Hellish Rebuke', 'Darkness']);
        expect(result.cantrips_known).toBe(4); // 3 class + Thaumaturgy
        expect(result.spells_known).toBe(8); // 6 class + HR + Darkness
    });
});

describe('5e Tiefling Infernal Legacy — negative lane', () => {
    it('a non-Tiefling race gets none of these — Human attributes nothing, silently', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getSpellAbilities(LADDER_CATALOG, {
            name: 'TestTiefling',
            level: 5,
            proficiency: 3,
            abilities: ABILITIES,
            class: diskClass('Fighter'),
            race: diskRace('Human'),
            spells: null,
        });
        expect(result).toBeNull(); // no container — none of the three grants landed
        // Absence is honest and SILENT: a trait with no spells face grants
        // nothing without console noise (the reader's honest-absence contract).
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});