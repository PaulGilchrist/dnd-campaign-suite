// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Seam map — this file owns the OPEN-ROUTING seam of the Special Actions grid:
//   click a row → the clicked action flows through executeHandler BY IDENTITY
//   with campaign context → exactly one mounted modal, the one its modalName
//   dispatches to (MODAL_DISPATCH exact-match entries; the 'Savant' fuzzy
//   branch lives in modalOnClose.arcane; the CHOICE_MODAL_EVENTS window-event
//   bridge is the dedicated test below).
// Census scope: ONLY rows whose open-routing is not already pinned by a sibling
// close/confirm suite that clicks the row and mounts the modal (those suites
// subsume the open leg): signatureSpells → signatureSpellsPopup; spellMastery +
// EvocationSavant (fuzzy branch + school payload threading) → modalOnClose.arcane;
// weaponKindMastery + weaponMasteryChoice → modalOnClose.weapons; quiveringPalm /
// stepsOfTheFeyTaunt / hurlThroughHell / clairvoyantCombatant →
// modalOnClose.combat; elementalAffinity / wildMagicSurge → modalOnClose.elemental;
// elementalEpitome → elementalEffects; fiendishResilience → modalsInline.
// Do NOT re-add those rows here — the sibling suites are the strongest versions.
// Payload threading is pinned only where a mock echo DISCRIMINATES (echo text
// differs from the modal's own fallback): teleport ('Blink Steps' vs 'Teleport'),
// boon of energy (title 'Boon of Energy' vs the 'Energy Resistances' fallback).
// Name-equal echoes would be masked rows, so they are not asserted.
// Grid-lane result.logEntries flush (handleAutomationClick's logEntries branch,
// zero component coverage elsewhere): the absent leg rides every census case
// (addEntry untouched); the present leg — campaign tagging + entry identity —
// is the dedicated test below. modalsInline only pins confirm-path addEntry
// writes, not this branch.
// Not duplicated here:
//   cannotAct gate at the top of handleAutomationClick →
//   CharSpecialActions.modalOnClose.combat.test.jsx ("does not open any combat
//   modal when cannotAct is true") — the same shared assertCanAct lane, so this
//   file keeps only the no-automation inertness case.
//   Close/dismiss + inertness  → CharSpecialActions.modalOnClose.{arcane,combat,elemental,weapons}.test.jsx
//   Popup / null / undefined result handling → CharSpecialActions.modalsInline.test.jsx
//   Popup fallback name → CharSpecialActions.automationClickHandlers.test.jsx
//   Inline-modal hosts (portent, celestial, lineage, performance targets) →
//   CharSpecialActions.modalsInline.test.jsx; twinkling →
//   twinklingConstellations.test.jsx; use-magic-device → useMagicDevice.test.jsx.
// Mocks come from the shared CharSpecialActions.modalMocks.jsx family module.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { addEntry } from '../../services/ui/logService.js';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';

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
};

// CharSpecialActions renders each clickable row label as `<b>Name:</b>` (the
// colon is a separate text node, and some modals echo the bare name, so the
// tag-scoped matcher is the precise handle for the clickable row).
const rowLabel = (name) => (_content, element) =>
  element?.tagName === 'B' && element.textContent === `${name}:`;

