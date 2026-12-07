// @maintained-by-ai 2026-11-26
// Zero-character empty-state card component contract (backlog UM 2026-11-20):
// the .ct-empty-state markup always renders; the wizard-opening affordance
// renders for EVERY client (owner ruling 2026-12-07 — a campaign's first
// character is normally its own player writing it, so there is no visitor
// branch and no "ask the GM" hint any more); the starter-checklist affordance
// rides ONLY when the seed read carries `entities` (the exact gate
// FirstSessionChecklist keys its own visibility off). Both buttons are pure
// wiring — the component writes NOTHING itself. App-gate seams
// (card-owns-stage, wizard open/yield/return, seeded checklist App wiring)
// live in src/App.empty-campaign-state.test.jsx and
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
  it('with no seed: renders the .ct-empty-state card with the add-character affordance and no checklist button', async () => {
    loadStarterSeed.mockResolvedValue(null);
    const { container } = await renderEmptyState();

    expect(container.querySelector('.empty-campaign-state .ct-empty-state')).toBeInTheDocument();
    expect(screen.getByText(/no characters yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add your first character/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /starter checklist/ })).not.toBeInTheDocument();
    // The card carries no origin branch any more: the add door is the
    // affordance for everyone, so the retired "ask the GM" hint never renders.
    expect(screen.queryByText(/Ask the GM to add the first character/)).not.toBeInTheDocument();
  });

  it('pressing "Add your first character" opens the creation wizard lane (onAddCharacter)', async () => {
    loadStarterSeed.mockResolvedValue(null);
    const onAddCharacter = vi.fn();
    await renderEmptyState({ onAddCharacter });

    fireEvent.click(screen.getByRole('button', { name: /Add your first character/ }));
    expect(onAddCharacter).toHaveBeenCalledTimes(1);
  });

  it('a seeded starter campaign reads the seed by campaign name and the checklist button activates onOpenChecklist', async () => {
    loadStarterSeed.mockResolvedValue(SEED);
    const onOpenChecklist = vi.fn();
    await renderEmptyState({ campaignName: 'qa-starter', onOpenChecklist });
    await waitFor(() => expect(loadStarterSeed).toHaveBeenCalledWith('qa-starter'));

    fireEvent.click(screen.getByRole('button', { name: /Open the starter checklist/ }));
    expect(onOpenChecklist).toHaveBeenCalledTimes(1);
  });

  it('a player tab gets the SAME card as the GM: the add door opens the wizard, no "ask the GM" hint (owner ruling 2026-12-07)', async () => {
    loadStarterSeed.mockResolvedValue(null);
    const { unmount } = await renderEmptyState();

    expect(screen.getByText(/no characters yet/)).toBeInTheDocument();
    // The retired visitor face was hint text with ZERO affordances (backlog WW
    // 2026-11-20) because creating was GM-only. A player now creates their own
    // first character, so the card has one door on every device.
    expect(screen.queryByText(/Ask the GM to add the first character/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add your first character/ })).toBeInTheDocument();
    unmount();

    // A seeded campaign adds the checklist door alongside it, origin-neutral.
    loadStarterSeed.mockResolvedValue(SEED);
    await renderEmptyState({ campaignName: 'qa-starter' });
    await waitFor(() => expect(loadStarterSeed).toHaveBeenCalledWith('qa-starter'));

    expect(screen.getByRole('button', { name: /Open the starter checklist/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add your first character/ })).toBeInTheDocument();
    expect(screen.queryByText(/Ask the GM to add the first character/)).not.toBeInTheDocument();
  });

  it('a seed document without entities (or a failed read) keeps the card plain', async () => {
    loadStarterSeed.mockResolvedValue({ seed: 7 });
    const { unmount } = await renderEmptyState();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /starter checklist/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /Add your first character/ })).toBeInTheDocument();
    unmount();

    loadStarterSeed.mockRejectedValue(new Error('network down'));
    await renderEmptyState();
    await waitFor(() => expect(loadStarterSeed).toHaveBeenCalledWith('qa-arena'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /starter checklist/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /Add your first character/ })).toBeInTheDocument();
  });
});
