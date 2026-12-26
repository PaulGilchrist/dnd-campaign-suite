// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 improve-and-trim: 41→27 tests. Removed same-branch twins
// (guard {} vs 123; bare-name + uppercase prefix rejects; 'Choose 12' parseInt twin;
// empty-benefits twin of the no-description row; 'these tools' twin of the count-token
// row; 'two different Artisan's'/'two skills or tools' word-count twins of the disk +
// digit rows; 'alone' mid-word twin owned by the featBuffService shared-pattern pins;
// '2 Gaming Tools' generic-digit twin). kindMatch 'kind'-absence + interior /i merged
// into one 'Choose KIND OF' row ('ONE KIND OF' exercised the 'one' group via /i, not
// the absence — the old pair was not twins). Two fabricated-input quirk pins retired
// (interior-whitespace survival, non-'(see' parenthetical): no disk carriers, and
// broadening either behavior would be an improvement, not a regression. STRENGTHENED:
// the keyword-filter null row's old description ('...in a skill') returned null via
// extraction failure even with the filter deleted — replaced with an extraction-
// parseable description only the keyword filter can reject. Fixture attribution fixed:
// the or-string is Monk's, not Cleric's (2024 Cleric tool_proficiencies is '').
// toolValidation PARSING lane (#2063): pure-string regex parsing of parseToolChoiceString
// ('Choose N ...' extraction + category-name normalization) and parseFeatToolProficiency
// (2024 feat benefit descriptions). ZERO mocks: neither export ever fetches — the
// module's dataLoader import is inert in this lane (probe-verified).
// SEAM MAP (siblings cited, never re-pinned here):
// - .limits.test.js (#2061) — the same disk bg/class strings through fetch→limit
//   aggregation; here only the parse contracts, no fetch involved.
// - .major-feature.test.js (#2062) — 'Tool: ' prefix row extraction is owned there.
// - .services.test.js (#2064) — getToolsByCategory units.
// - .test.js (#2065) — normalizeCategory direct-unit lane; here normalization is pinned
//   only through parse outputs: table hits ('Gaming Set'→'Gaming Sets', 'Musical
//   Instruments'→'Musical Instrument'), the unknown-category verbatim pass-through
//   ('Gaming Tool'), and the case-sensitive table miss (lowercase feat description).
// - featBuffService.computeFeatBuffs.2024.test.js — the shared NUM_WORD_PATTERN's
//   lookbehind faces ('twenty-one'/'alone') are pinned THERE against the single source
//   (W16(a)); here one consumer-wiring row remains ('twenty-one' through this module's
//   regexes). 'one'-count words are NOT pinned for parseFeatToolProficiency:
//   wordToNum.one===1 is indistinguishable from the `|| 1` fallback.
// Disk honesty: fixtures are verbatim public/data/2024/{backgrounds,classes,feats}.json
// (Guard bg "Choose one kind of Gaming Set", Bard "Choose 3 Musical Instruments (see
// chapter 6)", Monk "Choose one type of Artisan's Tools or Musical Instrument",
// Crafter/Musician/Skilled feat descs). No disk string uses digit counts or count words
// other than 'three'/'one', so extra count rows are clearly-labeled fabricated
// defensive pins; the digit rows pinned the fixpass#438 wordToNum digit-key fix (the
// regex always promised digits — '10' additionally pins the pattern's backtracking).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

import {
  parseToolChoiceString,
  parseFeatToolProficiency,
} from './toolValidation.js';

const NO_CHOICE = { count: 0, categories: [], isChoice: false };

const diskFeats = JSON.parse(readFileSync('public/data/2024/feats.json', 'utf8'));
const diskFeat = (name) => diskFeats.find((f) => f.name === name);

describe('toolValidation - parseToolChoiceString', () => {
  it.each([
    // guard branch (`!x || typeof`): undefined is the missing-field face, '' the
    // empty-string boundary, and a truthy non-string is the only face that fails if
    // the typeof half of the guard is dropped (falsy inputs pass `!x` regardless)
    [undefined], [''], [123],
    // strict-cased 'Choose' prefix: a case near-miss is not a choice string (it flows
    // upstream to preSelected); fails if the gate is ever made case-insensitive
    ['choose one type of Gaming Sets'],
    // whitespace-only passes the guard, trim('   ')→'' then fails the prefix test
    ['   '],
    // final fall-through: 'Choose 1' pins the tail requirement after \d+,
    // 'choose one X' pins that word-counts need digits (countMatch \d+ boundary)
    ['Choose 1'], ['Choose one Gaming Tools of your choice'],
  ])('returns the no-choice default for %j', (input) => {
    expect(parseToolChoiceString(input)).toEqual(NO_CHOICE);
  });

  it.each([
    // disk verbatim: Bard class (parenthetical suffix stripped, plural normalized)
    ['Choose 3 Musical Instruments (see chapter 6)', { count: 3, categories: ['Musical Instrument'], isChoice: true }],
    // disk verbatim: Monk class (or-split into two normalized categories)
    ["Choose one type of Artisan's Tools or Musical Instrument", { count: 1, categories: ["Artisan's Tools", 'Musical Instrument'], isChoice: true }],
    // disk verbatim: Gaming Set background (kindMatch 'one' group + singular normalized)
    ['Choose one kind of Gaming Set', { count: 1, categories: ['Gaming Sets'], isChoice: true }],
    // kindMatch without the 'one' group AND interior case-insensitivity in one row
    // ('ONE KIND OF' would exercise the 'one' group via /i, not its absence)
    ['Choose KIND OF Gaming Sets', { count: 1, categories: ['Gaming Sets'], isChoice: true }],
    // fabricated: the countMatch 'of your choice' suffix-strip alternative (Bard pins
    // the '(see …)' one); fabricated: outer trim + tolerated trailing period
    ["Choose 2 Artisan's Tools of your choice", { count: 2, categories: ["Artisan's Tools"], isChoice: true }],
    ['  Choose 2 Gaming Sets.  ', { count: 2, categories: ['Gaming Sets'], isChoice: true }],
  ])('parses %j', (input, expected) => {
    expect(parseToolChoiceString(input)).toEqual(expected);
  });

  it('pins the or-split contract: splitting requires the "one type of" wording', () => {
    // QUIRK (probed): a counted or-string misses orMatch and keeps the whole tail as
    // one unmatched category via countMatch
    expect(parseToolChoiceString('Choose 1 Gaming Sets or Musical Instruments'))
      .toEqual({ count: 1, categories: ['Gaming Sets or Musical Instruments'], isChoice: true });
  });
});

