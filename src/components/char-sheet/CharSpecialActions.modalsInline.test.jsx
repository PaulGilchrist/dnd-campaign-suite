// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// CharSpecialActions inline-modal-host lane: the mount/dismiss/confirm seams of the
// grid-hosted inline modals — what each feature-row click mounts (title, prompt,
// confirm label), what Skip/No/Cancel dismisses WITHOUT side effects, and which
// handler each Confirm routes its targets through (popup/log effects).
// Owned elsewhere (do not re-pin here):
// - Feature-choice prompts (defensive_tactics / hunter_prey / damage_bonus):
//   CharSpecialActions.featureChoice.test.jsx.
// - Aspect-of-the-Wilds open/confirm/cancel and buff stamping:
//   CharSpecialActions.handlers.test.jsx.
// - Bolstering Performance CONFIRM routing (confirmBolsteringPerformance args +
//   popup): CharSpecialActions.handlers.test.jsx (stronger: also pins the
//   popup's feature-name leg). This file keeps its OPEN copy + silent Skip.
// - Encouraging Song SKIP: this file's parameterized arm is the strongest
//   version (exact-reference args + popup name leg + no-runtime-write);
//   handlers.test.jsx's dedicated song-skip test is a consolidation candidate
//   (reported to the orchestrator, not edited from this file).
// - Crafting distribution accounting (per-target grants, stock caps, log wording):
//   CharSpecialActions.craftingHandlers.test.jsx. This file keeps the meal/treat
//   OPEN/Skip/zero-stock refusals (craftingHandlers' header hands those here).
// - executeHandler popup-result rendering (buildAutomationPopupHtml):
//   automationClickHandlers/useMagicDevice lanes — the modals.test.jsx header's
//   "Popup ... handling" citation names this file, but popup-RESULT rendering is
//   owned there; here only the null-result guard + confirm-path popups live.
// - Portent die-apply ERROR catch (rejected applyPortentChoice closes with
//   console.error only, no popup): CharSpecialActions.combatHandlers.test.jsx.
//   This file owns the apply-SUCCESS lane (full arg threading + uncloned
//   eventData + popup) and the Cancel dismiss.
// - Moonlight Step YES/NO lanes + confirmTeleport slotLevel args (this file's
//   YES arm pins the PAYLOAD's action threading — the latch file's payload
//   reuses the row action, so identity is ambiguous there); the same-tick
//   double-press latch: CharSpecialActions.moonlightStepSlotLatch.test.jsx.
// - Modal internals (arcane / elemental / combat / weapons onClose behaviour):
//   CharSpecialActions.modalOnClose.*.test.jsx.
// - Gnomish/elfish lineage chooser hosts: CharSpecialActions.gnomishLineage.test.jsx
//   (modals.test.jsx cites "lineage" to this file — stale; it lives there).
// - Mocks come from the shared CharSpecialActions.modalMocks.jsx family module.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
// Shared family mocks must load BEFORE the component so its imports are mocked.
import './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { addEntry } from '../../services/ui/logService.js';
import { confirmTeleport } from '../../services/automation/handlers/class-warlock/tempTeleportHandler.js';
import { applyPortentChoice } from '../../services/automation/handlers/class-wizard/portentHandler.js';
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js';
import { confirmEncouragingSong, skipEncouragingSong } from '../../services/automation/handlers/buffs/encouragingSongHandler.js';

let capturedPopup = null;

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

function createPlayerStats(overrides = {}) {
  return { ...basePlayerStats, ...overrides };
}

// Render the sheet and click the feature row (rows render "Name:").
function renderAndClickRow(name, playerStats, props = {}) {
  render(<CharSpecialActions playerStats={playerStats} campaignName="test" {...props} />);
  fireEvent.click(screen.getByText(`${name}:`));
}

