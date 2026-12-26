// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0275 owner lane: parseAnimalSpiritVariants truth-table (#497 helper-lane canon).
// Downstream behavior is owned elsewhere — grants: saveProcessing.animal-spirit.test.js
// (applyAnimalSpiritVariantGrant), te consumers: conditionEffects.animal-spirit.test.js,
// chooser threading: MonsterCardModal — no consumer echo legs here.
// Cross-pinned exclusions live in MonsterCardHelpers.ma0875-thp-clause.test.js:47-54
// (this row stays inert in parseTempHpGrantClause) and MonsterCardHelpers.save-variant-chooser.test.js:64-69.
// Fiction rows (#396): the Animal Spirit trio row is the ONLY trio on disk
// (#1195 deep-walk census: exactly ONE save_effect in the whole bestiary
// carries ANY trio header — Animal Lord/Animal Spirit, monsters.json
// :5264-5272) and its numbers (20 THP / 120 ft) collide with the feature
// text, so distinct-value and no-range legs are unreachable from disk —
// fictional rows pin that the thp/range regexes actually parse and the
// honest-null range transport (MonsterCardModal gates the range check on
// `rangeFt != null`, so a NaN leak would arm it — null is load-bearing).
// The old no-number "defaults fire" fiction pin was the fabrication blessing
// #1195 retired: a trio row without "gains N temporary hit points" now
// refuses (null + loud console.error).
// Trimmed: per-action Animal Lord inertness loop (no distinct branch — every sibling
// row lacks all trio headers; the header legs + Multiattack decoy below pin it).
// Trim pass 2026-12-24: (1) missing-header fixtures now carry the THP phrase —
// bare header-only rows nulled at the THP guard even with a BROKEN header
// guard, so every header-guard mutant passed vacuously; the phrase is what
// makes each leg prove its own header is individually REQUIRED. (2) The
// with-range + no-range fiction legs consolidated into one table, and the
// no-range leg now carries a distinct 35 THP (was 20 = the disk value —
// redundant with the disk-row test). (3) Corrupt-tempHp table 3→2 rows: the
// "no number at all" face is the same no-match→NaN path as the rephrased-verb
// row, which is strictly stronger — a number IS present in the text but
// uncaptured, so a regex loosened past the "gains" anchor captures it and
// reddens.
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
const THP = 'The animal lord gains 20 Temporary Hit Points.';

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
        ['missing fortify header', { save_effect: `${HEADER.prey} ${THP} ${HEADER.swarm}` }],
        ['missing prey header', { save_effect: `${HEADER.fortify} ${THP} ${HEADER.swarm}` }],
        ['missing swarm header', { save_effect: `${HEADER.fortify} ${THP} ${HEADER.prey}` }],
    ])('is byte-inert (null) — %s', (_label, action) => {
        expect(parseAnimalSpiritVariants(action)).toBeNull();
    });

    it.each([
        ['range phrase present', 'one creature within 60 feet', 60],
        ['no range phrase — honest null (never NaN)', 'one creature the animal lord can see', null],
    ])('reads THP + range from the wording — %s (fiction trio, distinct 35 THP; disk 20/120 collide with the feature text)', (_label, description, expectedRangeFt) => {
        const result = parseAnimalSpiritVariants({
            description,
            save_effect: `${HEADER.fortify} The animal lord gains 35 Temporary Hit Points. ${HEADER.prey} ${HEADER.swarm}`,
        });
        expect(result.rangeFt).toBe(expectedRangeFt);
        expect(result.variants[0].tempHp).toBe(35);
    });

    // Class A #1195 (S166 — #1184 §7.3's filing): the retired `|| 20` tail
    // fabricated a 20 THP grant on a trio row that never authored the number
    // ("defaults Fortify to 20 THP" was the fabrication blessing this pin
    // used to carry). The THP phrase is part of the row's authored shape — a
    // trio row without it refuses the WHOLE trio honestly (null = the
    // parser's refusal transport — the chooser does not arm), loud
    // console.error, zero writes. The fabricated 20 rides setTempHp game
    // state + the temp_hp log row at the save-outcome seam, so it must never
    // be laundered (20 is the book value — a book-true literal is still a
    // fabrication, the Death Ward lesson). Guard set = the laundering set of
    // `Number(x) || 20` — NaN and 0 — pinned by two faces: rephrased verb
    // (no-match → NaN, and the "gains" anchor pin) and zero capture (0).
    // Direct RAW calls with explicit corrupt wording (S49/#1166[a]
    // discipline). Mutant: restore `|| 20` → the corrupt rows ARM with a
    // fabricated THP → every assertion reddens.
    it.each([
        ['rephrased verb (no "gains" — number present but uncaptured)', `${HEADER.fortify} The animal lord receives 20 Temporary Hit Points. ${HEADER.prey} ${HEADER.swarm}`],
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
});