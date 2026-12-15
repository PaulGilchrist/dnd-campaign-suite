// @maintained-by-ai 2026-11-28
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/automation/index.js', () => ({
  applyWeaponKindMastery: vi.fn(),
}));

import * as automation from '../../../services/automation/index.js';
import WeaponKindMasteryModal from './WeaponKindMasteryModal.jsx';
import { resetWeaponsCache } from './weapon-kind-mastery-cache.js';

// XSS posture of the sp-body result face (WeaponKindMasteryModal.jsx):
// payload.description is built by weaponKindMasteryHandler.applySelections (:46)
// from a hard-coded template interpolating checkbox-picked weapon names sourced
// from /data/equipment.json — plain text, no markup. The face renders it as JSX
// text (injection-audit Wave D2 #33, PLAIN-ESCAPE shape — migrated from the old
// "sanctioned trusted-content-from-disk HTML" dangerouslySetInnerHTML sink, the
// same weapon-mastery family as Wave C #23 / Wave D1 #26). The escaped-render
// regression below pins the contract: markup-bearing descriptions render
// LITERALLY, never as injected elements.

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

  it('applies the selection, shows the exact result copy in place of the selection UI, and Done closes', async () => {
    const onClose = vi.fn();
    renderWithWeapons({ onClose });
    await waitForWeapons();

    await selectAndApply();

    // The result copy renders as JSX text in the modal body (WeaponKindMasteryModal
    // result face — Wave D2 #33 PLAIN-ESCAPE) — pin the raw innerHTML of that exact
    // container, not just that the words appear somewhere in the document. A plain
    // string renders byte-identically through either shape, so this leg is
    // shape-agnostic; the markup census below is the discriminating pin.
    const body = document.querySelector('.sp-modal .sp-body');
    expect(body).not.toBeNull();
    expect(body.innerHTML).toBe(RESULT_DESCRIPTION);
    // selection UI is gone, replaced by Done
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D2 #33, injection-audit PLAIN-ESCAPE;
  // MIGRATED from the old fixture-markup pin that asserted <b> injection into
  // the result body as "live HTML"): the result face renders
  // result.payload.description as JSX text — a markup-laden description
  // (weapon names, rules-data face via weaponKindMasteryHandler.applySelections)
  // must render LITERALLY, never as injected elements. The old
  // dangerouslySetInnerHTML sink parsed description markup as raw HTML. Both
  // legs are mutant-discriminating against a sink regression: under the old sink
  // getByText(full literal copy) fails (text split across injected elements)
  // AND the element census bites independently.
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
    // Escaped bytes present, and NO element was injected into the body.
    const body = document.querySelector('.sp-modal .sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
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