const modalRoutingTests = [
  {
    name: 'TeleportModal',
    modalName: 'teleport',
    actionName: 'Blink Steps',
    automation: { type: 'teleport' },
    payload: { action: { name: 'Blink Steps' }, playerStats: basePlayerStats, campaignName: 'test' },
    testId: 'teleport-modal',
    // Discriminating echo: the mock's fallback text is 'Teleport'.
    echo: 'Blink Steps',
  },
  {
    name: 'ResourcePoolModal',
    modalName: 'resourcePool',
    actionName: 'Resource Pool',
    automation: { type: 'resource_pool' },
    payload: { automation: { type: 'resource_pool' } },
    testId: 'resource-pool-modal',
  },
  {
    name: 'NaturalRecoveryModal',
    modalName: 'naturalRecovery',
    actionName: 'Natural Recovery',
    automation: { type: 'natural_recovery' },
    payload: {},
    testId: 'natural-recovery-modal',
  },
  {
    name: 'CircleOfTheLandSpellsModal',
    modalName: 'circleOfTheLandSpells',
    actionName: 'Circle of the Land',
    automation: { type: 'circle_of_the_land' },
    payload: {},
    testId: 'circle-of-the-land-modal',
  },
  {
    name: 'MultiResistanceSelectionModal',
    modalName: 'boonOfEnergyResistance',
    actionName: 'Boon of Energy',
    automation: { type: 'boon_of_energy_resistance' },
    payload: { action: { name: 'Boon of Energy' }, damageTypes: ['Fire', 'Cold', 'Lightning'], existingTypes: [], maxSelections: 2, playerStats: basePlayerStats, campaignName: 'test' },
    testId: 'multi-resistance-modal',
    // Discriminating echo: the host block derives the title from payload.action
    // with an 'Energy Resistances' fallback (CharSpecialActionsModals.jsx).
    echo: 'Boon of Energy',
  },
  {
    name: 'FiendishLegacyModal',
    modalName: 'fiendishLegacy',
    actionName: 'Fiendish Legacy',
    automation: { type: 'fiendish_legacy' },
    payload: { action: { name: 'Fiendish Legacy' }, playerStats: basePlayerStats, campaignName: 'test' },
    testId: 'fiendish-legacy-modal',
  },
];

const assertNoModalMounted = () => {
  for (const { testId } of modalRoutingTests) {
    expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
  }
};

