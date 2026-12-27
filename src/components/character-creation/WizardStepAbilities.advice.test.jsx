// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:07:00
// WizardStepAbilities advice lane: the class-priority summary, the per-card
// Maximize / Least-useful badges, the 5e race-ASI interaction notes and the
// 2024 background +2 recommendation. Advisory chrome only — the point-buy and
// validation lanes stay pinned in WizardStepAbilities.test / .point-buy.test.
// Fixture mirrors disk canon: public/data/ability-scores.json order and the
// 2024 Acolyte background (Intelligence, Wisdom, Charisma).

import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WizardStepAbilities from './WizardStepAbilities.jsx';

const { computeRaceBuffsMock } = vi.hoisted(() => ({ computeRaceBuffsMock: vi.fn() }));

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
  computeRaceBuffs: computeRaceBuffsMock,
}));

function sixAbilities() {
  return Array.from({ length: 6 }, () => ({
    baseScore: '8',
    featIncrease: '0',
    miscIncrease: '0',
    backgroundIncrease: '0',
  }));
}

function createProps(overrides = {}) {
  const { formData: formDataOverrides, ...rest } = overrides;
  return {
    formData: {
      rules: '5e',
      class: { name: 'Wizard' },
      race: { name: 'Human', subrace: { name: '' } },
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
    ...rest,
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

async function renderWizard(props) {
  render(<WizardStepAbilities stepNumber={9} {...props} />);
  await waitFor(() => {
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(6);
  });
}

function cardFor(abilityName) {
  return screen.getByRole('heading', { level: 4, name: abilityName }).closest('.ability-score-card');
}

describe('WizardStepAbilities ability advice', () => {
  beforeEach(() => {
    computeRaceBuffsMock.mockReturnValue({ abilityScoreIncreases: [] });
  });

  it('renders the recommended-order summary and the maximize / least-useful badges', async () => {
    setupFetchMock('5e');
    await renderWizard(createProps());

    expect(screen.getByText(/Recommended for your Wizard/)).toBeInTheDocument();
    expect(screen.getByText('Intelligence → Wisdom → Constitution → Dexterity → Charisma → Strength')).toBeInTheDocument();
    expect(screen.getByText(/Intelligence powers spells and DC/)).toBeInTheDocument();

    expect(within(cardFor('Intelligence')).getByText('Maximize')).toBeInTheDocument();
    expect(within(cardFor('Wisdom')).getByText('Maximize')).toBeInTheDocument();
    expect(within(cardFor('Strength')).getByText('Least useful')).toBeInTheDocument();
    // Middle ranks carry no advice badge (they show in the summary order).
    expect(within(cardFor('Dexterity')).queryByText('Maximize')).toBeNull();
    expect(within(cardFor('Dexterity')).queryByText('Least useful')).toBeNull();
  });

  it('notes the 5e race ASI against the class priority: reinforces / least useful / silent on a middle rank', async () => {
    setupFetchMock('5e');
    computeRaceBuffsMock.mockReturnValue({ abilityScoreIncreases: [
      { name: 'Intelligence', amount: 2 },
      { name: 'Strength', amount: 2 },
      { name: 'Dexterity', amount: 2 },
    ] });
    await renderWizard(createProps());

    expect(screen.getByText(/Your race's \+2 Intelligence reinforces your priority/)).toBeInTheDocument();
    expect(screen.getByText(/Your race's \+2 Strength lands on your least useful score/)).toBeInTheDocument();
    // A middle-rank ASI carries no note at all.
    expect(screen.queryByText(/Your race's \+2 Dexterity/)).toBeNull();
  });

  it('2024: recommends the +2 background target (most useful of the three)', async () => {
    setupFetchMock('2024');
    await renderWizard(createProps({
      formData: { rules: '2024', background: 'Acolyte', race: { name: 'Human', subrace: { name: '' } } },
      backgroundAbilityChoices: ['Intelligence', 'Wisdom', 'Charisma'],
    }));

    // The +2 target is the most useful of the three (Intelligence) and the
    // +1 fallback names the second-ranked ability (Wisdom) — the note and
    // the bg-default seeding lane rank by the same helper.
    expect(screen.getByText(/put the \+2 on Intelligence/)).toBeInTheDocument();
    expect(screen.getByText(/\+1 on Wisdom/)).toBeInTheDocument();
  });

  it('renders no summary when no class is chosen yet', async () => {
    setupFetchMock('5e');
    await renderWizard(createProps({ formData: { class: undefined } }));

    expect(screen.queryByText(/Recommended for your/)).toBeNull();
  });
});
