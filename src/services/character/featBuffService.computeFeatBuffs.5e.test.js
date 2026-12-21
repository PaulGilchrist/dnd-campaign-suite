// @maintained-by-ai 2026-12-11
// featBuffService.computeFeatBuffs.5e.test.js — LANE #8/9 of the featBuffService
// nine-lane cluster (queue #2016-2024). Subject seam: computeFeatBuffs (featBuffService.js:531-577),
// 5e TEXT path: the single-feat parser for benefits that are bare STRINGS (5e disk rows).
// Canonical seam map lives in the lane #1 header
// (featBuffService.applyFeatBuffsToFormData.test.js, #2016 law) — READ FIRST.
//
// THIS LANE CONTRACT (#2023):
//   - BENEFIT_TEXT_RULES_5E FIRST-MATCH-WINS ORDER is OURS: rules scan top-to-bottom and
//     the FIRST matching leg claims the whole text (parse5eBenefitText returns at once),
//     so table order is behavior. Disk enumeration (2026-10-16: 42 feats / 87 string
//     benefits) found ZERO multi-leg collisions, so every order-boundary probe below is a
//     labeled SYNTHETIC dual-match run against the real parser's observed output.
//     Order canon pinned: OR-pattern (L96) before single-score (L97) before
//     choose/chosen (L98-99); proficiency-with (L100) before proficiency-choice (L101) and
//     before save-proficiency (L102); HP-per-level (L105) before HP-flat (L106);
//     RESISTANCE_PATTERN LAST (L108).
//   - PASSIVE BENEFIT FALLBACK is OURS: 66 of 87 disk benefit strings fall through the
//     whole table to {name:'Passive Benefit', description:text, type:'passive'} — pinned
//     inside the disk-row envelopes (Athlete, Linguist), no dedicated probe needed.
//   - RESISTANCE REGEX SEMANTICS are OURS: have|gain alternation + single (\w+) capture
//     with the family 'the' guard (negative lookahead — an untyped "resistance to the …"
//     names NO damage type; owner ruling 2026-12-18 convergence, the same idiom as
//     raceBuffService.add5eTraitResistances), probed synthetically below. The disk
//     Dungeon Delver row is the guard's ONLY disk carrier ('You have resistance to the
//     damage dealt by traps' — the bare capture used to grant the literal 'the'); the
//     post-guard envelope (no resistance, benefit falls to Passive Benefit) is pinned
//     through the aggregate by twin #2019 (computeAllFeatBuffs.5e).
//     LATENT finding (grep-verified 2026-12-18, feats.json current bytes): the
//     single-token capture limitation CANNOT diverge on disk — the disk carries only
//     TWO "resistance to" hits (Dungeon Delver's untyped trap row + Elemental Adept's
//     description "ignore resistance to", which the have|gain prefix never matches)
//     and ZERO coordinated "resistance to A and B" carriers.
//   - 5e FEAT-LEVEL AUTOMATION ATTACH (L563-573) is OURS for the SINGLE-OBJECT branch
//     (disk Athlete): {name: feat.name, description: feat.description (verbatim ARRAY on
//     disk 5e rows), type: auto.type || 'passive', automation: auto} appends AFTER the
//     text-derived features. The ARRAY branch (disk Alert, 3 rows) is pinned by twin
//     #2019's aggregate test and its 2024-path negation by twin #2022 — not re-pinned here.
//   - The shared L539 entry guard (null/undefined/benefit-less feats → empty envelope) is
//     pinned by twin #2022 for both rulesets; the 5e-specific interaction pinned HERE is
//     that an orphan automation on a benefits-less feat NEVER reaches the attach.
//
// FIXTURES: verbatim rows from public/data/feats.json (mandatory disk check done
// 2026-10-16), cloneDeep per pick so no pin mutates the imported module. Disk quirks
// pinned honestly: disk ASIs are amount 1 with ', to a maximum of 20.' suffix; Heavily
// Armored carries a stray-space-before-comma quirk; disk carried NO HP-increase text
// until the B1-5 seven-feats fix (Tough now carries it — the HP-per-level leg's ONLY
// disk carrier, pinned in the surfacing block below) and still has NO digit-language
// row (Linguist's 'three languages' WORD-numeral MISSES the \d+ LANGUAGE
// leg → Passive Benefit fallback). The L98 choose-leg and L106 HP-flat leg never fire on
// disk and are probed SYNTHETICALLY only; L101 never fires in any lane (no disk text).
//
// SHED HERE (2026-12-11 trim — duplicate pins; coverage kept in the stronger sibling):
//   entry-guard null/undefined/{} → #2022 (shared L539 guard, superset of shapes incl.
//   non-array/empty benefits); Actor / Dungeon Delver / Alert-array / standalone-
//   initiative disk envelopes → #2019 (identical parse paths, disk-referenced fixtures
//   plus featName stamps); dedicated passive-fallback probe → the Athlete/Linguist
//   envelopes already pin its exact shape; structural probe (benefits:[] + type-less
//   automation) → dead synthetic branches no disk row reaches.
//
// LIVENESS (verified by grep 2026-10-16): LIVE — FeatItemDetails.jsx:18 calls
// computeFeatBuffs(feat, ruleset) directly for the wizard feat detail pane, and every
// computeAllFeatBuffs call routes through it per feat (featBuffService.js:597).
// No timers, no spies (parser is pure — nothing to restore), exact envelopes only.