describe('toolValidation - parseFeatToolProficiency', () => {
  it.each([
    // guards: falsy feat (undefined) vs truthy-feat-missing-benefits ({}); each fails
    // if its half of the guard is dropped (the other would throw instead)
    [undefined], [{}],
    // type filter: an extraction-perfect description still fails without type
    // 'proficiency' — fails if the type check is dropped (genericMatch would parse it)
    [{ benefits: [{ type: 'utility', description: 'You gain proficiency with three Musical Instruments of your choice' }] }],
    // proficiency benefit with no description: a type-only predicate would reach
    // desc.match(undefined) and throw instead of returning null
    [{ benefits: [{ type: 'proficiency' }] }],
    // keyword filter: an extraction-perfect description WITHOUT tool/instrument —
    // only the keyword filter can return null here (genericMatch would parse it)
    [{ benefits: [{ type: 'proficiency', description: 'You gain proficiency with three skills of your choice' }] }],
    // 'of your choice' present but no count token before the category: the count-word
    // requirement is real (dropping it would parse 'set of tool' with count 1)
    [{ benefits: [{ type: 'proficiency', description: 'You gain proficiency with a set of tool of your choice' }] }],
  ])('returns null for %j', (feat) => {
    expect(parseFeatToolProficiency(feat)).toBeNull();
  });

  it('parses the three tool-granting feats on disk verbatim', () => {
    // Crafter (+ Fast Crafting table tail and decoy benefit types), Musician, Skilled —
    // the complete disk tool-proficiency feat set for 2024.
    expect(diskFeat('Crafter')).toBeTruthy();
    expect(parseFeatToolProficiency(diskFeat('Crafter')))
      .toEqual({ count: 3, categories: ["Artisan's Tools"], isAny: false });
    expect(diskFeat('Musician')).toBeTruthy();
    expect(parseFeatToolProficiency(diskFeat('Musician')))
      .toEqual({ count: 3, categories: ['Musical Instrument'], isAny: false });
    expect(diskFeat('Skilled')).toBeTruthy();
    expect(parseFeatToolProficiency(diskFeat('Skilled')))
      .toEqual({ count: 3, categories: [], isAny: true });
  });

  it.each([
    // fabricated: generic branch's optional 'different' leg + word count (disk Musician
    // has no 'different'); wordToNum.two's only carrier after the twin trim
    ['You gain proficiency with two different Musical Instruments of your choice', { count: 2, categories: ['Musical Instrument'], isAny: false }],
    // QUIRK (probed): generic categories pass through normalizeCategory —
    // 'Gaming Tool' is not in the table and survives verbatim
    ['You gain proficiency with one Gaming Tool of your choice', { count: 1, categories: ['Gaming Tool'], isAny: false }],
    // QUIRK (probed): keyword match is case-insensitive but the normalization
    // table is case-sensitive — a lowercase description yields an unnormalized category
    ['you gain proficiency with two musical instruments of your choice', { count: 2, categories: ['musical instruments'], isAny: false }],
  ])('extracts count and category from %j', (description, expected) => {
    expect(parseFeatToolProficiency({ benefits: [{ type: 'proficiency', description }] })).toEqual(expected);
  });

  it.each([
    // FIXED (fixpass#438): digit counts the numWords regex always accepted resolve
    // through wordToNum's digit keys — single-digit key (crafter branch) …
    ["You gain proficiency with 2 different Artisan's Tools of your choice", { count: 2, categories: ["Artisan's Tools"], isAny: false }],
    // … and the two-digit key: '10' pins the regex backtracking (the '1' alternative
    // fails \s+ at '0', the engine reaches '10' — the digit key must carry it)
    ['You gain proficiency with 10 skills or tools of your choice', { count: 10, categories: [], isAny: true }],
  ])('honors the digit counts the regex accepts for %j', (description, expected) => {
    expect(parseFeatToolProficiency({ benefits: [{ type: 'proficiency', description }] })).toEqual(expected);
  });

  it('rejects mid-word count matches (the lookbehind consumer wiring)', () => {
    // FIXED (fixpass#438/numWordPattern): 'twenty-one' embeds 'one' behind a hyphen —
    // the shared pattern's lookbehind rejects it, so this lane's contract is null
    // (unparseable), NOT a 1-discarding-twenty misread. The pattern's own faces
    // ('twenty-one'/'alone') are pinned in featBuffService's shared-pattern tests;
    // this row pins that THIS module builds its regexes from the guarded pattern.
    expect(parseFeatToolProficiency({ benefits: [{ type: 'proficiency', description: "You gain proficiency with twenty-one different Artisan's Tools of your choice" }] }))
      .toBeNull();
  });
});
