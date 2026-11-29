// @maintained-by-ai 2026-11-27
// featBuffService.computeAllFeatBuffs.resilient.test.js — LANE #2021/9 of the featBuffService
// nine-lane cluster (map in featBuffService.applyFeatBuffsToFormData.test.js header, #2016 law).
// Subject seam: computeAllFeatBuffs (featBuffService.js:583-633) saveType resolution for the
// Resilient feat via resolveSaveTypeFromChoices → shared/abilityLookup.resolveFeatChosenAbility
// (canonical FT-094 contract: featAbilityChoices keys are "<Feat>-<featListIndex>", value is
// { assignment: '<Ability>' } or a plain string — returned RAW, no ability-name normalization).
//
// FIXTURES: verbatim disk rows, imported from public/data/feats.json (5e) and
// public/data/2024/feats.json (2024), deep-cloned fresh per test. Real flow verified:
// rules.js:255 applyFeatBuffs loads via dataLoader.loadFeatData(is2024 ? '2024' : '5e') —
// a 5e character passes public/data/feats.json rows, a 2024 character passes
// public/data/2024/feats.json rows; both real wizard lanes (useWizardFeatBuffs.js:83,
// useWizardFeatAbilityChoices.js:117/182) feed formData.rules through unchanged. findFeat is
// NOT mocked here — it is a pure exact-name lookup (shared/featFinder.js) exercised for real
// against the disk rows.
//
// FIXED DEFECT (2026-11-29, SPA-cache-mutation 2024-guard-disarm class) — the resolver used to
// write THROUGH the reference at featBuffService.js:626-627:
//   feature.automation.saveType = resolved; delete feature.automation.fallbackTypes;
//   feature.automation reaches the resolver as a DIRECT REFERENCE whenever the row carries the
//   automation: 5e top-level feat.automation passthrough (L563-572) and 2024 parse2024SavingThrow
//   benefit.automation passthrough (L334). dataLoader.loadData caches the parsed feats.json ARRAY
//   per version for the whole SPA session (dataCache), so those writes landed on the shared cached
//   row: once fallbackTypes was deleted from the cache, the resolver GUARD (L620-623 requires
//   non-empty fallbackTypes) could never re-fire — choice changes silently never applied, cleared
//   choices persisted as phantom grants, and raw junk leaked cross-character until reload.
// THE FIX: the resolver now rebuilds a FRESH automation copy (spread idiom, mirroring the ritual
// branch L617); `feature` is always a fresh wrapper from this module's parse pushes, so the
// reassignment owns the write and the cached row stays pristine + re-resolvable every compute.
// Legs below pin the FIXED contract at strongest form: output features resolve exactly, cached
// rows keep fallbackTypes intact, `not.toBe` pins the old write-through path is gone, and
// repeated computes over the SAME cached row re-resolve (choice change applies; cleared choice
// reverts to the disk default). The parse seam itself still passes automation BY REFERENCE —
// pinned pristine in computeFeatBuffs.2024.test.js; ownership transfers at the resolver.
//
// Non-mutation legs use FRESH cloneDeep fixtures (imported module objects are shared by
// vitest's module registry; each test clones its own copy) so no pin depends on execution
// order — cf. invocationCallOrder discipline. No console spies (no #2020 restore-leak), no
// timers, exact envelopes only (no bare toBeDefined).
//
// SHED (other lanes): envelope aggregation mechanics → #2018 (2024) / #2019 (5e); null/
// undefined tolerance → #2020; benefit-text parser internals → #2022/#2023; ritual_spells
// spellCastingAbility branch (L614-618) → #2024 (re-verified 2026-11-27: ritualMaster pins
// that branch 4 ways — { assignment }, plain string, no-match, and the L617 spread
// non-mutation — so this lane adds NO ritual legs; its #1960 "saveType/ritual" handoff
// phrase resolves to saveType here, ritual to #2024's stronger coverage).
//
// 2026-11-27 IMPROVE-AND-TRIM (11→9 tests):
//   - 5e { assignment }-resolution and plain-string-resolution legs MERGED into one test
//     with TWO independent fresh clones (kept per-leg clone hygiene; since the 2026-11-29
//     resolver fix nothing writes through the row reference, only the
//     resolveFeatChosenAbility value-shape branch differs between the legs).
//   - duplicate-Resilient 4-feature leg REMOVED: selection-order accumulation across
//     repeated feats is #2019 aggregation law and the #1960 applyFeatBuffs handoff
//     explicitly sheds multi-feat accumulation pins from this lane; its first-entry-wins
//     law FOLDED into the raw-quirk leg below; feats[1].automation === row.automation
//     (the shared-reference root) is already pinned by the baseline + resolution legs.
//   - raw-quirk leg STRENGTHENED: now TWO matching keys ('Resilient-2' junk inserted
//     before 'Resilient-1' Constitution) — kills sort/lower-index mutants AND a
//     startsWith→exact-match mutant in one leg, on top of the existing
//     normalization mutant.
//   - formData deep-equal no-write witnesses ADDED to the baseline and resolution legs
//     (the resolver writes neither the caller's formData nor the passed feats rows).
//   - Header source citations re-verified vs CURRENT bytes 2026-11-27: L583-633 compute,
//     L614 ritual branch, L620-623 guard, L626-627 mutation, L563-572 5e passthrough,
//     L334 parse2024SavingThrow passthrough — all match. Sibling OBSERVED count:
//     applyFeatBuffs lane is 8 tests (post-#1960 sweep).

