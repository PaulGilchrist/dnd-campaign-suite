// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Campaign-type lane on the sidebar: an arena battle strips the campaign-only
// planning views out of the nav (fight sandbox) while keeping the in-combat
// surfaces, and the header chip names the type. Non-arena types keep the full
// nav; only types with a badge entry (starter) get a chip — standard shows none.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Sidebar from './Sidebar.jsx';

// Every arenaHidden entry of sidebarNav.js NAV_ITEMS — the planning views an
// arena battle must strip. Role-based exact-name queries keep 'Quests' and
// 'Quest Board' distinct (a nav text scan could not).
const ARENA_HIDDEN = ['Chronicle', 'Drafts', 'Factions', 'Inventory', 'Notes', 'Quest Board', 'Quests', 'Sessions', 'Settlements'];
// The surfaces an arena keeps — gmScreen is the deliberate in-combat lookup
// (party saves/status, not campaign planning); Rules/Help are openers and
// Admin the GM footer row.
const ARENA_KEPT = ['Encounters', 'GM Screen', 'Initiative', 'Log', 'Maps', 'Music', 'NPCs', 'Rules', 'Admin'];

function createProps(overrides = {}) {
  return {
    campaignName: 'Test Campaign',
    characters: [],
    activeCharacter: null,
    isLocalhost: true,
    onBackToCampaigns: vi.fn(),
    onAddCharacter: vi.fn(),
    onCharacterClick: vi.fn(),
    onEncounterClick: vi.fn(),
    onFactionsClick: vi.fn(),
    onGMScreenClick: vi.fn(),
    onInitiativeClick: vi.fn(),
    onMapsClick: vi.fn(),
    onMusicClick: vi.fn(),
    onNotesClick: vi.fn(),
    onNPCsClick: vi.fn(),
    onQuestsClick: vi.fn(),
    onQuestBoardClick: vi.fn(),
    onSessionsClick: vi.fn(),
    onInventoryClick: vi.fn(),
    onSettlementsClick: vi.fn(),
    onCampaignBuilderClick: vi.fn(),
    onChronicleClick: vi.fn(),
    onLogClick: vi.fn(),
    onHelpClick: vi.fn(),
    onRepairClick: vi.fn(),
    ...overrides,
  };
}

describe('Sidebar campaign-type gating', () => {
  it('arena strips campaign-only planning views, keeps the in-combat surfaces, and shows the Arena chip', () => {
    render(<Sidebar {...createProps({ campaignType: 'arena' })} />);
    for (const label of ARENA_HIDDEN) {
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
    }
    for (const label of ARENA_KEPT) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    // The chip label is unique to the arena badge entry, so the text pins the
    // variant the modifier class would otherwise have to.
    expect(screen.getByText('Arena Battle')).toBeInTheDocument();
  });

  it.each([
    ['starter', 'Starter Adventure'],
    ['standard', null],
  ])('non-arena (%s): keeps the full nav, chips only when the type has one', (campaignType, chipLabel) => {
    const { container } = render(<Sidebar {...createProps({ campaignType })} />);
    for (const label of ARENA_HIDDEN) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    if (chipLabel) {
      expect(screen.getByText(chipLabel)).toBeInTheDocument();
    } else {
      expect(container.querySelector('.sidebar-campaign-badge')).not.toBeInTheDocument();
    }
  });
});