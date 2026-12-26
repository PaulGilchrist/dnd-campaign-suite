// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// TRIO SEAM MAP (resistancesValidation family — don't duplicate across these lanes):
//   resistancesValidation.test.js           → THIS FILE: validateResistances message contract (ungranted /
//                                             duplicates / unselected-grants / empty-selection info) + the
//                                             getPreSelectedResistances wrapper shape (strips limits.details).
//   resistancesValidationLimits.test.js     → getResistanceLimits race-side resistance extraction (5e + 2024).
//   resistancesValidationImmunities.test.js → getResistanceLimits class-side immunity extraction + level gates.
// (The former QUARTET's resistancesValidationInfo.test.js lane RETIRED 2026-12-17 with the
// getResistanceInfo dead-export removal — zero consumers outside its own module, #1916.)
// Consumers: src/hooks/wizard/useWizardResistances.js (validateFn + preSelect slots).
// Disk anchors: the Tiefling row in public/data/races.json carries BOTH faces
// verbatim — the structured damage_resistance "Fire" (the canonical grant since
// owner ruling 2026-12-19 BATCH 4 retired the 'Hellish Resistance' prose
// special case) AND the 'Hellish Resistance' / "You have resistance to fire
// damage." trait; the fixture mirrors the disk. 2024 trait strings verified
// against public/data/2024/races.json (Limits lane).
// public/data/rules-validation.json contains NO resistances templates — these four message templates are
// hardcoded in resistancesValidation.js, so full-string pins below match the source templates exactly,
// including the info message's raw `level || 1` interpolation.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as dataLoader from '../ui/dataLoader.js';

vi.mock('../ui/dataLoader.js', () => ({
  loadWildMagicSurgeTable: vi.fn(async () => []),
  fetchClassData: vi.fn(),
  fetchRaceData: vi.fn(),
}));

import {
  getPreSelectedResistances,
  validateResistances,
} from './resistancesValidation.js';

// ── Fixtures ─────────────────────────────────────────────────────────────────
// Race trait matches public/data/races.json verbatim (string description form — #177(a)
// migrated the disk's sole array-form row to string; no array tolerance exists anymore).
// BATCH 4: the fixture ALSO carries the disk's structured damage_resistance "Fire" —
// the race-level grant is the field now (the prose special case is retired).

const emptyRaceData = () => ({ name: 'Human', traits: [] });
const emptyClassData = () => ({ class_levels: [] });

const tieflingRaceData = () => ({
  name: 'Tiefling',
  damage_resistance: 'Fire',
  traits: [
    { name: 'Hellish Resistance', description: 'You have resistance to fire damage.' },
  ],
});

// Synthetic class feature (5e base classes grant no level-1 damage immunities;
// mirrors the synthetic class fixtures of the Immunities lane).
const fireImmunityClassData = () => ({
  class_levels: [
    { level: 1, features: [{ name: 'Damage Immunity', description: 'You gain Immunity to Fire damage.' }] },
  ],
});

const baseArgs = (overrides = {}) => ({
  rules: '5e',
  race: { name: 'Human' },
  class: { name: 'Wizard' },
  level: 1,
  ...overrides,
});

function mockData(raceData, classData) {
  vi.mocked(dataLoader.fetchRaceData).mockResolvedValue(raceData);
  vi.mocked(dataLoader.fetchClassData).mockResolvedValue(classData);
}

// ── Exact message templates (from resistancesValidation.js source) ─────────

const UNGRANTED_RES_MULTI =
  'These resistances are not granted by your race, class, or background: Fire, Cold. Verify with your DM.';
const UNGRANTED_RES_COLD =
  'These resistances are not granted by your race, class, or background: Cold. Verify with your DM.';
const UNGRANTED_IMM =
  'These immunities are not granted by your race, class, or background: Fire. Verify with your DM.';
const DUP_RES =
  'Some resistances are selected multiple times. Each resistance should only be selected once.';
const DUP_IMM =
  'Some immunities are selected multiple times. Each immunity should only be selected once.';
const GRANTS_RES_INFO =
  'Your race/class grants these resistances that are not selected: Fire. You may want to select them.';
