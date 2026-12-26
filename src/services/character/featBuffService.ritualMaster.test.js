// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// featBuffService.ritualMaster.test.js — ritual_spells automation threading for the
// disk Ritual Master feat (2024 ruleset): computeFeatBuffs passthrough →
// computeAllFeatBuffs spellCastingAbility resolver branch (featBuffService.js
// L620-626, spread-replacement, non-mutating) → the REAL collector
// (collectAutomationFromFeatures) → the exact ritualSpells bucket row consumed by
// spellCalc2024 / spellPreparationService / restRules-longRest.
//
// Fixtures anchor verbatim to public/data/2024/feats.json (pickFeat/diskBenefit
// throw loudly on drift; expected shapes reference the disk row's own fields).
//
// NOT re-pinned here (covered by siblings — do not duplicate):
//   • resolveFeatChosenAbility ladder ({assignment} object / plain-string /
//     wrong-key / non-mutation) → featBuffService.computeAllFeatBuffs.resilient.test.js
//     (saveType branch) + telekineticShoveHandler.test.js. This file tests the
//     ritual branch itself, not the shared ladder.
//   • collector normalization defaults (chosenSpells/quickRitual !! + ''-fallback)
//     and the quickRitual:true variant → automationInfoBuilder/passive.test.js.
//
// The chosenSpells-guard-FALSE side of the resolver branch is disk-unreachable
// (2024/feats.json has exactly ONE ritual_spells row, chosenSpells:true; the 5e
// file has none) — pinned by one labeled SYNTHETIC probe below.
//
// findFeat is mocked (the computeAllFeatBuffs input seam only); everything else
// is real. No timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';

import feats2024 from '../../../public/data/2024/feats.json' with { type: 'json' };

import { findFeat } from '../shared/featFinder.js';
import { computeFeatBuffs, computeAllFeatBuffs } from './featBuffService.js';
import { collectAutomationFromFeatures } from '../combat/automation/automationCollector.js';

vi.mock('../shared/featFinder.js', () => ({
  findFeat: vi.fn(),
}));

const EMPTY = {
  abilityScoreIncreases: [],
  proficiencies: [],
  resistances: [],
  features: [],
};

const pickFeat = name => {
  const row = feats2024.find(f => f.name === name);
  if (!row) throw new Error(`public/data/2024/feats.json no longer contains '${name}' — re-anchor this lane`);
  return cloneDeep(row);
};

const diskBenefit = (feat, benefitName) => {
  const b = feat.benefits.find(x => typeof x === 'object' && x?.name === benefitName);
  if (!b) throw new Error(`disk row '${feat.name}' no longer has benefit '${benefitName}' — re-anchor this lane`);
  return b;
};

// Disk automation block, referenced (not retyped) so pins track the real row.
const RITUAL_AUTO = diskBenefit(pickFeat('Ritual Master'), 'Ritual Spells').automation;