describe('CharSpecialActions - Inline Modal Rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedPopup = null;
    Object.keys(mockRuntimeStore).forEach(k => delete mockRuntimeStore[k]);
    // Capture popup writes (shared modalMocks default is an inert vi.fn setter).
    vi.mocked(useDiceRollPopup).mockReturnValue({
      setPopupHtml: (html) => { capturedPopup = html; },
    });
  });

  describe('Moonlight Step slot fallback', () => {
    const moonlightCases = [
      { label: 'Yes consumes the slot through confirmTeleport and shows its popup', button: 'Yes, Consume Slot', consumes: true },
      { label: 'No dismisses the prompt without consuming a slot', button: 'No', consumes: false },
    ];

    it.each(moonlightCases)(
      '$label',
      async ({ button, consumes }) => {
        const playerStats = createPlayerStats({
          specialActions: [
            { name: 'Moonlight Step', description: 'Teleport using Moonlight Step.', automation: { type: 'teleport', effect: 'moonlight_step_teleport' } },
          ],
        });
        executeHandler.mockResolvedValue({
          type: 'modal',
          modalName: 'moonlightStepFallback',
          payload: {
            action: { name: 'Moonlight Step' },
            playerStats,
            campaignName: 'test',
            slotLevel: 3,
          },
        });
        renderAndClickRow('Moonlight Step', playerStats);

        // Exact prompt copy, incl. the payload-interpolated slotLevel.
        await waitFor(() => {
          expect(screen.getByText('No Moonlight Step uses remaining. Consume a level 3 spell slot to use Moonlight Step?')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: button }));

        await waitFor(() => {
          expect(screen.queryByText(/Consume a level 3 spell slot/)).not.toBeInTheDocument();
        });

        if (consumes) {
          // Slot consumed via the warlock handler with the PAYLOAD's own action
          // object (not the row's richer action entry) — payload threading.
          expect(confirmTeleport).toHaveBeenCalledWith({ name: 'Moonlight Step' }, playerStats, 'test', false, 3);
          await waitFor(() => {
            expect(capturedPopup).toContain('Moonlight Step');
            expect(capturedPopup).toContain('Teleported.');
          });
        } else {
          expect(confirmTeleport).not.toHaveBeenCalled();
          expect(capturedPopup).toBeNull();
        }
      }
    );
  });

  describe('Portent Modal', () => {
    it('echoes the target, original roll and hit flag, applies the chosen die with the full payload threading, and closes', async () => {
      const eventData = { d20: 15, bonus: 3, hit: true };
      const playerStats = createPlayerStats({
        specialActions: [
          { name: 'Portent', description: 'Replace a roll.', automation: { type: 'portent' } },
        ],
      });
      // Production-shaped payload: EVERY field the chooser's dispatch threads
      // (usePortentHandlers destructures action/playerStats/campaignName/
      // targetName/eventType/eventData/context). The payload must carry them
      // all — toEqual ignores undefined-valued keys, so a payload missing a
      // field would let a destructure that DROPS that field pass silently.
      executeHandler.mockResolvedValue({
        type: 'modal',
        modalName: 'portentDiceChoice',
        payload: {
          action: { name: 'Portent' },
          playerStats,
          campaignName: 'test',
          targetName: 'Goblin',
          eventType: 'attack',
          eventData,
          context: {},
          diceOptions: [3, 7],
        },
      });
      renderAndClickRow('Portent', playerStats);

      // PortentBlock is the real inline component: mount by testId, then pin
      // the display echoes threaded from the dispatched payload. The total and
      // the '(Hit)' flag are separate text nodes in one div — the matcher
      // joins child text nodes, so the composite regex pins BOTH.
      await screen.findByTestId('portent-modal');
      expect(screen.getByText('Goblin')).toBeInTheDocument();
      expect(screen.getByText(/d20\(15\) \+ 3 = 18 \(Hit\)/)).toBeInTheDocument();
      expect(screen.getByText('Choose a foretelling roll:')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '3' }));

      await waitFor(() => {
        expect(screen.queryByTestId('portent-modal')).not.toBeInTheDocument();
      });
      // Full object-destructure shape: every threaded field reaches the
      // handler, and eventData keeps reference identity through host + chooser
      // (the payload reached the handler uncloned).
      expect(applyPortentChoice).toHaveBeenCalledTimes(1);
      const callArg = applyPortentChoice.mock.calls[0][0];
      expect(callArg).toEqual({
        action: { name: 'Portent' },
        playerStats,
        campaignName: 'test',
        targetName: 'Goblin',
        eventType: 'attack',
        eventData,
        context: {},
        chosenDie: 3,
      });
      expect(callArg.eventData).toBe(eventData);
      expect(capturedPopup).toContain('Portent');
      expect(capturedPopup).toContain('Die applied.');
    });

    // Cancel is the chooser's dismiss seam: closes with NOTHING applied, and
    // the lane state fully clears so a re-click re-dispatches and re-mounts.
    it('Cancel dismisses the chooser without applying a die, then a re-click remounts it', async () => {
      executeHandler.mockResolvedValue({
        type: 'modal',
        modalName: 'portentDiceChoice',
        payload: {
          action: { name: 'Portent' },
          playerStats: createPlayerStats(),
          campaignName: 'test',
          targetName: 'Goblin',
          eventType: 'attack',
          eventData: { d20: 15, bonus: 3, hit: true },
          context: {},
          diceOptions: [3, 7],
        },
      });
      const playerStats = createPlayerStats({
        specialActions: [
          { name: 'Portent', description: 'Replace a roll.', automation: { type: 'portent' } },
        ],
      });
      renderAndClickRow('Portent', playerStats);
      await screen.findByTestId('portent-modal');

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      await waitFor(() => {
        expect(screen.queryByTestId('portent-modal')).not.toBeInTheDocument();
      });
      expect(applyPortentChoice).not.toHaveBeenCalled();
      expect(capturedPopup).toBeNull();
      expect(setRuntimeValue).not.toHaveBeenCalled();

      // The dismiss cleared the lane state: the next row click runs the
      // automation again and mounts a fresh chooser.
      fireEvent.click(screen.getByText('Portent:'));
      await waitFor(() => {
        expect(screen.getByTestId('portent-modal')).toBeInTheDocument();
      });
      expect(executeHandler).toHaveBeenCalledTimes(2);
    });
  });

  describe('Creature-selection host (open, labels, skip)', () => {
    // maxTargets values are deliberately NON-DEFAULT (celestial 3 vs the
    // producer default 5 at celestialResilienceHandler.js:70 auto.maxAllies || 5;
    // performance 2 vs tempHpBuffHandler.js:163 auto.targets || 6): the
    // description copy is asserted from the SAME payload field (fix#158/
    // fix#164 drift law), so a re-typed literal in the house copy goes RED
    // when these arms run. executeHandler is mocked, so the producer defaults
    // themselves are pinned by the handlers' own unit tests, not here.
    const celestialPayload = {
      action: { name: 'Celestial Resilience' },
      creatureTargets: [{ name: 'Ally1' }, { name: 'Ally2' }],
      maxTargets: 3,
      selfTempHp: 10,
      allyTempHp: 5,
    };
    const performanceStats = createPlayerStats();
    const performancePayload = {
      action: { name: 'Bolstering Performance' },
      playerStats: performanceStats,
      campaignName: 'test',
      creatureTargets: [{ name: 'Ally1' }],
      maxTargets: 2,
      tempHp: 5,
    };
    const songStats = createPlayerStats();
    const songPayload = {
      action: { name: 'Encouraging Song' },
      playerStats: songStats,
      campaignName: 'test',
      creatureTargets: [{ name: 'Ally1' }],
      maxTargets: 2,
    };

    // Five features share the CreatureSelectionModal host: three via executeHandler
    // modal dispatch, two (chef/craft) via the local stock builders.
    const selectionHostCases = [
      {
        name: 'Celestial Resilience',
        automation: { type: 'celestial_resilience' },
        openResult: { type: 'modal', modalName: 'celestialResilienceModal', payload: celestialPayload },
        // Coupling pin (fix#158/fix#164 drift law): number from the live
        // payload (non-default 3 — see above), word 'allies' from house copy.
        description: `Choose up to ${celestialPayload.maxTargets} allies to gain temporary hit points from your Celestial Resilience.`,
        note: /You gain 10 temporary hit points\. Each selected ally gains 5 temporary hit points\./,
        confirmLabel: 'Grant Resilience',
        // Typo regression pin (bug-shortrest-celestial-icon-typo): Font Awesome 6
        // has no `fa-shield-hart` glyph (renders content:none). Long-rest lane
        // (LongRestButton.jsx / modals/CelestialResilienceModal.jsx) is the
        // correct-class precedent.
        icon: 'fa-shield-heart',
        skipHandler: null,
        skipPopup: /No allies selected\./,
        confirm: {
          tempHpTargets: ['Ally1', 'Ally2'],
          amount: 5,
          // #7 family conversion (owner ruling 2026-12-20 W-LOGFAMILY): PER-TARGET
          // temp_hp rows — the temp_hp class stamps ONE recipient per row (the
          // summary-row shape can't carry the family's stamps).
          expectedTempHpRows: [
            { targetName: 'Ally1', description: 'TestCharacter grants 5 temporary hit points to Ally1.' },
            { targetName: 'Ally2', description: 'TestCharacter grants 5 temporary hit points to Ally2.' },
          ],
          popup: /Granted 5 temporary hit points to Ally1, Ally2\./,
        },
      },
      {
        name: 'Bolstering Performance',
        automation: { type: 'temp_hp_buff' },
        openResult: { type: 'modal', modalName: 'bolsteringPerformanceTarget', payload: performancePayload },
        // Coupling pin (fix#164 drift law): non-default maxTargets (2) so the
        // copy assertion catches a re-typed literal. CONFIRM routing is owned
        // by handlers.test.jsx (stronger popup pin) — not re-pinned here.
        description: `Choose up to ${performancePayload.maxTargets} allies to gain temporary hit points.`,
        note: /Each target gains 5 temporary hit points\./,
        confirmLabel: 'Inspire',
        skipHandler: null,
        skipPopup: null,
      },
      {
        name: 'Encouraging Song',
        automation: { type: 'heroic_inspiration_buff' },
        openResult: { type: 'modal', modalName: 'encouragingSongTarget', payload: songPayload },
        description: 'Choose up to your Proficiency Bonus allies to hear your song and gain Heroic Inspiration.',
        note: null,
        confirmLabel: 'Inspire',
        // Exact routed args: the skip handler receives the payload's own
        // action/stats references plus the sheet campaign. The popup pins the
        // feature-name leg as well (popup honesty: the row must be identified).
        skipHandler: skipEncouragingSong,
        skipArgs: [songPayload.action, songStats, 'test'],
        skipPopup: /Encouraging Song[\s\S]*Skipped\./,
        confirm: {
          handler: confirmEncouragingSong,
          args: [songPayload.action, songStats, 'test', ['Ally1']],
          popup: /Allies inspired\./,
        },
      },
      {
        name: 'Replenishing Meal',
        automation: { type: 'passive_rule', effect: 'bonus_healing', name: 'Replenishing Meal' },
        config: { passives: [{ type: 'passive_rule', effect: 'bonus_healing', name: 'Replenishing Meal' }] },
        stockKey: 'replenishingMeals',
        description: 'Choose creatures to receive a replenishing meal.',
        note: /Each creature can hold at most 1 meal\./,
        confirmLabel: 'Distribute Meals',
        skipHandler: null,
        skipPopup: null,
        zeroStockPopup: /No meals remaining\./,
      },
      {
        name: 'Bolstering Treats',
        automation: { type: 'temp_hp_buff', craftCount: true },
        config: { specialActions: [{ type: 'temp_hp_buff', name: 'Bolstering Treats' }] },
        stockKey: 'chefBolsteringTreats',
        description: 'Choose creatures to receive a bolstering treat.',
        note: /Each creature can hold at most 1 treat\./,
        confirmLabel: 'Distribute Treats',
        skipHandler: null,
        skipPopup: null,
        zeroStockPopup: /No treats remaining\./,
      },
    ];

    function statsFor({ name, automation, config }) {
      return createPlayerStats({
        specialActions: [{ name, description: `${name} description.`, automation }],
        ...(config ? { automation: config } : {}),
      });
    }

    it.each(selectionHostCases)(
      'opens $name with its prompt and dismisses on Skip without side effects',
      async ({ name, automation, config, stockKey, openResult, description, note, confirmLabel, icon, skipHandler, skipArgs, skipPopup }) => {
        if (stockKey) mockRuntimeStore[stockKey] = 2;
        if (openResult) executeHandler.mockResolvedValue(openResult);

        renderAndClickRow(name, statsFor({ name, automation, config }), {
          characters: [{ name: 'Ally1' }, { name: 'Ally2' }],
        });

        await waitFor(() => {
          expect(screen.getByTestId('creature-selection-modal')).toBeInTheDocument();
        });
        // The row renders "$name:" — an exact match here is the modal's title span.
        expect(screen.getByText(name)).toBeInTheDocument();
        expect(screen.getByText(description)).toBeInTheDocument();
        if (note) expect(screen.getByText(note)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: confirmLabel })).toBeInTheDocument();
        if (icon) {
          // Header and confirm glyphs both carry the pinned class; the
          // `fa-shield-hart` typo must not reappear at either site.
          expect(screen.getByTestId('cs-header-icon')).toHaveClass('fa-shield-heart');
          expect(screen.getByTestId('cs-confirm-icon')).toHaveClass('fa-shield-heart');
          expect(document.querySelector('.fa-shield-hart')).toBeNull();
        }

        fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

        await waitFor(() => {
          expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
        });
        if (skipHandler) {
          expect(skipHandler).toHaveBeenCalledTimes(1);
          expect(skipHandler).toHaveBeenCalledWith(...skipArgs);
        }
        if (skipPopup) expect(capturedPopup).toMatch(skipPopup);
        else expect(capturedPopup).toBeNull();
        expect(setRuntimeValue).not.toHaveBeenCalled();
      }
    );

    const confirmCases = selectionHostCases.filter(c => c.confirm);

    it.each(confirmCases)(
      'confirming $name routes its targets through the apply path and shows its popup',
      async ({ name, automation, config, stockKey, openResult, confirmLabel, confirm }) => {
        if (stockKey) mockRuntimeStore[stockKey] = 2;
        if (openResult) executeHandler.mockResolvedValue(openResult);

        renderAndClickRow(name, statsFor({ name, automation, config }), {
          characters: [{ name: 'Ally1' }, { name: 'Ally2' }],
        });

        await waitFor(() => {
          expect(screen.getByRole('button', { name: confirmLabel })).toBeInTheDocument();
        });
        // The shared modal mock confirms with ALL listed targets.
        fireEvent.click(screen.getByRole('button', { name: confirmLabel }));

        await waitFor(() => {
          expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
        });

        if (confirm.handler) {
          expect(confirm.handler).toHaveBeenCalledWith(...confirm.args);
        } else {
          for (const target of confirm.tempHpTargets) {
            expect(setTempHp).toHaveBeenCalledWith(target, confirm.amount, 'test');
          }
          // #7 family conversion: ONE temp_hp row per target — the temp_hp
          // class stamps ONE recipient per row. The exact count is pinned too:
          // per-row toHaveBeenCalledWith alone would pass a duplicate-row
          // mutant (same row written twice).
          expect(addEntry).toHaveBeenCalledTimes(confirm.expectedTempHpRows.length);
          for (const row of confirm.expectedTempHpRows) {
            expect(addEntry).toHaveBeenCalledWith('test', expect.objectContaining({
              type: 'temp_hp',
              targetName: row.targetName,
              amount: confirm.amount,
              sourceName: name,
              description: row.description,
            }));
          }
        }
        await waitFor(() => {
          expect(capturedPopup).toMatch(confirm.popup);
        });
      }
    );

    const refusalCases = selectionHostCases.filter(c => c.zeroStockPopup);

    it.each(refusalCases)(
      '$name with empty stock refuses via popup and never opens the modal',
      async ({ name, automation, config, stockKey, zeroStockPopup }) => {
        mockRuntimeStore[stockKey] = 0;

        renderAndClickRow(name, statsFor({ name, automation, config }), {
          characters: [{ name: 'Ally1' }],
        });

        await waitFor(() => {
          expect(capturedPopup).toMatch(zeroStockPopup);
        });
        expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
        expect(setRuntimeValue).not.toHaveBeenCalled();
      }
    );
  });

  describe('Fiendish Resilience', () => {
    it('dismisses the resistance prompt without applying anything and remounts it on the next click', async () => {
      executeHandler.mockResolvedValue({
        type: 'modal',
        modalName: 'fiendishResilience',
        payload: {
          action: { name: 'Fiendish Resilience' },
          damageTypes: ['Fire', 'Cold'],
        },
      });
      const playerStats = createPlayerStats({
        specialActions: [
          { name: 'Fiendish Resilience', description: 'Choose a damage resistance.', automation: { type: 'fiendish_resilience' } },
        ],
      });
      renderAndClickRow('Fiendish Resilience', playerStats);

      await waitFor(() => {
        expect(screen.getByTestId('single-resistance-modal')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Close' }));

      await waitFor(() => {
        expect(screen.queryByTestId('single-resistance-modal')).not.toBeInTheDocument();
      });
      // Dismiss applies nothing: no resistance write, no popup.
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(capturedPopup).toBeNull();

      // State is fully cleared — clicking the feature re-runs and mounts a fresh prompt.
      fireEvent.click(screen.getByText('Fiendish Resilience:'));
      await waitFor(() => {
        expect(screen.getByTestId('single-resistance-modal')).toBeInTheDocument();
        expect(executeHandler).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('executeHandler null result handling', () => {
    // Probe by MOUNT testId: the row label's node text is `Name:` (name and
    // colon are separate text nodes), so a plain-name text matcher would never
    // match and the negative assertion would be VACUOUS. Positive controls
    // exist for the Portent testId: PortentBlock in the Portent Modal suite above.
    // ONE falsy shape is enough: the guard is `if (!result) return;`
    // (CharSpecialActions.jsx:885) — null and undefined ride the SAME branch,
    // so a second arm would re-run identical code with zero added confidence.
    // (S77 fixpass#1144: the Destructive Stride null-case is GONE with the
    // CharSpecialActions DS row-click host — the standalone row was deleted and
    // the mechanic re-homed onto the Step-of-the-Wind flow.)
    it('handles executeHandler returning null silently without opening its modal', async () => {
      executeHandler.mockResolvedValue(null);

      renderAndClickRow('Portent', createPlayerStats({
        specialActions: [
          { name: 'Portent', description: 'Portent description.', automation: { type: 'portent' } },
        ],
      }));

      await waitFor(() => {
        expect(executeHandler).toHaveBeenCalled();
      });

      expect(screen.queryByTestId('portent-modal')).not.toBeInTheDocument();
      expect(capturedPopup).toBeNull();
    });
  });
});