describe('CharSpecialActions - modal open routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockRuntimeStore).forEach(key => delete mockRuntimeStore[key]);
  });

  it.each(modalRoutingTests)(
    'clicking the $actionName row runs the automation and mounts only $name',
    async ({ actionName, automation, modalName, payload, testId, echo }) => {
      executeHandler.mockResolvedValue({ type: 'modal', modalName, payload });

      const specialAction = { name: actionName, description: `${actionName} description.`, automation };
      const playerStats = { ...basePlayerStats, specialActions: [specialAction] };
      render(<CharSpecialActions playerStats={playerStats} campaignName="test" />);
      fireEvent.click(screen.getByText(rowLabel(actionName)));

      // The exact modal its modalName dispatches to mounts...
      const modal = await screen.findByTestId(testId);

      // ...and the handler payload actually reached the modal (where a mock
      // echo discriminates against the modal's own fallback text).
      if (echo) {
        expect(within(modal).getByText(echo)).toBeInTheDocument();
      }

      // ...because THIS row's action object (the very array entry, uncloned)
      // was routed through the engine with the campaign context.
      expect(executeHandler).toHaveBeenCalledTimes(1);
      const [callAction, callStats, callCampaign, callMap, callCharacters] = executeHandler.mock.calls[0];
      expect(callAction).toBe(specialAction);
      expect(callStats).toBe(playerStats);
      expect(callCampaign).toBe('test');
      expect(callMap).toBeUndefined();
      expect(callCharacters).toBeUndefined();

      // A modal result without logEntries flushes nothing to the campaign log.
      expect(addEntry).not.toHaveBeenCalled();

      // Routing opened exactly one modal — no bleed into sibling modals.
      for (const other of modalRoutingTests) {
        if (other.testId !== testId) {
          expect(screen.queryByTestId(other.testId)).not.toBeInTheDocument();
        }
      }
    },
  );

  // MN-002: the grid lane flushes result.logEntries through the log service
  // (before the modal dispatch in handleAutomationClick). Entry objects pass
  // through untouched (identity), each tagged with the campaign; the modal leg
  // still mounts. Fixture entry shape mirrors real handler returns
  // (thirdEyeHandler.js).
  it('flushes a modal result logEntries through addEntry with the campaign, then still mounts the modal', async () => {
    const dieEntry = { type: 'automation', creatureName: 'TestCharacter', name: 'Blink Steps', description: 'Rolled 17 for Blink Steps.' };
    const spendEntry = { type: 'automation', creatureName: 'TestCharacter', name: 'Blink Steps', description: 'Blink Steps charge spent.' };
    executeHandler.mockResolvedValue({
      type: 'modal',
      modalName: 'teleport',
      payload: { action: { name: 'Blink Steps' }, playerStats: basePlayerStats, campaignName: 'test' },
      logEntries: [dieEntry, spendEntry],
    });

    const playerStats = {
      ...basePlayerStats,
      specialActions: [{ name: 'Blink Steps', description: 'Blink Steps description.', automation: { type: 'teleport' } }],
    };
    render(<CharSpecialActions playerStats={playerStats} campaignName="test" />);
    fireEvent.click(screen.getByText(rowLabel('Blink Steps')));

    await screen.findByTestId('teleport-modal');
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(addEntry.mock.calls[0]).toEqual(['test', dieEntry]);
    expect(addEntry.mock.calls[0][1]).toBe(dieEntry);
    expect(addEntry.mock.calls[1][1]).toBe(spendEntry);
  });

  // bug-power-of-the-wilds-row-inert-no-producer EMIT pin: the lv14 Power of
  // the Wilds row lives in this grid (casting_time 'passive'), so its
  // combat_stance chooser must bridge out via the window event the CharActions
  // tree listens on. Pre-fix, modalName 'combatStance' matched neither
  // MODAL_DISPATCH nor CHOICE_MODAL_EVENTS — the result fell through
  // dispatchModalResult and the click produced zero observable delta.
  it('bridges a combatStance modal result out as the combat-stance-modal-show window event', async () => {
    const payload = { action: { name: 'Power of the Wilds' }, playerStats: basePlayerStats, campaignName: 'test' };
    executeHandler.mockResolvedValue({ type: 'modal', modalName: 'combatStance', payload });
    const listener = vi.fn();
    window.addEventListener('combat-stance-modal-show', listener);

    try {
      const playerStats = {
        ...basePlayerStats,
        specialActions: [{
          name: 'Power of the Wilds',
          description: 'Falcon, Lion, or Ram while raging.',
          automation: { type: 'combat_stance', effect: 'power_of_wilds_option', options: [{ name: 'Falcon' }, { name: 'Lion' }, { name: 'Ram' }] },
        }],
      };
      render(<CharSpecialActions playerStats={playerStats} campaignName="test" />);
      fireEvent.click(screen.getByText(rowLabel('Power of the Wilds')));

      await waitFor(() => {
        expect(listener).toHaveBeenCalledTimes(1);
      });
      expect(listener.mock.calls[0][0].detail).toBe(payload);
      // The grid itself mounts no modal — the chooser lives in the CharActions
      // tree: witness every census testId stays absent.
      assertNoModalMounted();
    } finally {
      window.removeEventListener('combat-stance-modal-show', listener);
    }
  });

  // Row-filter inertness pin (isClickable at the grid render): a special action
  // with NO automation renders its label WITHOUT an onClick, so the click never
  // reaches handleAutomationClick — zero dispatch, zero log flush, zero modal.
  // (If the row filter ever regressed to clickable, the mocked executeHandler
  // would fire and this test fails.) The cannotAct gate INSIDE
  // handleAutomationClick is a different mechanism and is pinned by
  // modalOnClose.combat.test.jsx — not re-pinned here.
  it('does not run the automation when the action declares none (row renders inert)', () => {
    executeHandler.mockResolvedValue({ type: 'popup', payload: { name: 'Should not fire' } });

    const action = { name: 'Plain Action', description: 'No automation here.' };
    const playerStats = { ...basePlayerStats, specialActions: [action] };
    render(<CharSpecialActions playerStats={playerStats} campaignName="test" />);
    fireEvent.click(screen.getByText(rowLabel(action.name)));

    expect(executeHandler).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    assertNoModalMounted();
  });
});