import { describe, it, expect, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';

import featsDisk5e from '../../../public/data/feats.json';
import featsDisk2024 from '../../../public/data/2024/feats.json';
import { computeAllFeatBuffs } from './featBuffService.js';
// findFeat intentionally NOT mocked: exact-name lookup on the allFeats array is exercised
// for real against verbatim disk rows (it console.errors only on genuine miss — never here).

const diskRow5e = featsDisk5e.find(f => f.name === 'Resilient');
const diskRow2024 = featsDisk2024.find(f => f.name === 'Resilient');

// The disk fallback ladder is Strength-default + five remaining abilities in canonical order.
// Exact-order pin (this lane's law): the ladder is ['Dexterity','Constitution','Intelligence',
// 'Wisdom','Charisma'] on BOTH rulesets' disk rows.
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

  it('keeps Strength + intact fallback ladder when the choice key does not prefix-match the feat name', () => {
    formData.featAbilityChoices = { 'OtherFeat-0': { assignment: 'Wisdom' } };

    const result = computeAllFeatBuffs(formData, [row]);
    const feats = saveProfs(result);

    expect(feats[0].automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
    expect(feats[1].automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
    expect(row).toEqual(diskRow5e); // unresolvable → zero cache pollution
  });

  it('pins resolveFeatChosenAbility quirks: loose startsWith (any "Resilient*" key wins regardless of index), first-entry-in-insertion-order wins (NOT lowest index), and assignment is returned RAW (no normalization) — raw junk lands on the OUTPUT only, never the passed row', () => {
    // FT-094 canonical keys are "<Feat>-<featListIndex>", but the implementation is
    // startsWith + first-entry + raw value. Pinning through this seam (abilityLookup has
    // no own unit canon). With ONE selected feat the only canonical key is 'Resilient-0',
    // yet 'Resilient-2' still matches and, being inserted first, its lowercase junk wins
    // over the lower-index key — saveType gets 'dex' verbatim (normalizeAbilityName would
    // have said 'Dexterity'). Post-fix the junk propagates ONLY onto the resolver's fresh
    // output copy; the cached row never absorbs it (cross-character bleed closed).
    formData.featAbilityChoices = {
      'Resilient-2': { assignment: 'dex' },
      'Resilient-1': { assignment: 'Constitution' },
    };

    const result = computeAllFeatBuffs(formData, [row]);

    expect(saveProfs(result)[0].automation).toEqual({ type: 'save_proficiency', saveType: 'dex' });
    expect(saveProfs(result)[1].automation).toEqual({ type: 'save_proficiency', saveType: 'dex' });
    expect(row.automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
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

  it('resolves saveType from featAbilityChoices onto a FRESH copy — the row-reference feature no longer writes the cached 2024 row (cache-ownership fix pin)', () => {
    formData.featAbilityChoices = { 'Resilient-0': { assignment: 'Constitution' } };

    const result = computeAllFeatBuffs(formData, [row]);

    expect(saveProfs(result)[0].automation).not.toBe(row.benefits[1].automation);
    expect(saveProfs(result)[0].automation).toEqual({ type: 'save_proficiency', saveType: 'Constitution' });
    // FIX PIN (old defect rode parse2024SavingThrow L334 reference into the pre-fix
    // resolver): the cached row keeps Strength + intact fallback ladder, so the guard
    // stays armed for every future compute over this dataCache row.
    expect(row.benefits[1].automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
  });
});

describe('computeAllFeatBuffs — SPA-cache re-resolvability (no reload between calls)', () => {
  // Models production faithfully: dataLoader.loadData caches the parsed feats.json per
  // version for the whole SPA session (dataCache), so the same row object flows through
  // EVERY computeAllFeatBuffs call until reload. Post-fix the cached row stays pristine
  // (fallback ladder intact), keeping the resolver guard armed so every compute
  // re-resolves from the CURRENT choices — the pre-fix disarm produced frozen/stale
  // saveTypes until reload.

  it('5e: second compute with a CHANGED choice re-resolves BOTH features to the new choice — cached row pristine, guard still armed, no split-brain', () => {
    const cachedRow = cloneDeep(diskRow5e);

    const result1 = computeAllFeatBuffs(
      { rules: '5e', feats: ['Resilient'], featAbilityChoices: { 'Resilient-0': { assignment: 'Dexterity' } } },
      [cachedRow]
    );
    expect(result1.features.map(f => f.automation.saveType)).toEqual(['Dexterity', 'Dexterity']);
    // The cache never absorbed call 1's resolution.
    expect(cachedRow.automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });

    // User changes the choice to Wisdom; no reload → same cached row object.
    const result2 = computeAllFeatBuffs(
      { rules: '5e', feats: ['Resilient'], featAbilityChoices: { 'Resilient-0': { assignment: 'Wisdom' } } },
      [cachedRow]
    );

    // FIX PIN: fallbackTypes was never deleted from the cached row, so the guard re-fires
    // and BOTH save_proficiency features agree on the fresh choice — the pre-fix
    // split-brain ['Wisdom', 'Dexterity'] is gone.
    expect(result2.features.map(f => f.automation.saveType)).toEqual(['Wisdom', 'Wisdom']);
    expect(result2.features[1].automation).not.toBe(cachedRow.automation);
    expect(cachedRow.automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
  });

  it('2024: a cleared choice REVERTS to the disk default — the cached row never absorbed the first resolution (guard stays armed)', () => {
    const cachedRow = cloneDeep(diskRow2024);

    const first = computeAllFeatBuffs(
      { rules: '2024', feats: ['Resilient'], featAbilityChoices: { 'Resilient-0': 'Constitution' } },
      [cachedRow]
    );
    expect(saveProfs(first)[0].automation).toEqual({ type: 'save_proficiency', saveType: 'Constitution' });

    // Wizard clears the selection entirely; disk default Strength returns — the pre-fix
    // guard disarm made this impossible (phantom Constitution grant persisted until reload).
    const result = computeAllFeatBuffs({ rules: '2024', feats: ['Resilient'] }, [cachedRow]);

    expect(result.features).toHaveLength(1);
    expect(saveProfs(result)[0].automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
    expect(cachedRow.benefits[1].automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
  });
});

describe('fixture isolation', () => {
  it('after every resolution leg above, the imported disk rows are still pristine — every leg used per-test clones (no vitest-module-registry pollution)', () => {
    expect(diskRow5e.automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
    expect(diskRow2024.benefits[1].automation).toEqual({
      type: 'save_proficiency',
      saveType: 'Strength',
      fallbackTypes: FALLBACK_LADDER,
    });
  });
});
