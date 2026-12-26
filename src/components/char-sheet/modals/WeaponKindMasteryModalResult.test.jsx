// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/automation/index.js', () => ({
  applyWeaponKindMastery: vi.fn(),
}));

import * as automation from '../../../services/automation/index.js';
import WeaponKindMasteryModal from './WeaponKindMasteryModal.jsx';
import { resetWeaponsCache } from './weapon-kind-mastery-cache.js';

// XSS posture of the sp-body result face (WeaponKindMasteryModal.jsx): the face
// renders result.payload.description as JSX text, never via
// dangerouslySetInnerHTML (injection-audit Wave D2 #33, PLAIN-ESCAPE shape).
// The escaped-render regression below pins the contract: a markup-bearing
// description renders LITERALLY, with zero element injection.

const mockPlayerStats = {
  name: 'Fighter1',
  level: 5,
  class: {
    class_levels: [
      { level: 1, weapon_mastery: 2 },
      { level: 5, weapon_mastery: 3 },
    ],
  },
};
const mockCampaignName = 'test-campaign';

const mockWeapons = [
  { name: 'Battleaxe', equipment_category: 'Weapon', weapon_category: 'Martial', weapon_range: 'Melee', mastery: 'Topple' },
  { name: 'Blowgun', equipment_category: 'Weapon', weapon_category: 'Martial', weapon_range: 'Ranged', mastery: 'Sap' },
  { name: 'Club', equipment_category: 'Weapon', weapon_category: 'Simple', weapon_range: 'Melee', mastery: 'Slow' },
  { name: 'Longbow', equipment_category: 'Weapon', weapon_category: 'Martial', weapon_range: 'Ranged', mastery: 'Vex' },
  { name: 'Shortsword', equipment_category: 'Weapon', weapon_category: 'Martial', weapon_range: 'Melee', mastery: 'Vex' },
];

// Exact copy produced by weaponKindMasteryHandler.applySelections
const RESULT_DESCRIPTION = 'Weapon kinds set to: Battleaxe, Club. Mastery properties will be available when attacking with these weapons.';

function renderWithWeapons(overrides) {
  globalThis.fetch = vi.fn().mockResolvedValue({
    json: () => Promise.resolve(mockWeapons),
  });
  return render(<WeaponKindMasteryModal
    action={undefined}
    playerStats={mockPlayerStats}
    campaignName={mockCampaignName}
    onClose={vi.fn()}
    {...(overrides || {})}
  />);
}

async function waitForWeapons() {
  await waitFor(() => screen.getByRole('checkbox', { name: /Battleaxe/ }));
}

async function selectAndApply() {
  fireEvent.click(screen.getByRole('checkbox', { name: /Battleaxe/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Club/ }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  });
  await waitFor(() => screen.getByRole('button', { name: 'Done' }));
}

describe('WeaponKindMasteryModal — result state', () => {

  beforeEach(() => {
    vi.clearAllMocks();
    resetWeaponsCache();
    automation.applyWeaponKindMastery.mockResolvedValue({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Weapon Mastery',
        description: RESULT_DESCRIPTION,
      },
    });
  });

  it('applies the selection once, shows the exact result copy in place of the selection UI, and Done closes', async () => {
    const onClose = vi.fn();
    renderWithWeapons({ onClose });
    await waitForWeapons();

    await selectAndApply();

    expect(automation.applyWeaponKindMastery).toHaveBeenCalledTimes(1);
    // User-visible contract: the handler's exact copy replaces the chooser in the
    // modal body. The markup-injection regression below is the discriminating pin
    // for the PLAIN-ESCAPE render shape (Wave D2 #33).
    expect(screen.getByText(RESULT_DESCRIPTION)).toBeInTheDocument();
    // selection UI is gone, replaced by Done
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Escaped-render regression (Wave D2 #33, injection-audit PLAIN-ESCAPE; migrated
  // from the old fixture-markup pin that asserted <b> injection as "live HTML"):
  // the result face renders result.payload.description as JSX text, so a
  // markup-laden description must render LITERALLY, never as injected elements.
  // Under a dangerouslySetInnerHTML-sink regression, getByText(full literal copy)
  // fails (text split across injected elements) AND the single-text-node census
  // bites independently for ANY injected tag.
  it('renders markup in the result description as literal escaped text, zero element injection', async () => {
    const hostile = 'Weapon kinds set to: <b>Battleaxe, Club</b>. <img src=x> Mastery properties will be available when attacking with these weapons.';
    automation.applyWeaponKindMastery.mockResolvedValue({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Weapon Mastery',
        description: hostile,
      },
    });
    renderWithWeapons();
    await waitForWeapons();

    await selectAndApply();

    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Zero element injection — any tag, not just a fixed list.
    const body = document.querySelector('.sp-modal .sp-body');
    expect(body.childNodes).toHaveLength(1);
    expect(body.firstChild.nodeType).toBe(Node.TEXT_NODE);
    expect(body.firstChild.textContent).toBe(hostile);
  });

  it('closes without applying when Skip is clicked, even with a selection made', async () => {
    const onClose = vi.fn();
    renderWithWeapons({ onClose });
    await waitForWeapons();

    fireEvent.click(screen.getByRole('checkbox', { name: /Battleaxe/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(automation.applyWeaponKindMastery).not.toHaveBeenCalled();
  });

});
