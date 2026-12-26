// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// featBuffService.computeAllFeatBuffs.resilient.test.js — LANE #2021/9 of the featBuffService
// nine-lane cluster (canonical map in featBuffService.applyFeatBuffsToFormData.test.js, #2016).
// Subject seam: computeAllFeatBuffs (featBuffService.js:583-642) saveType resolution for the
// Resilient feat via resolveSaveTypeFromChoices → shared/abilityLookup.resolveFeatChosenAbility
// (canonical FT-094 contract: featAbilityChoices keys are "<Feat>-<featListIndex>", value is
// { assignment: '<Ability>' } or a plain string — returned RAW, no ability-name normalization).
//
// FIXTURES: verbatim disk rows from public/data/feats.json (5e) and public/data/2024/feats.json
// (2024), deep-cloned fresh per test (imported module objects are shared by vitest's module
// registry). findFeat is intentionally NOT mocked — the pure exact-name lookup (featFinder.js)
// runs for real against the disk rows. Real flow: rules.js:253 applyFeatBuffs loads via
// dataLoader.loadFeatData(is2024 ? '2024' : '5e').
//
// FIXED DEFECT (2026-11-29, SPA-cache-mutation class): the resolver used to write THROUGH the
// row reference (saveType = resolved; delete fallbackTypes). On the parse-passthrough lanes
// (5e top-level feat.automation L563-573, 2024 parse2024SavingThrow benefit.automation L334)
// feature.automation IS the dataLoader-cached feats.json row's own automation (dataCache lives
// for the whole SPA session), so the delete landed on the shared cached row and permanently
// disarmed the resolver guard (L620-623 requires non-empty fallbackTypes): later choice changes
// silently stopped applying, cleared choices persisted as phantom grants, and raw junk bled
// cross-character until reload. THE FIX (L635-636): rebuild a FRESH automation copy (spread
// idiom, mirroring the ritual branch L617) — the cached row stays pristine + re-resolvable on
// every compute. Legs below pin the FIXED contract at strongest form: resolved output features
// are fresh copies (`not.toBe` pins the old write-through path is gone), cached rows keep
// Strength + the intact fallback ladder, and repeated computes over the SAME row re-resolve
// (changed choice applies; cleared choice reverts to the disk default). The parse seam itself
// still passes automation BY REFERENCE — pinned in computeFeatBuffs.2024.test.js; ownership
// transfers at the resolver.
//
// 2026-12-13 IMPROVE-AND-TRIM (9→6 tests):
//   - non-matching-key leg MERGED into the resolveFeatChosenAbility-quirks leg → one
//     "key matching" test sharing ONE row clone: leg A proves 'OtherFeat-*' leaves the disk
//     default, leg B proves any prefix-matching key resolves first-entry-in-insertion-order
//     (NOT lowest index) with the value RAW — and leg B's success also proves leg A's
//     non-matching compute left the guard armed.
//   - 2024 resolution leg MERGED into the 2024 cleared-choice-revert leg → one fix-pin test
//     (resolve onto a fresh copy → row pristine → cleared choice reverts to the disk default).
//   - 5e SPA-cache re-resolvability leg folded into the 5e block (reuses the beforeEach row
//     clone as the cached row).
//   - fixture-isolation leg REMOVED: it pinned test hygiene (per-test clones), not product
//     behavior — the per-leg `row toEqual diskRow` pins already catch any write-through.
//
// SHED (other lanes): envelope aggregation mechanics → #2018 (2024) / #2019 (5e); null/
// undefined tolerance → #2020; benefit-text parser internals → #2022/#2023; ritual_spells
// spellCastingAbility branch (L614-618) → #2024 (ritualMaster pins that branch 4 ways,
// including the L617 spread non-mutation — this lane adds NO ritual legs). No console spies
// (no #2020 restore-leak), no timers, exact envelopes only (no bare toBeDefined).