const GRANTS_IMM_INFO =
  'Your race/class grants these immunities that are not selected: Fire. You may want to select them.';

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('resistancesValidation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getPreSelectedResistances', () => {
    // Wrapper shape only. Null-data tolerance (null raceData/classData → empty
    // arrays) is pinned in the sibling extraction lanes (Limits lane, Immunities
    // lane) — the wrapper adds no logic of its own, so no duplicate null proof here.
    it('forwards limits as { resistances, immunities } only, stripping the details field', async () => {
      mockData(tieflingRaceData(), fireImmunityClassData());

      const result = await getPreSelectedResistances(
        baseArgs({ race: { name: 'Tiefling' }, class: { name: 'Fighter' } }),
      );

      // toEqual is exact on keys: a leaked `details` field would fail this.
      expect(result).toEqual({ resistances: ['Fire'], immunities: ['Fire'] });
    });
  });

  describe('validateResistances', () => {
    it.each([
      {
        name: 'ungranted resistances (multi listed comma-joined)',
        raceData: emptyRaceData(),
        classData: emptyClassData(),
        args: { resistances: ['Fire', 'Cold'], immunities: [] },
        expected: [{ message: UNGRANTED_RES_MULTI, type: 'warning' }],
      },
      {
        name: 'ungranted immunities',
        raceData: emptyRaceData(),
        classData: emptyClassData(),
        args: { resistances: [], immunities: ['Fire'] },
        expected: [{ message: UNGRANTED_IMM, type: 'warning' }],
      },
    ])('warns with exact message about $name', async ({ raceData, classData, args, expected }) => {
      mockData(raceData, classData);

      const warnings = await validateResistances(baseArgs(args));

      expect(warnings).toEqual(expected);
    });

    it.each([
      {
        name: 'resistances',
        raceData: tieflingRaceData(),
        classData: emptyClassData(),
        args: { race: { name: 'Tiefling' }, resistances: ['Fire', 'Fire'], immunities: [] },
        expected: { message: DUP_RES, type: 'warning' },
      },
      {
        name: 'immunities',
        raceData: emptyRaceData(),
        classData: fireImmunityClassData(),
        args: { class: { name: 'Fighter' }, resistances: [], immunities: ['Fire', 'Fire'] },
        expected: { message: DUP_IMM, type: 'warning' },
      },
    ])('warns about duplicate $name even when the type is granted', async ({ raceData, classData, args, expected }) => {
      mockData(raceData, classData);

      const warnings = await validateResistances(baseArgs(args));

      // Fire is granted, so the duplicate warning is the ONLY output.
      expect(warnings).toEqual([expected]);
    });

    it('emits ungranted-then-duplicate in order, excludes granted selected types, and suppresses the grants info', async () => {
      mockData(tieflingRaceData(), emptyClassData());

      const warnings = await validateResistances(
        baseArgs({ race: { name: 'Tiefling' }, resistances: ['Fire', 'Fire', 'Cold'], immunities: [] }),
      );

      // Full-array equality proves four claims at once: Fire (granted AND
      // selected) is never reported as ungranted — only Cold is; the duplicate
      // fires exactly once, after the ungranted warning; and the
      // unselected-grants info stays silent because Fire IS selected.
      expect(warnings).toEqual([
        { message: UNGRANTED_RES_COLD, type: 'warning' },
        { message: DUP_RES, type: 'warning' },
      ]);
    });

    it.each([
      {
        name: 'race-granted',
        raceData: tieflingRaceData(),
        classData: emptyClassData(),
        args: { race: { name: 'Tiefling' } },
        expected: [
          { message: 'Your 5e Tiefling Wizard does not grant any resistances or immunities at level 1.', type: 'info' },
          { message: GRANTS_RES_INFO, type: 'info' },
        ],
      },
      {
        name: 'class-granted',
        raceData: emptyRaceData(),
        classData: fireImmunityClassData(),
        args: { class: { name: 'Fighter' } },
        expected: [
          { message: 'Your 5e Human Fighter does not grant any resistances or immunities at level 1.', type: 'info' },
          { message: GRANTS_IMM_INFO, type: 'info' },
        ],
      },
    ])('infos about $name grants left unselected — full two-info contract', async ({ raceData, classData, args, expected }) => {
      mockData(raceData, classData);

      const warnings = await validateResistances(baseArgs({ ...args, resistances: [], immunities: [] }));

      // Honest pin of a source quirk: the empty-selection "does not grant any"
      // info fires on EMPTY SELECTION ALONE, so it directly contradicts the
      // grants info that follows it (misleading copy — reported as a source
      // defect in the 2026-12-24 test audit; pinned here until ruled on).
      expect(warnings).toEqual(expected);
    });

    it.each([
      {
        name: '5e defaults',
        raceData: emptyRaceData(),
        classData: emptyClassData(),
        args: { resistances: [], immunities: [] },
        expected: 'Your 5e Human Wizard does not grant any resistances or immunities at level 1.',
      },
      {
        name: '2024 with null selections and level interpolation',
        raceData: emptyRaceData(),
        classData: emptyClassData(),
        args: { rules: '2024', race: { name: 'Elf' }, class: { name: 'Ranger' }, level: 3, resistances: null, immunities: null },
        expected: 'Your 2024 Elf Ranger does not grant any resistances or immunities at level 3.',
      },
    ])('infos exactly once when nothing is selected ($name)', async ({ raceData, classData, args, expected }) => {
      mockData(raceData, classData);

      const warnings = await validateResistances(baseArgs(args));

      expect(warnings).toEqual([{ message: expected, type: 'info' }]);
    });

    it('produces no warnings when every selected type is granted', async () => {
      mockData(tieflingRaceData(), fireImmunityClassData());

      const warnings = await validateResistances(
        baseArgs({
          race: { name: 'Tiefling' },
          class: { name: 'Fighter' },
          resistances: ['Fire'],
          immunities: ['Fire'],
        }),
      );

      expect(warnings).toEqual([]);
    });
  });
});