import { describe, it, expect } from 'vitest';
import { cloneDeep } from 'lodash';

import feats5e from '../../../public/data/feats.json' with { type: 'json' };

import { computeFeatBuffs } from './featBuffService.js';

const EMPTY = {
  abilityScoreIncreases: [],
  proficiencies: [],
  resistances: [],
  features: [],
};

const pickFeat = name => {
  const row = feats5e.find(f => f.name === name);
  if (!row) throw new Error(`public/data/feats.json no longer contains '${name}' — re-anchor this lane`);
  return cloneDeep(row);
};

describe('computeFeatBuffs — 5e text path (single-feat parser, first-match-wins)', () => {
  describe('entry guard + input tolerance (L539, L553)', () => {
    it('never reaches the L563-573 attach for an orphan automation on a benefits-less feat', () => {
      expect(computeFeatBuffs({ name: 'Orphan', automation: { type: 'orphan' } }, '5e')).toEqual(EMPTY);
    });

    it('skips non-string benefit entries (L553 guard) — only the string entry parses', () => {
      const result = computeFeatBuffs(
        { benefits: ['Increase your Charisma score by 1, to a maximum of 20.', null, 42, {}] },
        '5e'
      );

      expect(result).toEqual({
        abilityScoreIncreases: [
          { name: 'Charisma', amount: 1, isChoice: false, max_value: 20 },
        ],
        proficiencies: [],
        resistances: [],
        features: [],
      });
    });
  });

  describe('ASI legs and table order (L96-99 before everything else)', () => {
    it('parses disk Athlete: ABILITY_OR leg (L96) claims the or-text before ABILITY, remaining strings fall to Passive Benefit, single automation object attaches last', () => {
      const feat = pickFeat('Athlete');

      expect(computeFeatBuffs(feat, '5e')).toEqual({
        abilityScoreIncreases: [
          { name: 'Strength', amount: 1, isChoice: true, max_value: 20 },
          { name: 'Dexterity', amount: 1, isChoice: true, max_value: 20 },
        ],
        proficiencies: [],
        resistances: [],
        features: [
          { name: 'Passive Benefit', description: 'When you are prone, standing up uses only 5 feet of your movement.', type: 'passive' },
          { name: 'Passive Benefit', description: "Climbing doesn't cost you extra movement.", type: 'passive' },
          { name: 'Passive Benefit', description: 'You can make a running long jump or a running high jump after moving only 5 feet on foot, rather than 10 feet.', type: 'passive' },
          {
            name: 'Athlete',
            description: ['You have undergone extensive physical training to gain the following benefits:'],
            type: 'passive_buff',
            automation: {
              type: 'passive_buff',
              target: 'self',
              effect: 'climbing_speed',
              // B1-9 follow-through 2026-12-20: disk deleted the inert
              // bonusExpression:'speed' (the climb-speed reader at
              // CharSheet.jsx:197-200 checks effect PRESENCE only, never
              // bonusExpression) — pin flipped with the deletion as ONE unit
              // (Data Authority law: code follows corrected data, same change).
              casting_time: '1 action',
            },
          },
        ],
      });
    });

    it('parses disk Heavily Armored: ABILITY leg tolerates the disk "by 1 ," spacing quirk; PROFICIENCY leg (L100) title-cases the with-capture', () => {
      const feat = pickFeat('Heavily Armored');
      // Disk sanity: the ASI string really carries the stray space before the comma.
      expect(feat.benefits[0]).toBe('Increase your Strength score by 1 , to a maximum of 20.');

      expect(computeFeatBuffs(feat, '5e')).toEqual({
        abilityScoreIncreases: [
          { name: 'Strength', amount: 1, isChoice: false, max_value: 20 },
        ],
        proficiencies: [
          { name: 'Heavy Armor', type: 'proficiency' },
        ],
        resistances: [],
        features: [],
      });
    });

    it('SYNTHETIC order probe (no disk row collides): OR leg (L96) unanchored-scans past a leading single-score clause and claims the or-text — the ABILITY leg never fires, max_value 30 captured', () => {
      // Disk enumeration: zero multi-leg texts exist, so this dual-match boundary is
      // fabricated and labeled. Envelope is the real parser's observed output.
      const result = computeFeatBuffs(
        { benefits: ['Increase your Constitution score by 1. Increase your Strength or Dexterity score by 2, to a maximum of 30.'] },
        '5e'
      );

      expect(result).toEqual({
        abilityScoreIncreases: [
          { name: 'Strength', amount: 2, isChoice: true, max_value: 30 },
          { name: 'Dexterity', amount: 2, isChoice: true, max_value: 30 },
        ],
        proficiencies: [],
        resistances: [],
        features: [],
      });
    });

    it('SYNTHETIC pushAbilityIncrease quirk (L56): isChoice comes from the " or " substring, not from the OR leg — non-contiguous or-text misses ABILITY_OR and yields ONE Strength entry flagged choice', () => {
      const result = computeFeatBuffs(
        { benefits: ['Increase your Strength score by 1 or Dexterity score by 1'] },
        '5e'
      );

      expect(result).toEqual({
        abilityScoreIncreases: [
          { name: 'Strength', amount: 1, isChoice: true, max_value: 20 },
        ],
        proficiencies: [],
        resistances: [],
        features: [],
      });
    });

    it('SYNTHETIC ABILITY_CHOOSE leg (L98, 0 disk rows): "Increase it by" variant parses as any-choice with verbatim description', () => {
      const result = computeFeatBuffs(
        { benefits: ['Choose one ability score. Increase it by 1, to a maximum of 20.'] },
        '5e'
      );

      expect(result.abilityScoreIncreases).toEqual([
        {
          name: 'any',
          amount: 1,
          isChoice: true,
          description: 'Choose one ability score. Increase it by 1, to a maximum of 20.',
          max_value: 20,
        },
      ]);
    });
  });

  describe('chosen ability + saving throw proficiency (disk Resilient spans L99/L102)', () => {
    it('parses disk Resilient end-to-end: CHOSEN leg (L99) ASI, "proficiency IN saving throws" misses L100, SAVE_PROFICIENCY leg builds the fallbackTypes feature, feat automation attaches after', () => {
      const feat = pickFeat('Resilient');

      expect(computeFeatBuffs(feat, '5e')).toEqual({
        abilityScoreIncreases: [
          {
            name: 'any',
            amount: 1,
            isChoice: true,
            description: 'Increase the chosen ability score by 1, to a maximum of 20.',
            max_value: 20,
          },
        ],
        proficiencies: [],
        resistances: [],
        features: [
          {
            name: 'Resilient',
            description: 'You gain proficiency in saving throws using the chosen ability.',
            type: 'saving_throw',
            automation: {
              type: 'save_proficiency',
              saveType: 'Strength',
              fallbackTypes: ['Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'],
            },
          },
          {
            name: 'Resilient',
            description: ['Choose one ability score. You gain the following benefits:'],
            type: 'save_proficiency',
            automation: {
              type: 'save_proficiency',
              saveType: 'Strength',
              fallbackTypes: ['Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'],
            },
          },
        ],
      });
      // fallbackTypes stay INTACT at this seam — the resolver that consumes them is #2021.
    });

    it('SYNTHETIC ordering probe: PROFICIENCY leg (L100) claims with-phrases ahead of SAVE_PROFICIENCY (L102, needs the disk "in" wording) and PROFICIENCY_CHOICE (L101, disk-unreachable) — a with-phrase is non-choice even when it contains choice wording', () => {
      const withSave = computeFeatBuffs(
        { benefits: ['You gain proficiency with saving throws using the chosen ability.'] },
        '5e'
      );
      expect(withSave).toEqual({
        abilityScoreIncreases: [],
        proficiencies: [
          { name: 'Saving Throws Using The Chosen Ability', type: 'proficiency' },
        ],
        resistances: [],
        features: [],
      });

      const withChoice = computeFeatBuffs(
        { benefits: ['You gain proficiency with any combination of two tools of your choice.'] },
        '5e'
      );
      expect(withChoice).toEqual({
        abilityScoreIncreases: [],
        proficiencies: [
          { name: 'Any Combination Of Two Tools Of Your Choice', type: 'proficiency' },
        ],
        resistances: [],
        features: [],
      });
    });
  });

  describe('value legs (speed; HP+language legs disk-unreachable)', () => {
    it('parses disk Mobile verbatim speed text through SPEED_PATTERN (L103)', () => {
      const mobile = pickFeat('Mobile');
      const result = computeFeatBuffs({ benefits: [mobile.benefits[0]] }, '5e');

      expect(result).toEqual({
        abilityScoreIncreases: [],
        proficiencies: [],
        resistances: [],
        features: [
          { name: 'Speed Bonus', description: 'Your speed increases by 10 feet.', type: 'speed', value: 10 },
        ],
      });
    });

    it('SYNTHETIC order probe (dual-leg string; the disk HP-text carrier is now Tough — pinned in the surfacing block below): HP_PER_LEVEL (L105) wins over HP_FLAT (L106) and first-match-return kills the flat leg', () => {
      const result = computeFeatBuffs(
        { benefits: ['your hit point maximum increases by an additional 2 hit points; your hit point maximum increases by 10'] },
        '5e'
      );

      expect(result).toEqual({
        abilityScoreIncreases: [],
        proficiencies: [],
        resistances: [],
        features: [
          {
            name: 'Hit Point Bonus',
            description: 'your hit point maximum increases by an additional 2 hit points; your hit point maximum increases by 10',
            type: 'hp_per_level',
            value: 2,
          },
        ],
      });
    });

    it('SYNTHETIC language leg (disk has no digit-language row): LANGUAGE_PATTERN (L107) captures the numeral', () => {
      const result = computeFeatBuffs({ benefits: ['You learn 2 languages of your choice'] }, '5e');

      expect(result.features).toEqual([
        { name: 'Language Bonus', description: 'You learn 2 languages of your choice', type: 'language', value: 2 },
      ]);
    });

    it('disk Linguist: the WORD numeral "three languages" MISSES the \\d+ LANGUAGE leg — both non-ASI strings fall through to Passive Benefit', () => {
      const feat = pickFeat('Linguist');
      expect(feat.benefits[1]).toBe('You learn three languages of your choice.');

      expect(computeFeatBuffs(feat, '5e')).toEqual({
        abilityScoreIncreases: [
          { name: 'Intelligence', amount: 1, isChoice: false, max_value: 20 },
        ],
        proficiencies: [],
        resistances: [],
        features: [
          { name: 'Passive Benefit', description: 'You learn three languages of your choice.', type: 'passive' },
          { name: 'Passive Benefit', description: "You can ably create written ciphers. Others can't decipher a code you create unless you teach them, they succeed on an Intelligence check (DC equal to your Intelligence score + your proficiency bonus), or they use magic to decipher it.", type: 'passive' },
        ],
      });
    });
  });

  describe('resistance regex internals (RESISTANCE_PATTERN last, L108)', () => {
    it('SYNTHETIC ordering probe: RESISTANCE is LAST — dual-match texts with chosen-ASI, plain-ASI, or speed wording never reach the resistance leg', () => {
      const chosen = computeFeatBuffs(
        { benefits: ['Increase the chosen ability score by 2 and you have resistance to fire'] },
        '5e'
      );
      expect(chosen).toEqual({
        abilityScoreIncreases: [
          {
            name: 'any',
            amount: 2,
            isChoice: true,
            description: 'Increase the chosen ability score by 2 and you have resistance to fire',
            max_value: 20,
          },
        ],
        proficiencies: [],
        resistances: [],
        features: [],
      });

      const asi = computeFeatBuffs(
        { benefits: ['Increase your Strength score by 1 and you have resistance to fire'] },
        '5e'
      );
      expect(asi.abilityScoreIncreases).toEqual([
        { name: 'Strength', amount: 1, isChoice: false, max_value: 20 },
      ]);
      expect(asi.resistances).toEqual([]);

      const speed = computeFeatBuffs(
        { benefits: ['Your speed increases by 10 feet and you have resistance to fire'] },
        '5e'
      );
      expect(speed.features).toEqual([
        { name: 'Speed Bonus', description: 'Your speed increases by 10 feet and you have resistance to fire', type: 'speed', value: 10 },
      ]);
      expect(speed.resistances).toEqual([]);
    });

    it('SYNTHETIC regex alternation + single capture + family \'the\' guard (LIMITATION NOTE: single-token capture is LATENT — zero coordinated disk carriers, grep-verified 2026-12-18): gain-form parses, capture stops at the first word, untyped "the" grants nothing', () => {
      const gain = computeFeatBuffs({ benefits: ['You gain resistance to cold'] }, '5e');
      expect(gain.resistances).toEqual(['cold']);

      const firstWord = computeFeatBuffs({ benefits: ['You have resistance to fire and poison'] }, '5e');
      expect(firstWord.resistances).toEqual(['fire']);

      // 'the' guard (owner ruling 2026-12-18 convergence): the disk Dungeon Delver
      // row's untyped clause no longer grants the literal 'the' — the benefit falls
      // through the whole rule table to Passive Benefit.
      const untyped = computeFeatBuffs({ benefits: ['You have resistance to the damage dealt by traps.'] }, '5e');
      expect(untyped.resistances).toEqual([]);
      expect(untyped.features).toEqual([
        { name: 'Passive Benefit', description: 'You have resistance to the damage dealt by traps.', type: 'passive' },
      ]);
    });
  });

  describe('surfacing markers on the three narrative-feat rows (owner ruling 2026-12-19 Q5, D=Y, cold-disk)', () => {
    // Charger / Defensive Duelist / Inspiring Leader carried NO benefits array — the
    // L546 entry gate returned the empty envelope, so their feat-level automations
    // (attack_rider / reaction_bonus / temp_hp_buff) NEVER reached the L570-580
    // attach: rules.js applyFeatBuffs → addFeatFeatures → allFeatures →
    // playerStats.automation stayed empty for these feats (inert in the feature UI).
    // The ruling sanctioned authoring the markers on disk: benefits = the row's OWN
    // book-verified text verbatim (2014 PHB Charger + Inspiring Leader; Xanathar's
    // Guide to Everything Defensive Duelist), keeping ONE canonical shape (5e string
    // benefits) with ZERO authored words. All four strings miss the whole
    // BENEFIT_TEXT_RULES_5E table (no ASI/proficiency/speed/initiative/HP/language/
    // resistance wording in the book text) → Passive Benefit fallback, then the
    // feat-level automation attaches last. Inspiring Leader additionally carries
    // automation.multiTargetAlly (the multi-target temp-HP lane's routing marker —
    // census-pinned in tempHpBuffHandler.multiTargetAlly.5eBuffExpression.test.js;
    // not re-pinned here).
    const NARRATIVE_FEATS = [
      ['Charger', 'attack_rider'],
      ['Defensive Duelist', 'reaction_bonus'],
      ['Inspiring Leader', 'temp_hp_buff'],
    ];

    it.each(NARRATIVE_FEATS)('%s: benefits are the row description verbatim and the feat-level automation attaches (surfacing restored)', (name, autoType) => {
      const feat = pickFeat(name);

      // Markers-only authoring: the benefits strings ARE the row's own description
      // bytes (book-verified) — no text drift, no fabricated list structure.
      expect(feat.benefits).toEqual(feat.description);

      const result = computeFeatBuffs(feat, '5e');

      // No mechanical derivation from narrative text — these feats grant no ASI /
      // proficiency / resistance per their book text.
      expect(result.abilityScoreIncreases).toEqual([]);
      expect(result.proficiencies).toEqual([]);
      expect(result.resistances).toEqual([]);

      // Passive Benefit per string + the row's automation threaded last (L570-580).
      expect(result.features).toEqual([
        ...feat.benefits.map(text => ({ name: 'Passive Benefit', description: text, type: 'passive' })),
        { name, description: feat.description, type: autoType, automation: feat.automation },
      ]);
    });
  });

  describe('surfacing markers on the seven-feat rows (owner ruling B1-5 2026-12-20 — the #779 fix extended; cold-disk)', () => {
    // The SAME benefits-less defect the block above fixed for Charger / Defensive
    // Duelist / Inspiring Leader affected SEVEN more 5e rows: the L546 entry gate
    // returned the empty envelope for all seven. elemental-adept · lucky ·
    // savage-attacker · tough carried feat-level automations that NEVER reached
    // the L570-580 attach, and magic-initiate · ritual-caster · skilled (no
    // automation at all) stayed gate-blocked in the CharSummary popup Benefits
    // lane (CharSummary.jsx:489 `feat.benefits && feat.benefits.length > 0`) and
    // the benefits-iterating validators. The ruling: add the verbatim book
    // benefits text — benefits = the row's OWN description bytes (2014 PHB text,
    // per-row rules-verified 2026-12-20), ZERO authored words, ONE canonical
    // shape (5e string benefits).
    //
    // Per-row parse facts under BENEFIT_TEXT_RULES_5E (first-match-wins):
    //   • Tough — the FIRST disk carrier of HP text: its second sentence hits
    //     HP_PER_LEVEL ("...increases by an additional 2 hit points") → Hit Point
    //     Bonus (the synthetic dual-leg probe above remains the order proof).
    //   • Skilled — PROFICIENCY_CHOICE claims the string → {name:'Three Skills
    //     Or Tools', isChoice:true}; isChoice entries are inert on the rules.js
    //     applyProficiencyFeatBuffs trunk (non-choice only) and the 5e skill/tool
    //     lanes count Skilled by NAME (countSkilledUses).
    //   • Elemental Adept — "ignore resistance to" never matches the have|gain
    //     RESISTANCE prefix (the LATENT-finding note at the top of this file) →
    //     Passive Benefit fallback like the #779 trio.
    //   • Lucky / Savage Attacker — every string misses the table → Passive
    //     Benefit; the automation attaches last.
    //   • Magic Initiate / Ritual Caster — no automation on the row → no
    //     L570-580 attach; the text-only envelope IS the ungate.

    const SEVEN_FEAT_NAMES = [
      'Elemental Adept', 'Lucky', 'Savage Attacker', 'Tough',
      'Magic Initiate', 'Ritual Caster', 'Skilled',
    ];

    it.each(SEVEN_FEAT_NAMES)('%s: benefits are the row description verbatim (markers-only authoring, #779 shape)', (name) => {
      const feat = pickFeat(name);
      expect(feat.benefits).toEqual(feat.description);
    });

    it.each([
      ['Elemental Adept', 'passive_rule'],
      ['Lucky', 'lucky_point'],
      ['Savage Attacker', 'passive_rule'],
    ])('%s: every benefit string falls through the table to Passive Benefit and the feat-level automation attaches (surfacing restored)', (name, autoType) => {
      const feat = pickFeat(name);

      const result = computeFeatBuffs(feat, '5e');

      expect(result.abilityScoreIncreases).toEqual([]);
      expect(result.proficiencies).toEqual([]);
      expect(result.resistances).toEqual([]);
      expect(result.features).toEqual([
        ...feat.benefits.map(text => ({ name: 'Passive Benefit', description: text, type: 'passive' })),
        { name, description: feat.description, type: autoType, automation: feat.automation },
      ]);
    });

    it('Tough: the first disk HP-text carrier — HP_PER_LEVEL claims the string (Hit Point Bonus, value 2) and the passive_buff automation attaches last', () => {
      const feat = pickFeat('Tough');

      const result = computeFeatBuffs(feat, '5e');

      expect(result.abilityScoreIncreases).toEqual([]);
      expect(result.proficiencies).toEqual([]);
      expect(result.resistances).toEqual([]);
      expect(result.features).toEqual([
        { name: 'Hit Point Bonus', description: feat.benefits[0], type: 'hp_per_level', value: 2 },
        { name: 'Tough', description: feat.description, type: 'passive_buff', automation: feat.automation },
      ]);
    });

    it.each(['Magic Initiate', 'Ritual Caster'])('%s: no automation on the row — three Passive Benefits and NO attach (the text-only envelope is the ungate)', (name) => {
      const feat = pickFeat(name);
      expect(feat.automation).toBeUndefined();

      const result = computeFeatBuffs(feat, '5e');

      expect(result.abilityScoreIncreases).toEqual([]);
      expect(result.proficiencies).toEqual([]);
      expect(result.resistances).toEqual([]);
      expect(result.features).toEqual(
        feat.benefits.map(text => ({ name: 'Passive Benefit', description: text, type: 'passive' }))
      );
    });

    it('Skilled: PROFICIENCY_CHOICE claims the single book string — choice proficiency, empty features (isChoice stays inert on the rules trunk)', () => {
      const feat = pickFeat('Skilled');

      expect(computeFeatBuffs(feat, '5e')).toEqual({
        abilityScoreIncreases: [],
        proficiencies: [
          { name: 'Three Skills Or Tools', type: 'proficiency', isChoice: true },
        ],
        resistances: [],
        features: [],
      });
    });
  });
});