import { describe, it, expect, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';

import featsDisk5e from '../../../public/data/feats.json';
import featsDisk2024 from '../../../public/data/2024/feats.json';
import { computeAllFeatBuffs } from './featBuffService.js';
// findFeat intentionally NOT mocked: exact-name lookup on the allFeats array is exercised
// for real against verbatim disk rows (it console.errors only on genuine miss — never here).

const diskRow5e = featsDisk5e.find(f => f.name === 'Resilient');
const diskRow2024 = featsDisk2024.find(f => f.name === 'Resilient');

// The disk fallback ladder is Strength-default + the five remaining abilities in canonical
// order. Exact-order pin (this lane's law): the ladder is ['Dexterity','Constitution',
// 'Intelligence','Wisdom','Charisma'] on BOTH rulesets' disk rows.
const FALLBACK_LADDER = ['Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

const saveProfs = result => result.features.filter(f => f.automation?.type === 'save_proficiency');

describe('computeAllFeatBuffs — 5e Resilient (verbatim public/data/feats.json row)', () => {
  // Fresh clone per test: fresh-copy fixtures keep non-mutation legs order-independent, and
  // mutation legs mutate ONLY their own row copy, never the imported disk module object.
  let row;
  let formData;

  beforeEach(() => {
    row = cloneDeep(diskRow5e);
    formData = { rules: '5e', feats: ['Resilient'] };
  });

  it('emits TWO save_proficiency features (text-derived + row-reference top-level automation), unresolvable choices leave both at the Strength default with the exact fallback ladder and never touch the row', () => {
    const result = computeAllFeatBuffs(formData, [row]);

    // Full exact envelope — the real disk row produces exactly two save_proficiency features:
    // the text-parsed one carries type 'saving_throw' with a FRESH automation object; the
    // top-level-automation passthrough carries type 'save_proficiency' and the ROW reference.
    expect(result.features).toEqual([
      {
        name: 'Resilient',
        description: 'You gain proficiency in saving throws using the chosen ability.',
        type: 'saving_throw',
        automation: {
          type: 'save_proficiency',
          saveType: 'Strength',
          fallbackTypes: FALLBACK_LADDER,
        },
        featName: 'Resilient',
      },
      {
        name: 'Resilient',
        description: ['Choose one ability score. You gain the following benefits:'],
        type: 'save_proficiency',
        automation: {
          type: 'save_proficiency',
          saveType: 'Strength',
          fallbackTypes: FALLBACK_LADDER,
        },
        featName: 'Resilient',
      },
    ]);
    expect(result.features[1].automation).toBe(row.automation); // parse passthrough still by reference — read-only since the 2026-11-29 resolver fix

    // resolveFeatChosenAbility: no choices object → null → guard passes but nothing resolves.
    expect(row).toEqual(diskRow5e); // row untouched when unresolvable
    expect(result.abilityScoreIncreases).toEqual([
      {
        name: 'any',
        amount: 1,
        isChoice: true,
        description: 'Increase the chosen ability score by 1, to a maximum of 20.',
        max_value: 20,
        featName: 'Resilient',
        featDescription: ['Choose one ability score. You gain the following benefits:'],
      },
    ]);
    expect(result.proficiencies).toEqual([]);
    expect(result.resistances).toEqual([]);
    // formData itself is NEVER written — read-only input witness.
    expect(formData).toEqual({ rules: '5e', feats: ['Resilient'] });
  });

  it('resolves saveType from BOTH featAbilityChoices value shapes — { assignment } object and plain string — onto FRESH automation copies, leaving the passed row pristine (cache-ownership fix pin)', () => {
    // Two independent fresh clones keep the legs order-independent (clone hygiene). The
    // legs differ only in the resolveFeatChosenAbility value-shape branch; post-fix the
    // write face is a fresh spread copy for BOTH the text-derived and row-derived feature.
    const objectRow = cloneDeep(diskRow5e);
    const stringRow = cloneDeep(diskRow5e);

    const objectForm = {
      rules: '5e',
      feats: ['Resilient'],
      featAbilityChoices: { 'Resilient-0': { assignment: 'Dexterity' } },
    };
    const feats = saveProfs(computeAllFeatBuffs(objectForm, [objectRow]));

    expect(feats).toHaveLength(2);
    // Text-derived feature (already a FRESH automation object) resolves to the choice...
    expect(feats[0].automation).toEqual({ type: 'save_proficiency', saveType: 'Dexterity' });
    // ...and the row-derived feature resolves onto a FRESH COPY: the resolver rebuilt
    // feature.automation instead of writing saveType/deleting fallbackTypes through the
    // row reference (the old SPA-cache disarm path).
    expect(feats[1].automation).not.toBe(objectRow.automation);
    expect(feats[1].automation).toEqual({ type: 'save_proficiency', saveType: 'Dexterity' });
    // THE CACHE PIN: the passed row keeps its disk default + intact fallback ladder.
    expect(objectRow.automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
    // formData itself is NEVER written — the caller's input is read-only.
    expect(objectForm).toEqual({
      rules: '5e',
      feats: ['Resilient'],
      featAbilityChoices: { 'Resilient-0': { assignment: 'Dexterity' } },
    });

    // String branch: same non-mutating write face.
    const stringFeats = saveProfs(
      computeAllFeatBuffs(
        { rules: '5e', feats: ['Resilient'], featAbilityChoices: { 'Resilient-0': 'Constitution' } },
        [stringRow]
      )
    );
    expect(stringFeats[0].automation).toEqual({ type: 'save_proficiency', saveType: 'Constitution' });
    expect(stringFeats[1].automation).not.toBe(stringRow.automation);
    expect(stringFeats[1].automation).toEqual({ type: 'save_proficiency', saveType: 'Constitution' });
    expect(stringRow.automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
  });

  it('matches choice keys by prefix, first-entry-in-insertion-order wins (NOT lowest index), value lands RAW: a non-matching key leaves the disk default untouched, any "Resilient*" key resolves — junk reaches the fresh output copies only, never the cached row', () => {
    // FT-094 canonical keys are "<Feat>-<featListIndex>", but the implementation is
    // startsWith + first-entry + raw value (abilityLookup has no own unit canon — pinned
    // through this seam). Both legs share ONE row clone: leg B's successful resolution also
    // proves leg A's non-matching compute left the guard armed.
    //
    // Leg A — a key for a DIFFERENT feat must not leak into Resilient.
    const resultA = computeAllFeatBuffs(
      { rules: '5e', feats: ['Resilient'], featAbilityChoices: { 'OtherFeat-0': { assignment: 'Wisdom' } } },
      [row]
    );
    expect(saveProfs(resultA).map(f => f.automation)).toEqual([
      { type: 'save_proficiency', saveType: 'Strength', fallbackTypes: FALLBACK_LADDER },
      { type: 'save_proficiency', saveType: 'Strength', fallbackTypes: FALLBACK_LADDER },
    ]);
    expect(row).toEqual(diskRow5e); // unresolvable → zero cache pollution

    // Leg B — with ONE selected feat the only canonical key is 'Resilient-0', yet
    // 'Resilient-2' still matches (loose startsWith) and, being inserted first, its
    // lowercase junk wins over the lower-index key: saveType gets 'dex' verbatim
    // (normalizeAbilityName would have said 'Dexterity'). Post-fix the junk propagates
    // ONLY onto the resolver's fresh output copies; the cached row never absorbs it.
    const resultB = computeAllFeatBuffs(
      {
        rules: '5e',
        feats: ['Resilient'],
        featAbilityChoices: {
          'Resilient-2': { assignment: 'dex' },
          'Resilient-1': { assignment: 'Constitution' },
        },
      },
      [row]
    );
    expect(saveProfs(resultB).map(f => f.automation)).toEqual([
      { type: 'save_proficiency', saveType: 'dex' },
      { type: 'save_proficiency', saveType: 'dex' },
    ]);
    expect(row).toEqual(diskRow5e); // junk reached OUTPUT only — the cached row never absorbed it
  });

  it('SPA-cache re-resolvability (5e): a SECOND compute over the SAME cached row with a CHANGED choice re-resolves BOTH features to the fresh choice — cached row pristine, guard still armed, no split-brain', () => {
    // Models production faithfully: dataLoader.loadData caches the parsed feats.json per
    // version for the whole SPA session, so the same row object flows through EVERY
    // computeAllFeatBuffs call until reload. Pre-fix, call 1's write-through deleted
    // fallbackTypes from the cache and disarmed the guard; the split-brain result was a
    // frozen ['Wisdom', 'Dexterity'] until reload.
    const result1 = computeAllFeatBuffs(
      { rules: '5e', feats: ['Resilient'], featAbilityChoices: { 'Resilient-0': { assignment: 'Dexterity' } } },
      [row]
    );
    expect(result1.features.map(f => f.automation.saveType)).toEqual(['Dexterity', 'Dexterity']);
    expect(row).toEqual(diskRow5e); // the cache never absorbed call 1's resolution

    // User changes the choice to Wisdom; no reload → same cached row object.
    const result2 = computeAllFeatBuffs(
      { rules: '5e', feats: ['Resilient'], featAbilityChoices: { 'Resilient-0': { assignment: 'Wisdom' } } },
      [row]
    );
    expect(result2.features.map(f => f.automation.saveType)).toEqual(['Wisdom', 'Wisdom']);
    expect(result2.features[1].automation).not.toBe(row.automation);
    expect(row).toEqual(diskRow5e); // still pristine after call 2
  });
});

describe('computeAllFeatBuffs — 2024 Resilient (verbatim public/data/2024/feats.json row)', () => {
  let row;
  let formData;

  beforeEach(() => {
    row = cloneDeep(diskRow2024);
    formData = { rules: '2024', feats: ['Resilient'] };
  });

  it('routes the ONLY save_proficiency feature through the row reference (parse2024SavingThrow passthrough), unresolved it keeps Strength + exact fallback ladder and leaves the row pristine', () => {
    const result = computeAllFeatBuffs(formData, [row]);

    expect(result.features).toEqual([
      {
        name: 'Saving Throw Proficiency',
        description: 'You gain saving throw proficiency with the chosen ability.',
        type: 'saving_throw',
        automation: {
          type: 'save_proficiency',
          saveType: 'Strength',
          fallbackTypes: FALLBACK_LADDER,
        },
        featName: 'Resilient',
      },
    ]);
    expect(saveProfs(result)[0].automation).toBe(row.benefits[1].automation); // no fresh buffer in the 2024 lane
    expect(row).toEqual(diskRow2024);
    // ASI shape here is scores.length>2 → amount wrapped to [1] (envelope canon → #2018).
    expect(result.abilityScoreIncreases).toEqual([
      {
        name: 'any',
        amount: [1],
        isChoice: true,
        description: 'Choose one ability in which you lack saving throw proficiency. Increase the chosen ability score by 1, to a maximum of 20.',
        max_value: 20,
        featName: 'Resilient',
        featDescription: diskRow2024.description,
      },
    ]);
  });

  it('cache-ownership fix pin (2024): the choice resolves onto a FRESH copy — the row-reference feature no longer writes the cached row — and a later cleared-choice compute REVERTS to the disk default (guard stays armed, no phantom grant)', () => {
    formData.featAbilityChoices = { 'Resilient-0': { assignment: 'Constitution' } };

    const first = computeAllFeatBuffs(formData, [row]);
    expect(saveProfs(first)[0].automation).not.toBe(row.benefits[1].automation);
    expect(saveProfs(first)[0].automation).toEqual({ type: 'save_proficiency', saveType: 'Constitution' });
    // Cached row keeps Strength + intact fallback ladder (the old defect rode the
    // parse2024SavingThrow L334 reference into the pre-fix resolver's write-through),
    // so the guard stays armed for every future compute over this dataCache row.
    expect(row).toEqual(diskRow2024);

    // Wizard clears the selection entirely; disk default Strength returns — the pre-fix
    // guard disarm made this impossible (phantom Constitution grant persisted until reload).
    const result = computeAllFeatBuffs({ rules: '2024', feats: ['Resilient'] }, [row]);
    expect(result.features).toHaveLength(1);
    expect(saveProfs(result)[0].automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
    expect(row).toEqual(diskRow2024);
  });
});