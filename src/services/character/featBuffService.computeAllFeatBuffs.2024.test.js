// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// featBuffService.computeAllFeatBuffs.2024.test.js — LANE #3/9 of the featBuffService
// nine-lane cluster (queue #2016-2024). Subject: src/services/character/featBuffService.js
// computeAllFeatBuffs (L590-649). Canonical seam map lives in the lane #1 header
// (featBuffService.applyFeatBuffsToFormData.test.js) — READ FIRST.
//
// THIS LANE CONTRACT (#2018): computeAllFeatBuffs is the AGGREGATION ENVELOPE on the
// 2024 structured path — four-category object ({abilityScoreIncreases, proficiencies,
// resistances, features}); featName/featDescription stamped onto every increase,
// featName onto every feature; items concatenated in feat-selection order; formData
// read-only; disk rows left pristine.
//   - findFeat is intentionally NOT mocked (featFinder.js is a pure lookup over the
//     passed allFeats — no internal disk cache). Fixtures are verbatim rows from
//     public/data/2024/feats.json; expected envelope strings/automation derive from
//     the disk rows themselves (as-is canon — the per-benefit PARSER shapes are
//     #2022's exact pins, not re-pinned here).
//   - Resistances stay [] on the 2024 structured path: parse2024Resistance routes
//     resistance benefits into `features`, never the `resistances` array (the 5e twin
//     #2019 fills `resistances` from text). Structural pin here; per-benefit parsing
//     canon is #2022.
//
// SHED HERE (trimmed 2026-12-24 — duplicates elsewhere): per-benefit parse envelopes
// (Observant Quick Search/Keen Observer, Fey Magic free_spell, Lucky utility shapes)
// → #2022 computeFeatBuffs.2024 pins them exactly; the separate single-feat stamping
// and multi-feat featName-threading legs → subsumed by the aggregation test's stamped
// exact envelopes; not-found skip → #2020 edge-cases owns the miss seam (the findFeat
// miss path is ruleset-independent and its console.error bound is pinned there);
// benefits-without-type / null filtering → #2022; empty-formData envelope → #2020;
// saveType resolution + the SPA-cache mutation quirk (#2021: in-place mutation for
// automation.type === 'save_proficiency' with fallbackTypes — FIXED 2026-11-29, fresh
// copy at :642-643) — the rows selected here (free_spell/passive/utility/proficiency)
// deliberately never enter that resolver; disk-row purity (no dataCache pollution) is
// pinned in the purity test below.
//
// LIVENESS (re-verified by grep 2026-12-24): computeAllFeatBuffs is LIVE canon —
// useWizardFeatBuffs.js:83, useWizardFeatAbilityChoices.js:117/182, rules.js:246
// (PlayerStats build). No timers, no spies (parser + lookup are pure — nothing to
// restore), exact envelopes only, disk-derived strings (no fabricated literals).

import { describe, it, expect } from 'vitest';

import feats2024 from '../../../public/data/2024/feats.json' with { type: 'json' };

import { computeAllFeatBuffs } from './featBuffService.js';

const pickFeat = name => {
  const row = feats2024.find(f => f.name === name);
  if (!row) throw new Error(`public/data/2024/feats.json no longer contains '${name}' — re-anchor this lane`);
  return row;
};

// Import-time snapshot of the disk module: the purity test asserts the aggregate
// leaves every disk row pristine (no dataCache pollution — the #2021 mutation family).
const DISK_SNAPSHOT = JSON.parse(JSON.stringify(feats2024));

describe('computeAllFeatBuffs — 2024 structured path (aggregation envelope)', () => {
  it('aggregates disk feats into the four-category envelope — stamps, selection-order concatenation, resistances untouched', () => {
    const feyTouched = pickFeat('Fey Touched');
    const feyMagic = feyTouched.benefits.find(b => b.name === 'Fey Magic');
    const lucky = pickFeat('Lucky');
    const luckPoints = lucky.benefits.find(b => b.name === 'Luck Points');
    const advantage = lucky.benefits.find(b => b.name === 'Advantage');
    const disadvantage = lucky.benefits.find(b => b.name === 'Disadvantage');

    const result = computeAllFeatBuffs(
      { rules: '2024', feats: ['Fey Touched', 'Skilled', 'Lucky'] },
      feats2024
    );

    // Fey Touched is the only ASI contributor; its amount:[1] multi-score choice shape
    // is #2022 parser canon — this lane pins the stamp fields (featName + disk-verbatim
    // featDescription) and the count (nothing fabricated by the other two feats).
    expect(result.abilityScoreIncreases).toHaveLength(1);
    expect(result.abilityScoreIncreases[0]).toMatchObject({
      featName: 'Fey Touched',
      featDescription: feyTouched.description,
    });

    // Skilled contributes exactly one proficiency; proficiencies carry NO featName
    // stamp — the exact shape forbids any extra key (stamps live on increases + features).
    expect(result.proficiencies).toEqual([
      {
        name: 'Proficiency',
        type: 'proficiency',
        isChoice: true,
        choose: 3,
        from: ['skills or tools'],
      },
    ]);

    // 2024 structured path never populates `resistances` (→ features) — see header.
    expect(result.resistances).toEqual([]);

    // Selection order threaded: Fey Touched's feature precedes Lucky's three; every
    // feature carries featName; descriptions and automation pass through from the disk
    // rows verbatim (per-benefit parser shapes are #2022's exact pins).
    expect(result.features).toEqual([
      {
        name: 'Fey Magic',
        description: feyMagic.description,
        type: 'free_spell',
        automation: feyMagic.automation,
        featName: 'Fey Touched',
      },
      {
        name: 'Luck Points',
        description: luckPoints.description,
        type: 'passive',
        featName: 'Lucky',
      },
      {
        name: 'Advantage',
        description: advantage.description,
        type: 'utility',
        automation: advantage.automation,
        featName: 'Lucky',
      },
      {
        name: 'Disadvantage',
        description: disadvantage.description,
        type: 'utility',
        automation: disadvantage.automation,
        featName: 'Lucky',
      },
    ]);
  });

  it('is pure: does not mutate formData or disk rows, returns a fresh envelope, stable across repeated calls', () => {
    const formData = {
      rules: '2024',
      feats: ['Fey Touched', 'Skilled'],
      abilities: [
        { name: 'Intelligence', featIncrease: 0 },
        { name: 'Wisdom', featIncrease: 0 },
      ],
      resistances: ['cold'],
    };
    const snapshot = JSON.parse(JSON.stringify(formData));

    const first = computeAllFeatBuffs(formData, feats2024);
    const second = computeAllFeatBuffs(formData, feats2024);

    // Contrast with the #2016 writer (featIncrease doubles, resistances merge-append,
    // undo via #2017 reset): this lane writes nothing — neither formData (the
    // abilities/resistances fields above are exactly what the writer mutates) nor the
    // dataCache-backed disk rows — and needs no reset seam.
    expect(JSON.parse(JSON.stringify(formData))).toEqual(snapshot);
    expect(feats2024).toEqual(DISK_SNAPSHOT);
    expect(first).not.toBe(formData);
    expect(second).not.toBe(first);
    expect(second).toEqual(first);
    // Non-vacuity guards: the envelope is actually populated (Fey Touched ASI +
    // Skilled proficiency) — a broken stub returning empty envelopes would fail.
    expect(first.abilityScoreIncreases).toHaveLength(1);
    expect(first.proficiencies).toHaveLength(1);
  });
});