// @maintained-by-ai 2026-11-28
// QUARTET lane (see resistancesValidation.test.js header seam map): getResistanceInfo granted/source API —
// who-granted attribution (Race for resistances | Class for immunities | Unknown; #2051 fixed
// resolveGrantedSources to run the race resistance extractor under the resistance category only, so the
// old 'Race, Class' join is now unreachable) and the exact { isGranted, source,
// isPreSelected } contract. Canonical extraction home is NOT here: race-side lives in
// resistancesValidationLimits.test.js, class-side in resistancesValidationImmunities.test.js — per #2049 the
// 2024 Aasimar/Dwarf extraction re-proofs were deleted here; only the attribution angle remains.
// Dead-code flag (#1916): getResistanceInfo has ZERO external consumers — useWizardResistances.js imports only
// validateResistances + getPreSelectedResistances. This file pins its API contract; source-side removal is
// queued for orchestrator decision.
// Disk anchors (verified): 5e Tiefling 'Hellish Resistance' / "You have resistance to fire damage." from
// public/data/races.json; 2024 Aasimar 'Celestial Resistance' / "You have Resistance to Necrotic damage and
// Radiant damage." verbatim from public/data/2024/races.json. Class immunity fixtures are SYNTHETIC — disk sweep
// proved zero real class features grant a valid damage immunity (Immunities lane header).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as dataLoader from '../ui/dataLoader.js';

vi.mock('../ui/dataLoader.js', () => ({
  loadWildMagicSurgeTable: vi.fn(async () => []),
  fetchClassData: vi.fn(),
  fetchRaceData: vi.fn(),
}));

import { getResistanceInfo } from './resistancesValidation.js';

// ── Fixtures (discriminating: race grants Fire resistance, class grants Cold immunity,
//    different damage types so any attribution or category mixup is observable) ──

const emptyRaceData = () => ({ name: 'Human', traits: [] });
const emptyClassData = () => ({ class_levels: [] });

const tieflingRaceData = () => ({
  name: 'Tiefling',
  traits: [{ name: 'Hellish Resistance', description: 'You have resistance to fire damage.' }],
});

// Synthetic: 5e base classes grant no damage immunities (Immunities-lane disk sweep).
const syntheticImmunityClass = (type) => ({
  class_levels: [
    { level: 1, features: [{ name: 'Synthetic Immunity', description: `You gain Immunity to ${type} damage.` }] },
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

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('getResistanceInfo granted/source attribution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      name: 'race-granted resistance → Race',
      raceData: tieflingRaceData(),
      classData: emptyClassData(),
      type: 'Fire',
      category: 'resistance',
      expected: { isGranted: true, source: 'Race', isPreSelected: true },
    },
    {
      name: 'class-granted immunity → Class',
      raceData: emptyRaceData(),
      classData: syntheticImmunityClass('Cold'),
      type: 'Cold',
      category: 'immunity',
      expected: { isGranted: true, source: 'Class', isPreSelected: true },
    },
    {
      name: 'resistance-only grant queried as immunity → Unknown (never granted, never misattributed)',
      raceData: tieflingRaceData(),
      classData: emptyClassData(),
      type: 'Fire',
      category: 'immunity',
      expected: { isGranted: false, source: 'Unknown', isPreSelected: false },
    },
    {
      name: 'immunity-only grant queried as resistance → Unknown (class grant never lands in resistance lane)',
      raceData: emptyRaceData(),
      classData: syntheticImmunityClass('Cold'),
      type: 'Cold',
      category: 'resistance',
      expected: { isGranted: false, source: 'Unknown', isPreSelected: false },
    },
    {
      name: 'type granted by neither source → Unknown',
      raceData: tieflingRaceData(),
      classData: syntheticImmunityClass('Cold'),
      type: 'Necrotic',
      category: 'resistance',
      expected: { isGranted: false, source: 'Unknown', isPreSelected: false },
    },
    {
      name: 'unresolved (null) race and class data → Unknown, no throw',
      raceData: null,
      classData: null,
      type: 'Fire',
      category: 'resistance',
      expected: { isGranted: false, source: 'Unknown', isPreSelected: false },
    },
  ])('$name', async ({ raceData, classData, type, category, expected }) => {
    mockData(raceData, classData);

    const result = await getResistanceInfo(
      type,
      category,
      baseArgs({ race: { name: raceData?.name || 'Human' }, class: { name: 'Fighter' } }),
    );

    expect(result).toEqual(expected);
  });

  it('never sources an immunity from the race resistance extractor — Race stays on the resistance lane only', async () => {
    // Fix re-pin (#2051): resolveGrantedSources previously ran the race *resistance*
    // extractor even for the immunity category, so a race resistance to the same type
    // a class immunizes against inflated the immunity attribution to 'Race, Class'.
    // Now the race branch runs under the resistance category only: the immunity row is
    // the pure Class output and the companion resistance row proves the race resistance
    // still lands in the RESISTANCE attribution (no coverage loss either direction).
    // The 'Race, Class' join is unreachable post-fix — race and class grant disjoint
    // categories in this module, so the join lane retires with the defect.
    mockData(tieflingRaceData(), syntheticImmunityClass('Fire'));
    const formData = baseArgs({ race: { name: 'Tiefling' }, class: { name: 'Fighter' } });

    const immunity = await getResistanceInfo('Fire', 'immunity', formData);
    expect(immunity).toEqual({ isGranted: true, source: 'Class', isPreSelected: true });

    const resistance = await getResistanceInfo('Fire', 'resistance', formData);
    expect(resistance).toEqual({ isGranted: true, source: 'Race', isPreSelected: true });
  });

  it('attributes 2024 grants to Race and routes the 2024 ruleset to dataLoader', async () => {
    // Attribution + routing angle only; 2024 extraction enumeration is pinned canonically in
    // resistancesValidationLimits.test.js (#2049). Trait strings verbatim from public/data/2024/races.json.
    mockData(
      {
        name: 'Aasimar',
        traits: [{ name: 'Celestial Resistance', description: 'You have Resistance to Necrotic damage and Radiant damage.' }],
      },
      emptyClassData(),
    );

    const result = await getResistanceInfo(
      'Necrotic',
      'resistance',
      baseArgs({ rules: '2024', race: { name: 'Aasimar' } }),
    );

    expect(result).toEqual({ isGranted: true, source: 'Race', isPreSelected: true });
    expect(dataLoader.fetchRaceData).toHaveBeenCalledWith('Aasimar', '2024');
  });
});