describe('FT-068 Ritual Master — ritual_spells automation threading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('computeFeatBuffs — disk row, 2024 passthrough', () => {
    it('emits exactly the two ritual feature rows with the disk automation passed through BY REFERENCE', () => {
      const feat = pickFeat('Ritual Master');

      const buffs = computeFeatBuffs(feat, '2024');

      // The ASI benefit lands in abilityScoreIncreases, so the features category is
      // JUST the ritual pair — Quick Ritual stays a separate utility row (its
      // consumers read the quickRitual marker, not this row).
      expect(buffs.features).toEqual([
        {
          name: 'Ritual Spells',
          description: diskBenefit(feat, 'Ritual Spells').description,
          type: 'spell',
          automation: RITUAL_AUTO,
        },
        {
          name: 'Quick Ritual',
          description: diskBenefit(feat, 'Quick Ritual').description,
          type: 'utility',
          automation: undefined,
        },
      ]);

      // By-reference passthrough: the SAME object, no copy, no spellCastingAbility
      // yet — that is attached downstream by the aggregate resolver branch.
      expect(buffs.features[0].automation).toBe(diskBenefit(feat, 'Ritual Spells').automation);
      expect(buffs.features[0].automation).not.toHaveProperty('spellCastingAbility');
    });

    it('attaches NOTHING under ruleset 5e — object benefits skip the string loop and the disk row has no feat-level automation', () => {
      const feat = pickFeat('Ritual Master');
      expect(feat.automation).toBeUndefined(); // disk guard for this pin

      expect(computeFeatBuffs(feat, '5e')).toEqual(EMPTY);
    });
  });

  describe.each([
    ['{ assignment } object form', { assignment: 'Charisma' }, 'Charisma'],
    ['plain-string form', 'Wisdom', 'Wisdom'],
  ])('computeAllFeatBuffs resolver branch — %s', (_label, choice, ability) => {
    it('threads the chosen ability into the automation and the real collector emits the exact ritualSpells bucket row, never duplicated', () => {
      const feat = pickFeat('Ritual Master');
      const diskAuto = diskBenefit(feat, 'Ritual Spells').automation;
      const snapshot = cloneDeep(feat);
      findFeat.mockImplementation(name => (name === feat.name ? feat : null));

      const buffs = computeAllFeatBuffs(
        { rules: '2024', feats: ['Ritual Master'], featAbilityChoices: { 'Ritual Master-2': choice } },
        [feat]
      );

      // Resolver branch: automation REPLACED via spread (non-mutating) with the
      // resolved spellCastingAbility; featName stamped for downstream consumers.
      expect(buffs.features).toHaveLength(2);
      const spellFeature = buffs.features.find(f => f.automation?.effect === 'ritual_spells');
      expect(spellFeature.featName).toBe('Ritual Master');
      expect(spellFeature.automation).toEqual({ ...RITUAL_AUTO, spellCastingAbility: ability });

      // The SPA-cached disk row stays pristine (an in-place write would poison
      // every later consumer of the cached feats.json module).
      expect(cloneDeep(feat)).toEqual(snapshot);
      expect(spellFeature.automation).not.toBe(diskAuto);

      // Collector side (same call as rules.js addFeatFeatures): the exact row
      // shape every downstream consumer reads — never double-listed elsewhere.
      const collected = collectAutomationFromFeatures(
        [{ name: spellFeature.name, type: spellFeature.type, automation: spellFeature.automation, featName: spellFeature.featName }],
        {}
      );
      expect(collected.ritualSpells).toEqual([
        {
          type: 'passive_rule',
          name: 'Ritual Spells',
          effect: 'ritual_spells',
          casting_time: 'passive',
          chosenSpells: true,
          quickRitual: true,
          spellCastingAbility: ability,
          hasAutomation: true,
        },
      ]);
      for (const bucket of ['passives', 'specialActions', 'actions', 'bonusActions', 'reactions']) {
        expect(collected[bucket]).toEqual([]);
      }
    });
  });

  it('leaves automation disk-verbatim when no featAbilityChoices resolve', () => {
    const feat = pickFeat('Ritual Master');
    findFeat.mockImplementation(name => (name === feat.name ? feat : null));

    const buffs = computeAllFeatBuffs({ rules: '2024', feats: ['Ritual Master'] }, [feat]);

    expect(buffs.features.find(f => f.automation?.effect === 'ritual_spells').automation)
      .toEqual(RITUAL_AUTO);
  });

  it('SYNTHETIC probe (disk-unreachable): a ritual_spells feature WITHOUT chosenSpells never receives a threaded spellCastingAbility', () => {
    // 2024/feats.json has exactly ONE ritual_spells row (chosenSpells:true), so
    // the chosenSpells-guard-false side of the resolver branch is unreachable
    // with disk data. A ritual_spells feature without the marker must keep its
    // automation untouched even when a choice row exists.
    const syntheticFeat = {
      name: 'Ritual Master',
      benefits: [{
        name: 'Ritual Spells',
        type: 'spell',
        description: 'SYNTHETIC ritual_spells benefit without chosenSpells',
        automation: { type: 'ritual_spells', effect: 'ritual_spells', casting_time: 'passive' },
      }],
    };
    findFeat.mockReturnValue(syntheticFeat);

    const buffs = computeAllFeatBuffs(
      { rules: '2024', feats: ['Ritual Master'], featAbilityChoices: { 'Ritual Master-0': { assignment: 'Charisma' } } },
      []
    );

    expect(buffs.features).toHaveLength(1);
    expect(buffs.features[0].automation).toEqual(syntheticFeat.benefits[0].automation);
    expect(buffs.features[0].automation).not.toHaveProperty('spellCastingAbility');
  });
});