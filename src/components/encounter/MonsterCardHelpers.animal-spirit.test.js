// @maintained-by-ai 2026-10-18
// MA-0275 owner lane: parseAnimalSpiritVariants truth-table (#497 helper-lane canon).
// Downstream behavior is owned elsewhere — grants: saveProcessing.animal-spirit.test.js
// (applyAnimalSpiritVariantGrant), te consumers: conditionEffects.animal-spirit.test.js,
// chooser threading: MonsterCardModal — no consumer echo legs here.
// Cross-pinned exclusions live in MonsterCardHelpers.ma0875-thp-clause.test.js:34-38
// (this row stays inert in parseTempHpGrantClause) and MonsterCardHelpers.save-variant-chooser.test.js:65-67.
// Fiction rows (#396): the Animal Spirit trio row is the ONLY trio on disk
// (#1195 deep-walk census: exactly ONE save_effect in the whole bestiary
// carries ANY trio header — Animal Lord/Animal Spirit, monsters.json
// :5264-5272) and its numbers (20 THP / 120 ft) collide with the feature
// text, so distinct-value and no-range legs are unreachable from disk —
// fictional rows pin that the thp/range regexes actually parse and the
// honest-null range transport. The old no-number "defaults fire" fiction pin
// was the fabrication blessing #1195 retired: a trio row without "gains N
// temporary hit points" now refuses (null + loud console.error).
// Trimmed: per-action Animal Lord inertness loop (no distinct branch — every sibling
// row lacks all trio headers; the header legs + Multiattack decoy below pin it).
import { describe, it, expect, vi } from 'vitest';
import monsters from '../../../public/data/monsters.json';
import { parseAnimalSpiritVariants } from './MonsterCardHelpers.js';

const animalLord = (monsters.monsters || monsters).find(m => m.name === 'Animal Lord');
const spiritRow = animalLord.actions.find(a => a.name === 'Animal Spirit');
const multiattackRow = animalLord.actions.find(a => a.name === 'Multiattack');

const HEADER = {
    fortify: 'Fortify (Forager Only).',
    prey: 'Marked as Prey (Hunter Only).',
    swarm: 'Pesky Swarm (Sage Only).',
};

describe('MA-0275 parseAnimalSpiritVariants', () => {
    it('parses the authored Animal Lord row — exact output (range 120 + Fortify 20 THP parsed from wording)', () => {
        expect(spiritRow.save_effect).toMatch(/gains 20 temporary hit points/i);
        expect(parseAnimalSpiritVariants(spiritRow)).toEqual({
            rangeFt: 120,
            variants: [
                { key: 'fortify', label: 'Fortify', form: 'Forager', tempHp: 20 },
                { key: 'marked_as_prey', label: 'Marked as Prey', form: 'Hunter' },
                { key: 'pesky_swarm', label: 'Pesky Swarm', form: 'Sage' },
            ],
        });
    });

    it.each([
        ['null action (modal may call with no stageAction)', null],
        ['Multiattack mentions Animal Spirit but carries no save_effect', multiattackRow],
        ['missing fortify header', { save_effect: `${HEADER.prey} ${HEADER.swarm}` }],
        ['missing prey header', { save_effect: `${HEADER.fortify} ${HEADER.swarm}` }],
        ['missing swarm header', { save_effect: `${HEADER.fortify} ${HEADER.prey}` }],
    ])('is byte-inert (null) — %s', (_label, action) => {
        expect(parseAnimalSpiritVariants(action)).toBeNull();
    });

    it('reads THP + range from the wording (fiction trio with distinct numbers — disk values collide with defaults)', () => {
        const result = parseAnimalSpiritVariants({
            description: 'one creature within 60 feet',
            save_effect: `${HEADER.fortify} The animal lord gains 35 Temporary Hit Points. ${HEADER.prey} ${HEADER.swarm}`,
        });
        expect(result.rangeFt).toBe(60);
        expect(result.variants[0].tempHp).toBe(35);
    });

    // Class A #1195 (S166 — #1184 §7.3's filing): the retired `|| 20` tail
    // fabricated a 20 THP grant on a trio row that never authored the number
    // ("defaults Fortify to 20 THP" was the fabrication blessing this pin
    // used to carry). The THP phrase is part of the row's authored shape — a
    // trio-header row without it refuses the WHOLE trio honestly (null = the
    // parser's refusal transport — the chooser does not arm), loud
    // console.error, zero writes. The fabricated 20 rides setTempHp game
    // state + the temp_hp log row at the save-outcome seam, so it must never
    // be laundered (20 is the book value — a book-true literal is still a
    // fabrication, the Death Ward lesson). Guard set = exactly the laundering
    // set of `Number(x) || 20`: missing phrase (NaN), rephrased verb (NaN),
    // zero capture (0). Direct RAW calls with explicit corrupt wording
    // (S49/#1166[a] discipline). Mutant: restore `|| 20` → the corrupt rows
    // ARM with a fabricated THP → every assertion reddens.
    it.each([
        ['no number at all', `${HEADER.fortify} The animal lord gains Temporary Hit Points. ${HEADER.prey} ${HEADER.swarm}`],
        ['rephrased verb (no "gains")', `${HEADER.fortify} The animal lord receives 20 Temporary Hit Points. ${HEADER.prey} ${HEADER.swarm}`],
        ['zero capture', `${HEADER.fortify} The animal lord gains 0 Temporary Hit Points. ${HEADER.prey} ${HEADER.swarm}`],
    ])('corrupt fortify tempHp (%s) → the trio refuses to arm (null) + loud console.error', (_label, save_effect) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(parseAnimalSpiritVariants({ description: 'one creature the animal lord can see', save_effect })).toBeNull();
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledWith(
                '[MA-0275] Animal Spirit — corrupt fortify tempHp (missing/non-finite/zero); the variant trio refuses to arm, zero writes (never launder):',
                { save_effect },
            );
        } finally {
            errSpy.mockRestore();
        }
    });

    it('healthy trio without a range phrase: rangeFt honest null (no tail on that leg), Fortify THP from the wording', () => {
        const result = parseAnimalSpiritVariants({
            description: 'one creature the animal lord can see',
            save_effect: `${HEADER.fortify} The animal lord gains 20 Temporary Hit Points. ${HEADER.prey} ${HEADER.swarm}`,
        });
        expect(result.rangeFt).toBeNull();
        expect(result.variants[0].tempHp).toBe(20);
    });
});
