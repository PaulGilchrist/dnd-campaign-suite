// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Zero-character empty-state card component contract (backlog UM 2026-11-20):
// the .ct-empty-state card always renders; the add-character door renders on
// EVERY client and wires onAddCharacter (owner ruling 2026-12-07 — no visitor
// branch, and the retired "ask the GM" hint never renders); the checklist door
// rides ONLY when the seed read carries `entities` (the exact gate
// FirstSessionChecklist keys its own visibility off) and wires onOpenChecklist;
// an entities-less seed or a failed read keeps the card plain. The component
// writes NOTHING itself. App-gate seams (card-owns-stage, wizard
// open/yield/return, seeded checklist App wiring, card-button→wizard
// end-to-end) live in src/App.empty-campaign-state.test.jsx and
// src/App.no-auto-wizard.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import EmptyCampaignState from './EmptyCampaignState.jsx';
import { loadStarterSeed } from '../../services/campaign/starterSeedService.js';

vi.mock('../../services/campaign/starterSeedService.js', () => ({
  loadStarterSeed: vi.fn(),
}));

const SEED = {
  seed: 42,
  entities: {
    settlement: 'Thornhollow',
    dungeonTitle: 'Crypt of X',
    quests: ['Starter — Into the Ruins'],
    encounters: ['Dungeon Wave 1'],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

async function renderEmptyState(props = {}) {
  const result = render(
    <EmptyCampaignState
      campaignName="qa-arena"
      onAddCharacter={vi.fn()}
      onOpenChecklist={vi.fn()}
      {...props}
    />,
  );
  await waitFor(() => expect(loadStarterSeed).toHaveBeenCalled());
  return result;
}

describe('EmptyCampaignState', () => {
  it('with no seed: renders the card with ONLY the add door, which wires onAddCharacter', async () => {
    loadStarterSeed.mockResolvedValue(null);
    const onAddCharacter = vi.fn();
    const { container } = await renderEmptyState({ onAddCharacter });

    expect(container.querySelector('.empty-campaign-state .ct-empty-state')).toBeInTheDocument();
    expect(screen.getByText(/no characters yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /starter checklist/ })).not.toBeInTheDocument();
    // The retired visitor face (backlog WW 2026-11-20) was hint text with zero
    // affordances; the add door is the affordance for everyone, so the
    // "ask the GM" hint never renders on any client.
    expect(screen.queryByText(/Ask the GM to add the first character/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add your first character/ }));
    expect(onAddCharacter).toHaveBeenCalledTimes(1);
  });

  it('a seeded campaign reads the seed by campaign name and shows BOTH doors, each wiring its callback', async () => {
    loadStarterSeed.mockResolvedValue(SEED);
    const onAddCharacter = vi.fn();
    const onOpenChecklist = vi.fn();
    await renderEmptyState({ campaignName: 'qa-starter', onAddCharacter, onOpenChecklist });
    await waitFor(() => expect(loadStarterSeed).toHaveBeenCalledWith('qa-starter'));

    // Seeding ADDS the checklist door — the add door stays (one door per
    // client on every seed state), and each door routes to its own callback.
    fireEvent.click(screen.getByRole('button', { name: /Add your first character/ }));
    expect(onAddCharacter).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Open the starter checklist/ }));
    expect(onOpenChecklist).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an entities-less seed document', () => Promise.resolve({ seed: 7 })],
    ['a failed seed read', () => Promise.reject(new Error('network down'))],
  ])('%s keeps the card plain: no checklist door, add door intact', async (_label, resolveSeed) => {
    loadStarterSeed.mockImplementation(resolveSeed);
    await renderEmptyState();

    expect(screen.queryByRole('button', { name: /starter checklist/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add your first character/ })).toBeInTheDocument();
  });
});
