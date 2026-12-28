// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 18:33:24
// CharSpecialActions gnomish-lineage sheet seam (lane #69): clicking the
// "Gnomish Lineage:" row dispatches executeHandler, opens the REAL
// GnomishLineageModal with all lineage options from the dispatched payload,
// confirms through the REAL confirmGnomishLineage over the in-memory runtime
// store (the ONE live _gnomishLineageSelection key + confirmation popup —
// S305 FACE 3 retired the grant-key stamps; the grants read the disk option
// via spellCalc2024), and Cancel closes without side effects.
// Owned elsewhere (do not re-pin here):
// - gnomishLineageHandler.test.js — handle() routing incl. the already-selected
//   popup, disk-resolve confirm pins, loud refusals, invalid-input guards.
// - useCharActionsAutomation.test.class-feature-modals.js — modal-state setter.
// - Generic executeHandler popup rendering over the sheet:
//   CharSpecialActions.useMagicDevice.test.jsx.
// - Mocks come from the shared CharSpecialActions.modalMocks.jsx family module;
//   GnomishLineageModal.jsx stays REAL on purpose. Its automationService
//   interactive list lacks gnomish_lineage, so the membership is extended per-test.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
// Shared family mocks must load BEFORE the component so its imports are mocked.
import './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { isInteractiveAutomation } from '../../services/combat/automation/automationService.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';

let capturedPopup = null;

// Mirrors the 2024 Gnomish Lineage special-action row: two lineages (the Deep
// Gnome option was struck from disk 2026-12-14, owner ruling B — and from the
// handler roster by S305 FACE 3; legacy selections stay honored by the
// race-rules/2024.js Darkvision lane), one chooser modal. Option shape mirrors
// the disk (S293-corrected + the S305 FACE 1 cantrips array). The confirm data
// (spellcastingAbility) is disk-sourced through the REAL handler's disk-resolve.
const GNOME_OPTIONS = [
  {
    name: 'Forest Gnome',
    description: 'Hide behind larger creatures + Minor Illusion cantrip.',
    spellcastingAbility: 'INT',
    cantrips: ['Minor Illusion'],
    level1Spell: 'Speak with Animals',
    level1SpellFreeCast: { uses: 'proficiency_bonus', recharge: 'long_rest' },
  },
  {
    name: 'Rock Gnome',
    description: "Move through larger creatures' space + Mending and Prestidigitation cantrips.",
    spellcastingAbility: 'INT',
    cantrips: ['Mending', 'Prestidigitation'],
  },
];

const lineageRow = {
  name: 'Gnomish Lineage',
  description: 'Choose your gnomish lineage.',
  automation: {
    type: 'gnomish_lineage',
    options: GNOME_OPTIONS,
  },
};

const basePlayerStats = {
  name: 'TestCharacter',
  specialActions: [],
  class: {
    fightingStyles: [],
  },
  actions: [],
  bonusActions: [],
  reactions: [],
  characterAdvancement: [],
  proficiency: 2,
  // S305 FACE 3: the REAL confirmGnomishLineage disk-resolves the chosen name
  // against the character's collected automation row (the collector routes the
  // disk trait's automation here).
  automation: {
    specialActions: [{ type: 'gnomish_lineage', name: 'Gnomish Lineage', options: GNOME_OPTIONS }],
  },
};

function renderSheet() {
  render(
    <CharSpecialActions
      playerStats={{ ...basePlayerStats, specialActions: [lineageRow] }}
      campaignName="test"
    />
  );
}

function modalResult() {
  return {
    type: 'modal',
    modalName: 'gnomishLineage',
    payload: { action: lineageRow, playerStats: basePlayerStats, campaignName: 'test' },
  };
}

describe('CharSpecialActions - Gnomish Lineage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedPopup = null;
    Object.keys(mockRuntimeStore).forEach(k => delete mockRuntimeStore[k]);
    // Capture popup writes (shared modalMocks default is an inert vi.fn setter).
    vi.mocked(useDiceRollPopup).mockReturnValue({
      setPopupHtml: (html) => { capturedPopup = html; },
    });
    // Extend the shared mocked interactive list with this lane's real
    // INTERACTIVE_HANDLER_TYPES membership (automationService.js:52 has gnomish_lineage).
    vi.mocked(isInteractiveAutomation).mockImplementation((action) => action?.automation?.type === 'gnomish_lineage');
  });

  it('clicking the row opens the lineage chooser with the post-strike option set (no Deep Gnome), and confirming Forest Gnome writes the selection and shows the confirmation popup', async () => {
    executeHandler.mockResolvedValue(modalResult());

    renderSheet();

    // Interactive rows render clickable and dispatch through executeHandler.
    expect(screen.getByText('Gnomish Lineage:').className).toBe('clickable');
    fireEvent.click(screen.getByText('Gnomish Lineage:'));

    await waitFor(() => {
      expect(executeHandler).toHaveBeenCalledWith(lineageRow, expect.objectContaining({ name: 'TestCharacter' }), 'test', undefined, undefined);
    });

    // The real modal renders every lineage option from the dispatched payload —
    // and the struck Deep Gnome option is absent (owner ruling B, 2026-12-14).
    expect(screen.getByRole('button', { name: 'Forest Gnome' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rock Gnome' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deep Gnome' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Forest Gnome' }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Rock Gnome' })).not.toBeInTheDocument();
      // Popup composed by the REAL handler over the sheet seam — the ability
      // clause maps the disk short name through the canonical mapper.
      expect(capturedPopup).toContain('Selected Forest Gnome lineage');
      expect(capturedPopup).toContain('Spellcasting ability: Intelligence');
      // S305 FACE 3: the ONE live runtime key lands in the store via the real
      // confirmGnomishLineage; the retired grant keys stay honestly absent
      // (the grants read the disk option via spellCalc2024).
      expect(mockRuntimeStore['_gnomishLineageSelection']).toBe('Forest Gnome');
      expect(mockRuntimeStore['_gnomishLineageAbility']).toBeUndefined();
      expect(mockRuntimeStore['_gnomishLineageCantrip']).toBeUndefined();
      expect(mockRuntimeStore['_gnomishLineageLevel3']).toBeUndefined();
      expect(mockRuntimeStore['_gnomishLineageLevel5']).toBeUndefined();
    });
  });

  it('cancel closes the chooser without writing any lineage state', async () => {
    executeHandler.mockResolvedValue(modalResult());

    renderSheet();
    fireEvent.click(screen.getByText('Gnomish Lineage:'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Rock Gnome' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Rock Gnome' })).not.toBeInTheDocument();
    });
    expect(capturedPopup).toBeNull();
    expect(mockRuntimeStore['_gnomishLineageSelection']).toBeUndefined();
    expect(mockRuntimeStore['_gnomishLineageAbility']).toBeUndefined();
  });
});