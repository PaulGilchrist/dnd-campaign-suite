// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// featBuffService.computeAllFeatBuffs.5e.test.js — LANE #4/9 of the featBuffService
// nine-lane cluster (queue #2016-2024). Subject: src/services/character/featBuffService.js
// computeAllFeatBuffs (L590-649) on the 5e TEXT path. Canonical seam map lives in the
// lane #1 header (featBuffService.applyFeatBuffsToFormData.test.js) — READ FIRST.
//
// THIS LANE CONTRACT (#2019): computeAllFeatBuffs is the AGGREGATION ENVELOPE on the
// 5e text path — four-category object ({abilityScoreIncreases, proficiencies,
// resistances, features}) built by routing each selected feat's string benefits through
// parse5eBenefitText via computeFeatBuffs, featName/featDescription stamped onto every
// increase and featName onto every feature, items concatenated in feat-selection order.
//   - STAMP SEMANTICS: proficiencies carry NO featName stamp; featDescription is the
//     disk row's `description` verbatim — an ARRAY of paragraphs on disk 5e rows.
//   - RESISTANCES: the family 'the' guard (RESISTANCE_PATTERN internals pinned in
//     #2023) drops the disk's ONLY 5e resistance-text row — Dungeon Delver's untyped
//     "resistance to the damage dealt by traps" (owner ruling 2026-12-18) — so disk
//     5e feats populate NOTHING; the post-guard envelope through the aggregate is
//     pinned HERE by cluster decree (#2023 sheds it here, keeps the synthetic probe).
//   - FEAT-LEVEL AUTOMATION THREADING (computeFeatBuffs L570-580): a 5e feat row's
//     `automation` object OR array appends threaded features {name: feat.name,
//     description: feat.description, type: auto.type || 'passive'} AFTER the
//     text-derived features, each stamped featName here. The ARRAY branch (disk Alert)
//     is pinned HERE by cluster decree (#2023 sheds it here).
//   - rules DEFAULT INTERACTION: computeAllFeatBuffs' `formData.rules || '5e'` is
//     observable because computeFeatBuffs' own parameter default is '2024' — an absent
//     rules field WITHOUT the `|| '5e'` would route string benefits through the
//     structured parser and yield an EMPTY envelope. Pinned by the default-path test.
//   - PURE-RETURN: formData and the passed disk rows are read-only (contrast the #2016
//     writer's in-place featIncrease/resistances mutation + #2017 reset seam); fresh
//     envelope per call, stable across calls. The SPA-cache row-mutation quirk (fixed
//     2026-11-29 to fresh copies at L633-643) is pinned for resolver feats by twin
//     #2021; this lane pins that ORDINARY feats' rows stay untouched even though their
//     threaded features' `automation` fields ARE the disk rows' own objects.
//   - findFeat is intentionally NOT mocked (featFinder.js is a pure lookup over the
//     passed allFeats — no internal disk cache). Fixtures are verbatim rows from
//     public/data/feats.json; expected envelopes are actual observed outputs of the
//     real parser for those rows (as-is canon, verified 2026-10-16).
//
// SHED HERE (duplicates elsewhere):
//   - Parser RULE internals (per-pattern ASI/proficiency/speed/initiative/HP/language/
//     resistance first-match-wins, Passive Benefit fallback, non-string skipping,
//     'the'-guard regex probe) → #2023 computeFeatBuffs.5e canon. This lane keeps only
//     the AGGREGATION threading through the text path, not rule-table re-runs.
//   - Empty-formData envelope + not-found/null tolerance → #2020 edge-cases.
//   - saveType resolution + SPA-cache mutation for resolver feats → #2021 resilient.
//   - 2024 structured envelope → #2018 twin.
//
// 2026-12-24 TRIM: purity test lost its sanity block (featName ordering + resistances
// [] — duplicates tests 1-2), its vacuous not.toBe(formData) (the function constructs a
// fresh object; only cross-call sharing is observable) and its per-field re-checks
// (subsumed by the JSON snapshot); the default-path test lost content probes duplicated
// by test 1 (kept ONE non-vacuity probe); the array-threading test lost its trailing
// featName map (the exact toEqual above it already pins every featName).
//
// LIVENESS (verified by grep 2026-10-16): computeAllFeatBuffs is LIVE canon —
// useWizardFeatBuffs.js, useWizardFeatAbilityChoices.js, WizardStepAbilities.jsx,
// rules.js (PlayerStats build). No timers. Anti-pattern hygiene: exact assertions only,
// disk-derived strings (no fabrication), no canned maps, no vacuous loops.

