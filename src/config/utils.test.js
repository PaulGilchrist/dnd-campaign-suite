// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Unit tests for the character-creation validation utils (src/config/utils.js).
//
// Seam policy:
// - dataLoader.loadValidationRules / getCachedPointBuyCosts are mocked: they are
//   thin JSON-fetch/cache wrappers. These tests pin the rules → verdict contract,
//   including the documented fallbacks when the loaded rules are partial.
// - raceBuffService.computeRaceBuffs is mocked to pin HOW validateAbilityTotals
//   consumes racial increases (ONE merged race+subrace call, ruleset gating).
//   Its own computation lives in the raceBuffService suite.
// - Duplicate-name gating is covered by utils.duplicate-name.test.js, the step-8
//   feat cap by utils.feat-cap.test.js, and the step-10 skill cap by
//   utils.skill-cap.test.js — deliberately NOT re-tested here.
//
// User-facing error messages are pinned as literals (never imported or derived), so
// accidental rewording breaks these tests on purpose.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../services/character/raceBuffService.js', () => ({
  computeRaceBuffs: vi.fn(() => ({ abilityScoreIncreases: [] })),
}));

import * as dataLoader from '../services/ui/dataLoader.js';
import * as utils from './utils.js';
import { computeRaceBuffs } from '../services/character/raceBuffService.js';

// Pinned literal fallback (mirrors utils.js DEFAULT_POINT_BUY_COSTS but is written
// out independently so a change to the constant without a rules update breaks tests).
const DEFAULT_POINT_BUY_COSTS = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

// Costs served inside MOCK_VALIDATION_RULES below deliberately DIFFER from the
// defaults (extra 16 tier) so "returns what the rules said" is distinguishable
// from "returned the fallback" — a pass-through that silently never happened.
const POINT_BUY_COSTS_FROM_RULES = { ...DEFAULT_POINT_BUY_COSTS, 16: 11 };

// Only the fields utils.js actually reads from rules-validation.json
// (matches the shape of public/data/2024/rules-validation.json per ruleset).
const MOCK_VALIDATION_RULES = {
  level_range: { min: 1, max: 20 },
  point_buy: {
    min_base_score: 8,
    max_base_score: 15,
    max_total_score: 20,
    costs: POINT_BUY_COSTS_FROM_RULES,
  },
  ability_score_max: { level_20: 24 },
};

// Canonical error messages (pinned literals).
const LEVEL_1_20_ERROR = 'Level must be between 1 and 20';
const NAME_REQUIRED_STEP = 'Character name is required';

const ability = (overrides = {}) => ({
  baseScore: 10,
  featIncrease: 0,
  backgroundIncrease: 0,
  miscIncrease: 0,
  ...overrides,
});

const stepContext = (overrides = {}) => ({
  racesData: [],
  classSubtypes: [],
  ruleset: '5e',
  ...overrides,
});

