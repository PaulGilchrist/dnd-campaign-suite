// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
// Background-default lane for WizardStepAbilities (2024 3-point pool): the
// seeded default is +2 on the top-ranked background ability, +1 on the
// second, +0 on the third — ranked by abilityAdvice.js, the same source the
// advice note uses — and the note wording matches that face. Overrides to
// the flat +1/+1/+1 alternative validate clean; over-assignment to 4 still
// honestly prints the max-3 warning. The unchanged 5e face (no background
// panel, no background note) is pinned here too. Generic/point-buy lanes
// stay pinned in WizardStepAbilities.test / .point-buy.test.
// Fixtures mirror disk canon: the 2024 Acolyte (Intelligence, Wisdom,
// Charisma) and Wizard priority Intelligence → Wisdom → Constitution → …

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WizardStepAbilities from './WizardStepAbilities.jsx';

const mockAbilityScores = [
  { full_name: 'Strength' },
  { full_name: 'Dexterity' },
  { full_name: 'Constitution' },
  { full_name: 'Intelligence' },
  { full_name: 'Wisdom' },
  { full_name: 'Charisma' },
];

const mockBackgrounds2024 = [
  { index: 'acolyte', name: 'Acolyte', ability_scores: 'Intelligence, Wisdom, Charisma' },
];

function rulesValidationFor(rules) {
  const pointBuy = {
    total_points: 27,
    costs: { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 },
  };
  return { [rules]: { point_buy: pointBuy } };
}

global.fetch = vi.fn();

vi.mock('../../services/character/featBuffService.js', () => ({
  computeAllFeatBuffs: vi.fn(() => ({ abilityScoreIncreases: [] })),
}));

vi.mock('../../services/character/raceBuffService.js', () => ({
  computeRaceBuffs: vi.fn(() => ({ abilityScoreIncreases: [] })),
}));

function sixAbilities() {
  return Array.from({ length: 6 }, () => ({
    baseScore: '8',
    featIncrease: '0',
    miscIncrease: '0',
    backgroundIncrease: '0',
  }));
}

function createProps(formDataOverrides = {}) {
  return {
    formData: {
      rules: '2024',
      background: 'Acolyte',
      class: { name: 'Wizard' },
      abilities: sixAbilities(),
      ...formDataOverrides,
    },
    errors: {},
    onAbilityBaseScoreChange: vi.fn(),
    onAbilityMiscIncreaseChange: vi.fn(),
    onBackgroundIncreaseChange: vi.fn(),
    allFeats: [],
    featAbilityChoices: [],
    featAbilityAssignments: {},
    onFeatAbilityChoiceChange: vi.fn(),
    onFeatAbilityModeChange: vi.fn(),
    racesData: [{ name: 'Human' }],
  };
}

function setupFetchMock(rules) {
  global.fetch.mockImplementation((url) => {
    let data = [];
    if (url.includes('ability-scores.json')) data = mockAbilityScores;
    else if (url.includes('rules-validation.json')) data = rulesValidationFor(rules);
    else if (url.includes('backgrounds.json')) data = mockBackgrounds2024;
    return Promise.resolve({
      ok: true,
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve(data),
    });
  });
}

// Local lane (no backgroundAbilityChoices prop): the step fetches the
// background itself and seeds the default — this is where the in-step
// validation warnings live.
async function renderLocal(props) {
  render(<WizardStepAbilities stepNumber={9} {...props} />);
  await waitFor(() => {
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(6);
  });
}

function selectFor(abilityName) {
  return screen.getByText(`${abilityName}:`).closest('.bg-ability-assignment').querySelector('select');
}

async function renderAcolyteWizard() {
  const props = createProps();
  setupFetchMock('2024');
  await renderLocal(props);
  await waitFor(() => {
    expect(selectFor('Intelligence')).toHaveValue('2');
  });
  return props;
}

describe('WizardStepAbilities background default seeding (2024)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('seeds +2 on the top-ranked background ability, +1 on the second, +0 on the third', async () => {
    await renderAcolyteWizard();

    // Acolyte lists Intelligence, Wisdom, Charisma; Wizard priority puts
    // Intelligence first, Wisdom second, Charisma last of the three.
    expect(selectFor('Intelligence')).toHaveValue('2');
    expect(selectFor('Wisdom')).toHaveValue('1');
    expect(selectFor('Charisma')).toHaveValue('0');
  });

  it('mounts the ranked default with no in-lane validation warning (total is exactly 3)', async () => {
    await renderAcolyteWizard();

    expect(document.querySelectorAll('.bg-ability-warning')).toHaveLength(0);
    expect(screen.queryByText(/must assign at least 3 points/)).toBeNull();
    expect(screen.queryByText(/maximum is 3/)).toBeNull();
  });

  it('advice note is rule-accurate under the 3-point pool and matches the seeded default', async () => {
    await renderAcolyteWizard();

    expect(screen.getByText(
      'Background: put the +2 on Intelligence (the most useful of your three background abilities) and +1 on Wisdom; or add +1 to all three instead.'
    )).toBeInTheDocument();
  });

  it('stays fully overridable: +1/+1/+1 (the legal alternative) validates clean', async () => {
    await renderAcolyteWizard();

    fireEvent.change(selectFor('Intelligence'), { target: { value: '1' } });
    fireEvent.change(selectFor('Charisma'), { target: { value: '1' } });

    await waitFor(() => {
      expect(selectFor('Intelligence')).toHaveValue('1');
      expect(selectFor('Wisdom')).toHaveValue('1');
      expect(selectFor('Charisma')).toHaveValue('1');
    });
    await waitFor(() => {
      expect(document.querySelectorAll('.bg-ability-warning')).toHaveLength(0);
    });
  });

  it('over-assigning to 4 points still honestly triggers the maximum-is-3 warning', async () => {
    await renderAcolyteWizard();

    // Ranked default is 2/1/0; raising Charisma to +1 lands on 4 total.
    fireEvent.change(selectFor('Charisma'), { target: { value: '1' } });

    await waitFor(() => {
      expect(screen.getByText(/You have assigned 4 points to background abilities\. The maximum is 3/)).toBeInTheDocument();
    });
  });

  it('unknown class keeps the flat +1/+1/+1 default and prints no background note', async () => {
    setupFetchMock('2024');
    await renderLocal(createProps({ class: undefined }));
    await waitFor(() => {
      expect(selectFor('Intelligence')).toHaveValue('1');
    });

    expect(selectFor('Wisdom')).toHaveValue('1');
    expect(selectFor('Charisma')).toHaveValue('1');
    expect(screen.queryByText(/Background: put the \+2/)).toBeNull();
    expect(document.querySelectorAll('.bg-ability-warning')).toHaveLength(0);
  });

  it('5e: renders no background panel, no background note, and no background selects', async () => {
    setupFetchMock('5e');
    await renderLocal(createProps({ rules: '5e' }));

    expect(screen.queryByText(/Background Ability Scores/)).not.toBeInTheDocument();
    expect(document.querySelectorAll('.bg-ability-select')).toHaveLength(0);
    expect(screen.queryByText(/Background: put the \+2/)).toBeNull();
    // The shared class-priority summary is the unchanged 5e advice face.
    expect(screen.getByText(/Recommended for your Wizard/)).toBeInTheDocument();
  });
});
