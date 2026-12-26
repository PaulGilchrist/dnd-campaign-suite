// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Sidebar-level toolbelt wiring (learnability backlog Item 1): the stored
// hidden set drops a view's button for BOTH origins while every neighbour
// stands; the localhostOnly gate runs FIRST (a visitor sees zero GM views
// whatever the hidden set says, and no hidden set can un-hide one — 'quests'
// hidden yet the Quest Board neighbour remains); the "Sidebar" opener is
// GM-only, needs the save lane, is never hideable (hiding Admin must not lock
// a GM out) and opens the dialog in place, seeded from the stored set, saving
// nothing on open or untouched close. The default all-visible nav is pinned
// by Sidebar.test.jsx's render table; dialog internals (checkboxes, presets,
// debounce, kit close lanes) by ToolbeltSettings.test.jsx; the view/preset
// data contracts by src/services/ui/sidebarNav.test.js.
import { render, fireEvent, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Sidebar from './Sidebar.jsx';

function createProps(overrides = {}) {
  return {
    campaignName: 'test-campaign',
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
    onQuestsClick: vi.fn(),
    onQuestBoardClick: vi.fn(),
    onNPCsClick: vi.fn(),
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

// Every localhostOnly label of sidebarNav.js NAV_ITEMS + the Admin footer row —
// none may reach a visitor. Exact-name role queries keep 'Quests' and
// 'Quest Board' distinct (a nav text scan could not).
const GM_ONLY_LABELS = ['Drafts', 'Encounters', 'Factions', 'GM Screen', 'Notes', 'NPCs', 'Quests', 'Sessions', 'Settlements', 'Admin'];

describe('Sidebar toolbelt gating', () => {
  it('a hidden view drops its button for BOTH origins while its neighbours stand', () => {
    const hidden = { hiddenViews: ['initiative', 'music', 'mapsManager'] };

    const gm = render(<Sidebar {...createProps(hidden)} />);
    const gmNav = within(gm.container);
    for (const gone of ['Initiative', 'Music', 'Maps']) {
      expect(gmNav.queryByRole('button', { name: gone })).toBeNull();
    }
    // The gate drops exactly the hidden set — neighbours stand.
    for (const kept of ['Campaigns', 'Encounters', 'Log', 'Admin']) {
      expect(gmNav.getByRole('button', { name: kept })).toBeInTheDocument();
    }

    const visitor = render(<Sidebar {...createProps({ ...hidden, isLocalhost: false })} />);
    const visitorNav = within(visitor.container);
    // The Maps lane answers to "Map" on a visitor origin — it drops under that label too.
    expect(visitorNav.queryByRole('button', { name: 'Map' })).toBeNull();
    for (const kept of ['Campaigns', 'Inventory', 'Log', 'Chronicle', 'Quest Board']) {
      expect(visitorNav.getByRole('button', { name: kept })).toBeInTheDocument();
    }
  });

  it('a VISITOR sees zero GM views and no footer whatever the hidden set (localhostOnly precedence, hiding never un-hides)', () => {
    // A NON-empty hidden set exercises the gate: the other GM labels below are
    // un-hidden yet still absent, and the 'quests' entry must not swallow its
    // 'Quest Board' neighbour.
    const { container } = render(<Sidebar {...createProps({ isLocalhost: false, hiddenViews: ['quests'] })} />);
    const nav = within(container);
    for (const label of GM_ONLY_LABELS) {
      expect(nav.queryByRole('button', { name: label })).toBeNull();
    }
    // Positive control: the shared nav is intact for the visitor.
    for (const label of ['Initiative', 'Log', 'Quest Board']) {
      expect(nav.getByRole('button', { name: label })).toBeInTheDocument();
    }
    // The whole GM footer (Admin row + opener) never renders for a visitor.
    expect(container.querySelector('.sidebar-footer')).toBeNull();
  });

  it('the opener is never hideable, and opens the dialog in place seeded from the stored set — saving nothing on open or untouched close', () => {
    const onSave = vi.fn();
    // Even with Admin (and Music) hidden, the opener is the GM's only
    // surviving footer button — hiding must never lock a GM out of the settings.
    const { container } = render(<Sidebar {...createProps({ onSaveHiddenViews: onSave, hiddenViews: ['campaignRepair', 'music'] })} />);
    const opener = [...container.querySelectorAll('.sidebar-footer button')];
    expect(opener.map((b) => b.textContent.trim())).toEqual(['Sidebar']);

    fireEvent.click(opener[0]);
    expect(document.querySelector('.ct-modal')).toBeInTheDocument();
    // Sidebar forwards the stored set into the dialog: hidden Music starts unticked.
    expect(screen.getByLabelText(/^Music$/)).not.toBeChecked();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(document.querySelector('.ct-modal')).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('renders no opener when no save lane exists (read-only mount safety)', () => {
    const { container } = render(<Sidebar {...createProps()} />);
    const footer = container.querySelector('.sidebar-footer');
    expect(footer).not.toBeNull(); // Admin row still stands...
    expect(footer.textContent).not.toContain('Sidebar'); // ...without the opener
  });
});