describe('character-creation/utils', () => {
  beforeEach(() => {
    vi.spyOn(dataLoader, 'loadValidationRules').mockResolvedValue(MOCK_VALIDATION_RULES);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getPointBuyCosts', () => {
    it('resolves the costs carried by the loaded rules for the requested ruleset, falling back to the standard costs when rules are partial', async () => {
      const costs = await utils.getPointBuyCosts('2024');
      expect(dataLoader.loadValidationRules).toHaveBeenCalledWith('2024');
      // Distinct from DEFAULT_POINT_BUY_COSTS (has the extra 16 tier), so this
      // fails if the loader result is ignored in favor of the fallback.
      expect(costs).toEqual(POINT_BUY_COSTS_FROM_RULES);

      for (const rules of [{}, { point_buy: {} }, { point_buy: { costs: null } }]) {
        dataLoader.loadValidationRules.mockResolvedValueOnce(rules);
        await expect(utils.getPointBuyCosts('5e')).resolves.toEqual(DEFAULT_POINT_BUY_COSTS);
      }
    });
  });

  describe('getPointBuyCostsSync', () => {
    it('returns the cached costs for the requested ruleset verbatim, falling back to the standard costs while the cache is unpopulated', () => {
      const cached = { 8: 0, 9: 2, 10: 4 };
      const cachedSpy = vi.spyOn(dataLoader, 'getCachedPointBuyCosts').mockReturnValue(cached);
      expect(utils.getPointBuyCostsSync('2024')).toEqual(cached);
      expect(cachedSpy).toHaveBeenCalledWith('2024');

      cachedSpy.mockReturnValue(null);
      expect(utils.getPointBuyCostsSync('5e')).toEqual(DEFAULT_POINT_BUY_COSTS);
      cachedSpy.mockReturnValue(undefined);
      expect(utils.getPointBuyCostsSync('5e')).toEqual(DEFAULT_POINT_BUY_COSTS);
    });
  });

  describe('validateFinalFormData', () => {
    const COMPLETE_FORM_DATA = {
      name: 'Test Character',
      level: 1,
      alignment: 'Lawful Good',
      race: { name: 'Human' },
      class: { name: 'Wizard' },
      expertSkills: [],
    };

    it('accepts a complete form, and accepts a null/undefined form (nothing to validate yet)', () => {
      expect(utils.validateFinalFormData(COMPLETE_FORM_DATA)).toEqual({});
      expect(utils.validateFinalFormData(null)).toEqual({});
      expect(utils.validateFinalFormData(undefined)).toEqual({});
    });

    it('reports exactly the required name/level/alignment/race/class/expertSkills fields when the form is empty, treating whitespace-only strings as missing', () => {
      // Contract pinned as a literal set: REQUIRED_FIELDS minus the three
      // explicitly-skipped fields. Pinning the full expected set here (rather
      // than re-deriving it) means an empty form flags ONLY these six — which
      // also proves abilities/inventory/skillProficiencies are never required.
      expect(utils.validateFinalFormData({})).toEqual({
        name: 'name is required',
        level: 'level is required',
        alignment: 'alignment is required',
        race: 'race is required',
        class: 'class is required',
        expertSkills: 'expertSkills is required',
      });
      expect(utils.validateFinalFormData({ ...COMPLETE_FORM_DATA, name: '   ' }))
        .toEqual({ name: 'name is required' });
    });
  });

  describe('validateLevel', () => {
    it('accepts levels inside the range (numeric strings from text inputs included) and rejects missing, zero, and out-of-range levels', async () => {
      for (const level of [1, 10, 20, '1', '10', '20']) {
        await expect(utils.validateLevel(level, '5e')).resolves.toEqual({});
      }
      for (const level of [null, undefined, '', NaN, false, 0, -1, 21, '0', '25']) {
        await expect(utils.validateLevel(level, '5e')).resolves.toEqual({ level: LEVEL_1_20_ERROR });
      }
    });

    it('respects a custom min/max from the rules, falling back to 1-20 when level_range is omitted', async () => {
      dataLoader.loadValidationRules.mockResolvedValue({ level_range: { min: 1, max: 10 } });
      await expect(utils.validateLevel(1, '5e')).resolves.toEqual({});
      await expect(utils.validateLevel(10, '5e')).resolves.toEqual({});
      await expect(utils.validateLevel(11, '5e')).resolves.toEqual({ level: 'Level must be between 1 and 10' });
      await expect(utils.validateLevel(0, '5e')).resolves.toEqual({ level: 'Level must be between 1 and 10' });

      dataLoader.loadValidationRules.mockResolvedValue({});
      await expect(utils.validateLevel(20, '5e')).resolves.toEqual({});
      await expect(utils.validateLevel(21, '5e')).resolves.toEqual({ level: LEVEL_1_20_ERROR });
      await expect(utils.validateLevel(0, '5e')).resolves.toEqual({ level: LEVEL_1_20_ERROR });
    });
  });

  describe('validateStep', () => {
    const validBasics = { name: 'Test', level: 1, alignment: 'Good' };

    it('step 1 requires a ruleset selection (hard Next gate, parity with the name gate)', async () => {
      // Missing ruleset blocks regardless of form data (formData.rules defaults
      // to '5e', so the gate MUST read the context ruleset, not the draft).
      await expect(utils.validateStep(1, {})).resolves.toEqual({
        ruleset: 'Select a ruleset to continue',
      });
      await expect(utils.validateStep(1, { rules: '5e' }, stepContext({ ruleset: null })))
        .resolves.toEqual({ ruleset: 'Select a ruleset to continue' });
      for (const ruleset of ['5e', '2024']) {
        await expect(utils.validateStep(1, {}, stepContext({ ruleset }))).resolves.toEqual({});
      }
    });

    it('step 2 accepts valid basics, bubbles up the shared level validator, and flags missing/whitespace name and missing alignment', async () => {
      await expect(utils.validateStep(2, validBasics, stepContext())).resolves.toEqual({});
      for (const level of [0, 21]) {
        await expect(utils.validateStep(2, { ...validBasics, level }, stepContext()))
          .resolves.toEqual({ level: LEVEL_1_20_ERROR });
      }
      await expect(utils.validateStep(2, { level: 1 }, stepContext())).resolves.toEqual({
        name: NAME_REQUIRED_STEP,
        alignment: 'Alignment is required',
      });
      await expect(utils.validateStep(2, { ...validBasics, name: '   ' }, stepContext()))
        .resolves.toEqual({ name: NAME_REQUIRED_STEP });
    });

    // Steps 3/6 and 4/7 share the same require-a-named-entity shape; tabled once.
    const parentNameCases = [
      {
        step: 3, key: 'race', error: 'Race is required', named: { name: 'Elf' },
        context: stepContext({ racesData: [{ name: 'Elf', subraces: [{ name: 'High Elf' }] }] }),
      },
      {
        step: 6, key: 'class', error: 'Class is required', named: { name: 'Fighter' },
        context: stepContext({ classSubtypes: [{ className: 'Fighter', subtypes: [{ name: 'Champion' }] }] }),
      },
    ];

    it('steps 3/6 require only a named race/class — an available subrace/subclass is never demanded at this step', async () => {
      for (const { step, key, error, named, context } of parentNameCases) {
        await expect(utils.validateStep(step, {}, context)).resolves.toEqual({ [key]: error });
        await expect(utils.validateStep(step, { [key]: {} }, context)).resolves.toEqual({ [key]: error });
        await expect(utils.validateStep(step, { [key]: named }, context)).resolves.toEqual({});
        await expect(utils.validateStep(step, { [key]: named })).resolves.toEqual({});
      }
    });

    const childChoiceCases = [
      {
        step: 4, parentKey: 'race', childKey: 'subrace', error: 'Subrace is required',
        parent: { name: 'Elf' }, child: { name: 'High Elf' },
        withChildren: [{ name: 'Elf', subraces: [{ name: 'High Elf' }, { name: 'Wood Elf' }] }],
        ctxKey: 'racesData',
      },
      {
        step: 7, parentKey: 'class', childKey: 'subclass', error: 'Subclass is required',
        parent: { name: 'Fighter' }, child: { name: 'Champion' },
        withChildren: [{ className: 'Fighter', subtypes: [{ name: 'Champion' }, { name: 'Battle Master' }] }],
        ctxKey: 'classSubtypes',
      },
    ];

    it('steps 4/7 require a subrace/subclass only when the selected parent actually offers one', async () => {
      for (const { step, parentKey, childKey, error, parent, child, withChildren, ctxKey } of childChoiceCases) {
        // Required while unselected and the parent data offers children.
        await expect(utils.validateStep(step, { [parentKey]: parent }, stepContext({ [ctxKey]: withChildren })))
          .resolves.toEqual({ [childKey]: error });
        // Skipped once selected, when the parent offers none / is absent, or is unknown —
        // and never false-positives with empty parent data.
        const skipForms = [
          { [parentKey]: { ...parent, [childKey]: child } }, // selected
          { [parentKey]: {} },                               // parent offers none / absent
          { [parentKey]: { name: 'Gnome' } },                // unknown parent
        ];
        for (const context of [stepContext({ [ctxKey]: withChildren }), stepContext({ [ctxKey]: [] })]) {
          for (const form of skipForms) {
            await expect(utils.validateStep(step, form, context)).resolves.toEqual({});
          }
        }
      }
    });

    // B1 — 2024 Tiefling Fiendish-Legacy ability choice: "choose the ability
    // when you select the legacy." Data-driven gate via the handler's shared
    // predicate (the race row's fiendish_legacy trait) — the SAME predicate
    // WizardStepSubrace gates its radio group on (one source, no drift).
    const TIEFLING_ROW_2024 = {
      name: 'Tiefling',
      subraces: [{ name: 'Abyssal' }, { name: 'Chthonic' }, { name: 'Infernal' }],
      traits: [{ name: 'Fiendish Legacy', automation: { type: 'fiendish_legacy', options: [] } }],
    };
    const ABILITY_CHOICE_ERROR = 'Choose a spellcasting ability for your Fiendish Legacy spells (Intelligence, Wisdom, or Charisma)';

    it('step 4 requires the Fiendish-Legacy ability once the legacy is chosen — and never for a non-legacy race face', async () => {
      const context = stepContext({ racesData: [TIEFLING_ROW_2024] });
      const legacyChosen = { race: { name: 'Tiefling', subrace: { name: 'Infernal' } } };

      // Legacy chosen, ability missing → blocked.
      await expect(utils.validateStep(4, legacyChosen, context))
        .resolves.toEqual({ fiendishLegacyAbility: ABILITY_CHOICE_ERROR });
      // Ability chosen → clean.
      await expect(utils.validateStep(4, { ...legacyChosen, fiendishLegacyAbility: 'Charisma' }, context))
        .resolves.toEqual({});
      // Legacy not chosen yet → the subrace gate owns the error (the ability is not demanded).
      await expect(utils.validateStep(4, { race: { name: 'Tiefling', subrace: { name: '' } } }, context))
        .resolves.toEqual({ subrace: 'Subrace is required' });
      // Non-legacy race with a subrace → no ability gate (the 2024 Elf row carries no fiendish_legacy trait).
      const elfContext = stepContext({ racesData: [{ name: 'Elf', subraces: [{ name: 'Drow' }], traits: [] }] });
      await expect(utils.validateStep(4, { race: { name: 'Elf', subrace: { name: 'Drow' } } }, elfContext))
        .resolves.toEqual({});
      // The GATE reads the trait face, never the race NAME: a Tiefling-named row
      // whose traits carry no fiendish_legacy automation (the 5e row shape) never gates.
      const tieflingNoLegacyContext = stepContext({
        racesData: [{ name: 'Tiefling', subraces: [{ name: 'Infernal' }], traits: [{ name: 'Infernal Legacy', automation: null }] }],
      });
      await expect(utils.validateStep(4, { race: { name: 'Tiefling', subrace: { name: 'Infernal' } } }, tieflingNoLegacyContext))
        .resolves.toEqual({});
    });

    it('step 5 requires a background only for the 2024 ruleset', async () => {
      await expect(utils.validateStep(5, validBasics, stepContext({ ruleset: '2024' })))
        .resolves.toEqual({ background: 'Background is required' });
      await expect(utils.validateStep(5, validBasics, stepContext({ ruleset: '5e' }))).resolves.toEqual({});
      await expect(utils.validateStep(5, { ...validBasics, background: 'Soldier' }, stepContext({ ruleset: '2024' })))
        .resolves.toEqual({});
    });

    it('step 9 (FT-001) delegates to validateAbilityTotals under an index-keyed error', async () => {
      // The routing pin: step 9 must reach the ability validator (exercised
      // directly below) with the formData level/rules — a clean ability at
      // index 0 and an over-cap one at index 1 (Wisdom 18 + 2 feat +
      // 1 background = 21, cap 20 below level 20).
      const abilities = [
        ability({ name: 'Strength', baseScore: 12 }),
        ability({ name: 'Wisdom', baseScore: 18, featIncrease: 2, backgroundIncrease: 1 }),
      ];
      await expect(utils.validateStep(9, { level: 8, rules: '2024', abilities }, stepContext({ ruleset: '2024' })))
        .resolves.toEqual({ ability_1_totalScore: 'Wisdom total 21 exceeds the maximum of 20' });
    });

    it('accepts step numbers with no validator (nothing to validate)', async () => {
      // Only steps 1-10 have validators. Step 8/10 gate via the cap services
      // and are covered in utils.feat-cap.test.js / utils.skill-cap.test.js —
      // they must NOT appear here, or this file would execute the real,
      // unmocked featValidation/skillValidation services.
      for (const step of [undefined, 0, 11, 99]) {
        await expect(utils.validateStep(step, {}, stepContext())).resolves.toEqual({});
      }
    });
  });

  describe('validateAbilityTotals', () => {
    const wisdom18 = ability({ name: 'Wisdom', baseScore: 18 });
    const wisdom21 = { ...wisdom18, featIncrease: 2, backgroundIncrease: 1 }; // 18 + 2 + 1 = 21

    it('accepts an empty abilities list or a missing form', async () => {
      await expect(utils.validateAbilityTotals({ abilities: [] })).resolves.toEqual({});
      await expect(utils.validateAbilityTotals({})).resolves.toEqual({});
      await expect(utils.validateAbilityTotals(null)).resolves.toEqual({});
    });

    it('flags each over-cap ability under its own index-keyed error', async () => {
      const abilities = [
        wisdom21,                                                             // 21 → flagged
        ability({ name: 'Strength', baseScore: 12 }),                         // 12 → clean
        ability({ name: 'Dexterity', baseScore: 20, featIncrease: 2 }),       // 22 → flagged
      ];
      await expect(utils.validateAbilityTotals({ level: 8, rules: '2024', abilities }))
        .resolves.toEqual({
          ability_0_totalScore: 'Wisdom total 21 exceeds the maximum of 20',
          ability_2_totalScore: 'Dexterity total 22 exceeds the maximum of 20',
        });
    });

    it('applies the level-20 cap of 24', async () => {
      await expect(utils.validateAbilityTotals({ level: 20, rules: '2024', abilities: [wisdom21] }))
        .resolves.toEqual({});
      await expect(utils.validateAbilityTotals({
        level: 20,
        rules: '2024',
        abilities: [{ ...wisdom21, featIncrease: 6 }], // 18 + 6 + 1 = 25 > 24
      })).resolves.toEqual({ ability_0_totalScore: 'Wisdom total 25 exceeds the maximum of 24' });
    });

    it('honors a 2024 Epic Boon cap only while it is selected (string or object entry)', async () => {
      // Shape matches public/data/2024/feats.json (ability_score_increase.max_value).
      const boon = { name: 'Boon Of Fortitude', ability_score_increase: { max_value: 30 } };
      const formData = { level: 20, rules: '2024', abilities: [{ ...wisdom21, featIncrease: 11 }], feats: ['Boon Of Fortitude'] }; // 18 + 11 + 1 = 30 = cap
      await expect(utils.validateAbilityTotals(formData, { allFeats: [boon] })).resolves.toEqual({});
      await expect(utils.validateAbilityTotals({ ...formData, feats: [{ name: 'Boon Of Fortitude' }] }, { allFeats: [boon] }))
        .resolves.toEqual({});
      await expect(utils.validateAbilityTotals({ ...formData, feats: [] }, { allFeats: [boon] }))
        .resolves.toEqual({ ability_0_totalScore: 'Wisdom total 30 exceeds the maximum of 24' });
    });

    it('honors a 5e cap raise (maximum of 30) declared in the feat description', async () => {
      const feat = { name: 'Improvement', description: 'Increase your Wisdom score by 2, to a maximum of 30.' };
      const formData = { level: 8, rules: '5e', abilities: [wisdom21], feats: ['Improvement'] }; // 21 > 20 without the feat
      await expect(utils.validateAbilityTotals(formData, { allFeats: [feat] })).resolves.toEqual({});
      await expect(utils.validateAbilityTotals({ ...formData, feats: [] }, { allFeats: [feat] }))
        .resolves.toEqual({ ability_0_totalScore: 'Wisdom total 21 exceeds the maximum of 20' });
    });

    it('keeps the cap-raise channel ruleset-specific: 5e ignores the 2024 max_value field', async () => {
      const boon = { name: 'Boon Of Fortitude', ability_score_increase: { max_value: 30 }, description: 'You are hard to kill.' };
      const formData = { level: 8, rules: '5e', abilities: [wisdom21], feats: ['Boon Of Fortitude'] };
      await expect(utils.validateAbilityTotals(formData, { allFeats: [boon] }))
        .resolves.toEqual({ ability_0_totalScore: 'Wisdom total 21 exceeds the maximum of 20' });
    });
  });

  describe('validateAbilityTotals with racial bonuses (computeRaceBuffs seam)', () => {
    beforeEach(() => {
      computeRaceBuffs.mockReset().mockReturnValue({ abilityScoreIncreases: [] });
    });

    const dwarf = { name: 'Hill Dwarf' };
    const wisdom18 = ability({ name: 'Wisdom', baseScore: 18 });
    const formData = { level: 4, rules: '5e', race: dwarf, abilities: [wisdom18] };

    it('folds 5e racial bonuses into the gated total (at-cap accepted, over-cap flagged)', async () => {
      computeRaceBuffs.mockReturnValue({ abilityScoreIncreases: [{ name: 'Wisdom', amount: 2 }] });
      await expect(utils.validateAbilityTotals(formData, { racesData: [dwarf], ruleset: '5e' })).resolves.toEqual({}); // 18 + 2 = 20 = cap

      computeRaceBuffs.mockReturnValue({ abilityScoreIncreases: [{ name: 'Wisdom', amount: 3 }] });
      await expect(utils.validateAbilityTotals(formData, { racesData: [dwarf], ruleset: '5e' }))
        .resolves.toEqual({ ability_0_totalScore: 'Wisdom total 21 exceeds the maximum of 20' }); // 18 + 3 = 21 > 20
    });

    it('folds a subrace draft through ONE merged race+subrace call (never a second subrace-only pass)', async () => {
      const elf = { name: 'Elf', subrace: { name: 'High Elf' } };
      const elfRow = { name: 'Elf', subraces: [{ name: 'High Elf' }] };
      // The single merged call returns race+subrace ALREADY combined
      // (raceBuffService's merge contract sums shared abilities); utils must
      // add it exactly once. A second subrace-only pass would re-add the same
      // return and flag "total 24" instead — the old doubled-ASI face.
      computeRaceBuffs.mockReturnValue({ abilityScoreIncreases: [{ name: 'Wisdom', amount: 3 }] });
      await expect(utils.validateAbilityTotals({ level: 4, rules: '5e', race: elf, abilities: [wisdom18] }, {
        racesData: [elfRow],
        ruleset: '5e',
      })).resolves.toEqual({ ability_0_totalScore: 'Wisdom total 21 exceeds the maximum of 20' }); // 18 + 3 = 21
      expect(computeRaceBuffs).toHaveBeenCalledTimes(1);
      expect(computeRaceBuffs).toHaveBeenCalledWith(
        elfRow,
        { race: { name: 'Elf', subrace: { name: 'High Elf' } }, rules: '5e' },
        '5e'
      );
    });

    it('ignores racial bonuses for 2024, unknown races, and no race selected — never consulting the races service', async () => {
      computeRaceBuffs.mockReturnValue({ abilityScoreIncreases: [{ name: 'Wisdom', amount: 5 }] });
      await expect(utils.validateAbilityTotals({ ...formData, rules: '2024' },
        { racesData: [dwarf], ruleset: '2024' })).resolves.toEqual({});
      await expect(utils.validateAbilityTotals({ ...formData, race: { name: 'Gnome' } },
        { racesData: [dwarf], ruleset: '5e' })).resolves.toEqual({});
      await expect(utils.validateAbilityTotals({ level: 4, rules: '5e', abilities: [wisdom18] },
        { racesData: [dwarf], ruleset: '5e' })).resolves.toEqual({});
      expect(computeRaceBuffs).not.toHaveBeenCalled();
    });
  });
});