import { describe, it, expect } from 'vitest';

import feats5e from '../../../public/data/feats.json' with { type: 'json' };

import { computeAllFeatBuffs } from './featBuffService.js';

const pickFeat = name => {
  const row = feats5e.find(f => f.name === name);
  if (!row) throw new Error(`public/data/feats.json no longer contains '${name}' — re-anchor this lane`);
  return row;
};

describe('computeAllFeatBuffs — 5e text path (aggregation envelope)', () => {
  it('aggregates disk feats into the four-category envelope, concatenated in selection order', () => {
    const heavily = pickFeat('Heavily Armored');
    const observant = pickFeat('Observant');

    const result = computeAllFeatBuffs(
      { rules: '5e', feats: ['Heavily Armored', 'Observant'] },
      feats5e
    );

    // Heavily Armored's non-choice ASI precedes Observant's two-score 'or' split —
    // selection order threaded. Per-benefit regex shapes are #2023 canon; the stamp
    // fields and ordering are this lane's. featDescription is the disk row's
    // description ARRAY verbatim.
    expect(result.abilityScoreIncreases).toEqual([
      {
        name: 'Strength',
        amount: 1,
        isChoice: false,
        max_value: 20,
        featName: 'Heavily Armored',
        featDescription: heavily.description,
      },
      {
        name: 'Intelligence',
        amount: 1,
        isChoice: true,
        max_value: 20,
        featName: 'Observant',
        featDescription: observant.description,
      },
      {
        name: 'Wisdom',
        amount: 1,
        isChoice: true,
        max_value: 20,
        featName: 'Observant',
        featDescription: observant.description,
      },
    ]);

    // Proficiencies carry NO featName stamp (same as #2018 — threading by position only).
    expect(result.proficiencies).toEqual([
      { name: 'Heavy Armor', type: 'proficiency' },
    ]);

    // No selected row here carries TYPED resistance text (the Dungeon Delver pin below:
    // the disk's only resistance row is untyped and the 'the' guard drops it); this is
    // the disk canon for BOTH pins of #2018's structural-always-[] twin.
    expect(result.resistances).toEqual([]);

    // Text-derived features in benefit order; threaded automation feature last.
    expect(result.features).toEqual([
      {
        name: 'Passive Benefit',
        description: observant.benefits[1],
        type: 'passive',
        featName: 'Observant',
      },
      {
        name: 'Passive Benefit',
        description: observant.benefits[2],
        type: 'passive',
        featName: 'Observant',
      },
      {
        name: 'Observant',
        description: observant.description,
        type: 'passive_buff',
        automation: observant.automation,
        featName: 'Observant',
      },
    ]);
  });

  it('Dungeon Delver disk row: the \'the\' guard drops the untyped capture — no resistance granted, benefit falls to Passive Benefit (owner ruling 2026-12-18)', () => {
    const delver = pickFeat('Dungeon Delver');

    const result = computeAllFeatBuffs(
      { rules: '5e', feats: ['Dungeon Delver'] },
      feats5e
    );

    // The only resistance-text row in disk 5e feats ('You have resistance to the
    // damage dealt by traps.') names NO damage type — the family 'the' guard
    // (negative lookahead on RESISTANCE_PATTERN) drops it instead of granting the
    // literal 'the' the bare (\w+) capture used to emit. The benefit string falls
    // through the whole rule table to Passive Benefit like any unmatched text.
    expect(result.resistances).toEqual([]);

    expect(result.abilityScoreIncreases).toEqual([]);
    expect(result.proficiencies).toEqual([]);
    expect(result.features).toEqual([
      {
        name: 'Passive Benefit',
        description: delver.benefits[0],
        type: 'passive',
        featName: 'Dungeon Delver',
      },
      {
        name: 'Passive Benefit',
        description: delver.benefits[1],
        type: 'passive',
        featName: 'Dungeon Delver',
      },
      {
        name: 'Passive Benefit',
        description: delver.benefits[2],
        type: 'passive',
        featName: 'Dungeon Delver',
      },
      {
        name: 'Passive Benefit',
        description: delver.benefits[3],
        type: 'passive',
        featName: 'Dungeon Delver',
      },
      {
        name: 'Dungeon Delver',
        description: delver.description,
        type: 'conditional_advantage',
        automation: delver.automation,
        featName: 'Dungeon Delver',
      },
    ]);
  });

  it('threads an ARRAY feat-level automation into features after the text rows, featName on all', () => {
    const alert = pickFeat('Alert');

    const result = computeAllFeatBuffs({ rules: '5e', feats: ['Alert'] }, feats5e);

    // L570-580 array branch: three threaded features (name/description from the ROW,
    // type from each automation entry, featName stamped by the aggregate) appended
    // after Alert's three text-derived ones.
    expect(result.features).toEqual([
      {
        name: 'Initiative Bonus',
        description: alert.benefits[0],
        type: 'initiative',
        value: 5,
        featName: 'Alert',
      },
      {
        name: 'Passive Benefit',
        description: alert.benefits[1],
        type: 'passive',
        featName: 'Alert',
      },
      {
        name: 'Passive Benefit',
        description: alert.benefits[2],
        type: 'passive',
        featName: 'Alert',
      },
      {
        name: 'Alert',
        description: alert.description,
        type: 'passive_buff',
        automation: alert.automation[0],
        featName: 'Alert',
      },
      {
        name: 'Alert',
        description: alert.description,
        type: 'passive_buff',
        automation: alert.automation[1],
        featName: 'Alert',
      },
      {
        name: 'Alert',
        description: alert.description,
        type: 'passive_buff',
        automation: alert.automation[2],
        featName: 'Alert',
      },
    ]);
  });

  it('defaults to the 5e text path when formData.rules is absent (computeFeatBuffs own default is 2024)', () => {
    const withRules = computeAllFeatBuffs({ rules: '5e', feats: ['Observant'] }, feats5e);
    const withoutRules = computeAllFeatBuffs({ feats: ['Observant'] }, feats5e);

    // Without computeAllFeatBuffs' `|| '5e'`, computeFeatBuffs' ruleset default '2024'
    // (L538) would route Observant's STRING benefits through the structured parser
    // (benefit.type undefined on strings) and yield an EMPTY envelope. The length probe
    // kills the vacuous both-empty pass; the full envelope is test 1's pin.
    expect(withoutRules).toEqual(withRules);
    expect(withoutRules.abilityScoreIncreases).toHaveLength(2);
  });

  it('is pure: does not mutate formData or the passed disk rows, returns a fresh envelope, stable across calls', () => {
    const formData = {
      rules: '5e',
      feats: ['Observant', 'Dungeon Delver'],
      abilities: [{ name: 'Intelligence', featIncrease: 0 }],
      resistances: ['cold'],
    };
    const snapshot = JSON.parse(JSON.stringify(formData));
    const rowsSnapshot = JSON.parse(JSON.stringify(
      feats5e.filter(f => ['Observant', 'Dungeon Delver'].includes(f.name))
    ));

    const first = computeAllFeatBuffs(formData, feats5e);
    const second = computeAllFeatBuffs(formData, feats5e);

    // Contrast #2016 (featIncrease doubles, resistances merge-append, #2017 undo):
    // this lane is a pure reader — formData comes back byte-identical.
    expect(JSON.parse(JSON.stringify(formData))).toEqual(snapshot);

    // Fresh, non-shared envelope per call; no accumulation across calls.
    expect(second).not.toBe(first);
    expect(second).toEqual(first);

    // SPA-cache guard: the threaded features' `automation` fields ARE the disk rows'
    // own automation objects (computeFeatBuffs L577 passes the row reference through),
    // so any write-through here would corrupt the session-long dataLoader cache —
    // the quirk family #2021 pins for resolver feats.
    expect(JSON.parse(JSON.stringify(feats5e.filter(f => rowsSnapshot.some(r => r.name === f.name)))))
      .toEqual(rowsSnapshot);
  });
});
