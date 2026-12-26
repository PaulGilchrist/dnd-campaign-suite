// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression tests for the character-creation wizard duplicate-name gate:
// hasDuplicateCharacterName's normalization/tolerance contract plus the two
// validation lanes that must reject case- and whitespace-insensitive
// collisions with existing campaign characters ("A character with that name
// already exists") instead of letting the wizard POST an overwrite — step 2
// (the Next gate, both rulesets) and final-submit validation. Error texts
// are pinned as literals (never imported) so accidentally changing the
// message breaks these tests. The hook wiring (useWizardNameGuard), the
// end-to-end wizard render, required-name coverage, and the no-collision
// basics lane live in sibling suites — not re-tested here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as dataLoader from '../services/ui/dataLoader.js';
import * as utils from './utils.js';

const DUPLICATE_ERROR = 'A character with that name already exists';

describe('character-creation duplicate-name guard', () => {
  describe('hasDuplicateCharacterName', () => {
    it('normalizes case and whitespace, and never flags a collision without a real one', () => {
      // Collides case- and whitespace-insensitively on both sides.
      for (const name of ['AasimarTest', 'aasimartest', '  AASIMARTEST  ']) {
        expect(utils.hasDuplicateCharacterName(name, ['  AasimarTest '])).toBe(true);
      }
      expect(utils.hasDuplicateCharacterName('FreshName', ['AasimarTest'])).toBe(false);

      // Blank proposals, blank/junk list entries, a blank-vs-blank pair, and
      // a missing list never flag.
      for (const name of ['', '   ', undefined, null, 0]) {
        expect(utils.hasDuplicateCharacterName(name, ['AasimarTest'])).toBe(false);
      }
      expect(utils.hasDuplicateCharacterName('   ', ['   '])).toBe(false);
      expect(utils.hasDuplicateCharacterName('AasimarTest')).toBe(false);
      expect(utils.hasDuplicateCharacterName('FreshName', [null, undefined, '', '   '])).toBe(false);

      // Junk entries never mask a real collision elsewhere in the same list.
      expect(utils.hasDuplicateCharacterName('AasimarTest', [null, undefined, '', 'AasimarTest'])).toBe(true);
    });
  });

  describe('validateStep 2 (Basic Information)', () => {
    // Step 2 only reads level_range (via validateLevel); mocking exactly
    // that (matching rules-validation.json) keeps the duplicate guard
    // hermetic and shows it is rules-independent.
    beforeEach(() => {
      vi.spyOn(dataLoader, 'loadValidationRules').mockResolvedValue({
        level_range: { min: 1, max: 20 },
      });
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const validFormData = { name: 'AasimarTest', level: 1, alignment: 'Good' };
    const stepContext = (overrides = {}) => ({ ruleset: '5e', ...overrides });

    it('gates step 2 on the name: a unique name passes, a case/whitespace collision is rejected with the canonical error and nothing else, for both rulesets', async () => {
      const unique = { ...validFormData, name: 'BrandNewHero' };
      // No existing characters at all, and a non-colliding list.
      await expect(utils.validateStep(2, unique)).resolves.toEqual({});
      await expect(utils.validateStep(2, unique, stepContext({ existingNames: ['AasimarTest'] })))
        .resolves.toEqual({});

      // Exact equality proves the duplicate error is the ONLY error and is
      // identical across rulesets (the guard is rules-independent).
      const collisionContexts = [
        stepContext({ existingNames: ['ElderPaladin', '  aasimarTEST  ']}),
        stepContext({ ruleset: '2024', existingNames: ['AasimarTest'] }),
      ];
      for (const context of collisionContexts) {
        await expect(utils.validateStep(2, validFormData, context)).resolves.toEqual({ name: DUPLICATE_ERROR });
      }
    });
  });

  describe('validateFinalFormData', () => {
    const COMPLETE_FORM_DATA = {
      name: 'AasimarTest',
      level: 1,
      alignment: 'Lawful Good',
      race: { name: 'Human' },
      class: { name: 'Wizard' },
      expertSkills: [],
    };

    it('gates final submit on the name: case/whitespace collisions are rejected with the canonical error, a unique name passes', () => {
      expect(utils.validateFinalFormData(COMPLETE_FORM_DATA, ['aasimartest'])).toEqual({ name: DUPLICATE_ERROR });
      expect(utils.validateFinalFormData({ ...COMPLETE_FORM_DATA, name: '  AASIMARTEST ' }, ['AasimarTest']))
        .toEqual({ name: DUPLICATE_ERROR });
      expect(utils.validateFinalFormData(COMPLETE_FORM_DATA, ['ElderPaladin'])).toEqual({});
    });

    it('surfaces the duplicate error alongside other missing required fields without shadowing them', () => {
      const formWithoutAlignment = { ...COMPLETE_FORM_DATA };
      delete formWithoutAlignment.alignment;
      const errors = utils.validateFinalFormData(formWithoutAlignment, ['AasimarTest']);
      expect(errors).toHaveProperty('name', DUPLICATE_ERROR);
      expect(errors).toHaveProperty('alignment');
    });
  });
});
