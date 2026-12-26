// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Routing-seam lane: combat-superiority maneuver-choice modal confirms in useCharActionsModalHandlers.
// Pins arg-gate refusals (both falsy clauses, all four handlers), byte-exact dispatch payloads +
// arity to the combatSuperiorityHandler execute* services, popup surfacing on result.payload only,
// logEntries flush semantics on the payload-present branch (MN-002/MN-016): bait-and-switch,
// commander-strike and rally forward every entry once, keyed by modalData.campaignName; sweeping
// attack is the one route with NO flush branch and must stay silent even when the service returns
// logEntries. Modal clears happen unconditionally after dispatch.
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 — #821 remainder
// item 7, extended to the bait/sweeping picker faces by owner ruling
// 2026-12-20 B4-4): ALL FOUR legs gate the dispatch through
// spendSuperiorityDieOnConfirm (the REAL gate — executeActionManeuvers.js,
// direct import): the open legs roll the die (the modal displays the face)
// and spend NOTHING, so every fixture carries the transported spend intent
// (expendedDie) + a dice-bearing fighter (_trackedResources max — the
// getSuperiorityDice default leg). Confirm-time pool drain refuses honestly:
// W13=A row + popup, ZERO spend, the service is never called, and the modal
// still clears. The gate's own faces (spend-once / corrupt-bucket /
// Relentless-free / default-max) live in executeActionManeuvers.confirmSpend.test.js.
// Handler/service internals (real grant-entry wording) are owned by combatSuperiorityHandler.test.js,
// combatSuperiorityChoices.test.js and combatSuperiorityUtils tests; modal UI wiring
// lives in CharActionModals.inline-choice-modals.test.jsx and
// CharActionModals.secondary-targets.test.jsx — not restated here. The 27-key return contract is
// pinned in useCharActionsModalHandlers.test.js.
// Mocks: only the routed execute* services + logService are replaced; every other import
// in the hook's graph loads for real (buffToggle/tempHp/useRuntimeState are never invoked
// by these four handlers). Mock keys kept to everything automation/index.js destructures
// from combatSuperiorityHandler in the live graph (#318).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsModalHandlers from './useCharActionsModalHandlers.js';
import { clearRuntimeState, getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  executeSweepingAttack: vi.fn(),
  executeBaitAndSwitchChoice: vi.fn(),
  executeCommanderStrikeChoice: vi.fn(),
  executeRallyChoice: vi.fn(),
  // destructured by services/automation/index.js in the live graph (#318)
  handle: vi.fn(),
  handleCombatSuperiorityBonusAction: vi.fn(),
  handleCombatSuperiorityReaction: vi.fn(),
  handleCombatSuperiorityGrantAttack: vi.fn(),
  handleCombatSuperiorityMovement: vi.fn(),
  handleCombatSuperioritySkillCheck: vi.fn(),
  handleCombatSuperiorityCommandingPresenceReaction: vi.fn(),
  // S252 F1: the 2014 Lunging-Attack declaration handler [#1375 sweep attribution —
  // S252 added the barrel export; this mock factory's census missed the file]
  handleCombatSuperiorityDeclaration: vi.fn(),
  handleCombatSuperioritySweepingAttack: vi.fn(),
  handleAttackRiderPrompt: vi.fn(),
  handleSkillCheckPrompt: vi.fn(),
}));

const { addEntry } = await import('../../services/ui/logService.js');
const {
  executeSweepingAttack,
  executeBaitAndSwitchChoice,
  executeCommanderStrikeChoice,
  executeRallyChoice,
} = await import('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js');

const CAMPAIGN = 'test-campaign';

// The hook is a plain closure factory (zero React hooks) — safe to call directly.
function mount() {
  const setPopupHtml = vi.fn();
  const setModalState = vi.fn();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const handlers = useCharActionsModalHandlers({
    setPopupHtml,
    setModalState,
    modalState: {},
    mergedModalState: {},
  });
  return { handlers, setPopupHtml, setModalState };
}

function stats() {
  return { name: 'TestChar', class: { name: 'Fighter' } };
}

// W10(a): a dice-bearing fighter — the real gate's getSuperiorityDice default
// leg (absent stored bucket → _trackedResources.superiorityDice.max) pays the
// confirm spend in the routing tests.
function fighterWithDice(max = 4) {
  return { ...stats(), _trackedResources: { superiorityDice: { max } } };
}

// Minimal pass-through log entry: the handler must forward it verbatim; the real
// grant wording inside these entries is owned by the service-side tests.
const grantEntry = (abilityName) => ({
  type: 'ability_use',
  characterName: 'TestChar',
  abilityName,
});

// One row per routed maneuver-confirm handler: how to invoke it, which service it must
// dispatch to with byte-exact args, which modalState key it must clear, and its flush
// contract on the payload-present branch (entries forwarded -> addEntry legs expected).
const MANEUVERS = [
  {
    name: 'Sweeping Attack',
    target: 'Goblin',
    invoke: (h, target, data) => h.handleSweepingAttackConfirm(target, data),
    service: executeSweepingAttack,
    // fixpass#327: the sweeping row mirrors the siblings — modalData.maneuverName
    // is forwarded on the synthetic action so executeSweepingAttack's PP95
    // `action.maneuverName` read carries custom names end-to-end.
    // W10(a) (owner ruling 2026-12-20 B4-4): the payload transports the spend
    // intent (expendedDie) + the rolled face to the confirm-leg gate.
    data: () => ({ playerStats: fighterWithDice(), campaignName: CAMPAIGN, maneuverName: 'Custom Sweep', expendedDie: true }),
    expectedCall: (data, target) => [
      { automation: { secondaryTargetName: target }, maneuverName: 'Custom Sweep' },
      data.playerStats,
      CAMPAIGN,
      target,
    ],
    clearKey: 'sweepingAttackTargetModal',
    // This route has no logEntries flush branch — silence even when entries arrive.
    logEntries: [grantEntry('Sweeping Attack')],
    expectedFlush: [],
  },
  {
    name: 'Bait and Switch',
    target: 'Orc',
    invoke: (h, target, data) => h.handleBaitAndSwitchChoiceConfirm(target, data),
    service: executeBaitAndSwitchChoice,
    // W10(a) (owner ruling 2026-12-20 B4-4): the payload transports the spend
    // intent (expendedDie) + the rolled face (dieValue) to the confirm-leg gate.
    data: () => ({ playerStats: fighterWithDice(), campaignName: CAMPAIGN, dieValue: 15, maneuverName: 'Trip', expendedDie: true }),
    expectedCall: (data, target) => [
      { dieValue: 15, maneuverName: 'Trip' },
      data.playerStats,
      CAMPAIGN,
      target,
    ],
    clearKey: 'baitAndSwitchChoiceModal',
    logEntries: [grantEntry('Bait and Switch')],
    expectedFlush: [grantEntry('Bait and Switch')],
  },
  {
    name: 'Commander Strike',
    target: 'Ally1',
    invoke: (h, target, data) => h.handleCommanderStrikeChoiceConfirm(target, data),
    service: executeCommanderStrikeChoice,
    // W10(a): the payload transports the spend intent (expendedDie) + the
    // rolled face (dieValue) to the confirm-leg gate.
    data: () => ({ playerStats: fighterWithDice(), campaignName: CAMPAIGN, dieValue: 12, maneuverName: 'Commander Strike', expendedDie: true }),
    expectedCall: (data, target) => [
      { dieValue: 12, maneuverName: 'Commander Strike' },
      data.playerStats,
      CAMPAIGN,
      target,
    ],
    clearKey: 'commanderStrikeChoiceModal',
    logEntries: [grantEntry('Commander Strike')],
    expectedFlush: [grantEntry('Commander Strike')],
  },
  {
    name: 'Rally',
    target: 'Ally2',
    invoke: (h, target, data) => h.handleRallyChoiceConfirm(target, data),
    service: executeRallyChoice,
    // W10(a): the payload transports the spend intent (expendedDie) + the
    // rolled face (dieValue, carried into totalHp) to the confirm-leg gate.
    data: () => ({
      playerStats: fighterWithDice(),
      campaignName: CAMPAIGN,
      dieValue: 10,
      maneuverName: 'Rally the Brave',
      totalHp: 20,
      extraHp: 5,
      description: 'Rally description',
      expendedDie: true,
    }),
    expectedCall: (data, target) => [{
      action: { dieValue: 10, maneuverName: 'Rally the Brave' },
      playerStats: data.playerStats,
      campaignName: CAMPAIGN,
      chosenName: target,
      totalHp: 20,
      extraHp: 5,
      description: 'Rally description',
    }],
    clearKey: 'rallyChoiceModal',
    // Two entries: pins forEach multiplicity — one addEntry per entry, none dropped/duplicated.
    logEntries: [grantEntry('Rally'), grantEntry('Bonus Feat')],
    expectedFlush: [grantEntry('Rally'), grantEntry('Bonus Feat')],
  },
];

describe('useCharActionsModalHandlers - combat superiority routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // W10(a): the real gate writes the pool through the real runtime store —
    // reset the lane's character bucket so every test starts from the absent
    // bucket (the gate's default-max leg), never a previous test's spend.
    clearRuntimeState('TestChar');
  });

  // Gate: `if (!targetName || !modalData) return;` in all four handlers.
  it.each(
    MANEUVERS.flatMap(m => [
      { desc: `${m.name}: empty target`, m, target: '', data: m.data() },
      { desc: `${m.name}: null modalData`, m, target: m.target, data: null },
    ])
  )('refuses without side effects — $desc', async ({ m, target, data }) => {
    const { handlers, setPopupHtml, setModalState } = mount();
    await m.invoke(handlers, target, data);
    expect(m.service).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setModalState).not.toHaveBeenCalled();
  });

  it.each(MANEUVERS.map(m => [m]))(
    '$name confirm dispatches exact service payload, surfaces popup, clears modal',
    async (m) => {
      m.service.mockResolvedValue({ payload: `<p>${m.name}!</p>` });
      const { handlers, setPopupHtml, setModalState } = mount();
      const data = m.data(m.target);
      await m.invoke(handlers, m.target, data);
      expect(m.service).toHaveBeenCalledTimes(1);
      expect(m.service).toHaveBeenCalledWith(...m.expectedCall(data, m.target));
      expect(setPopupHtml).toHaveBeenCalledWith(`<p>${m.name}!</p>`);
      expect(setModalState).toHaveBeenCalledWith({ [m.clearKey]: null });
    }
  );

  // False branch of `if (result.payload)`: no popup, no log, but the clear is unconditional.
  it.each(MANEUVERS.map(m => [m]))(
    '$name confirm with no payload logs nothing but still clears the modal',
    async (m) => {
      m.service.mockResolvedValue({});
      const { handlers, setPopupHtml, setModalState } = mount();
      const data = m.data(m.target);
      await m.invoke(handlers, m.target, data);
      expect(m.service).toHaveBeenCalledTimes(1);
      expect(setPopupHtml).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setModalState).toHaveBeenCalledWith({ [m.clearKey]: null });
    }
  );

  // MN-002 / MN-016 flush lane on the payload-present branch. Entries are forwarded verbatim,
  // exactly once each, keyed by the modalData campaignName. The sweeping row pins the route's
  // missing flush branch; popup + clear are already pinned by the dispatch lane above.
  it.each(MANEUVERS.map(m => [m]))(
    '$name confirm forwards each logEntries item once to addEntry(campaignName, entry)',
    async (m) => {
      m.service.mockResolvedValue({ payload: '<p>Applied</p>', logEntries: m.logEntries });
      const { handlers } = mount();
      const data = m.data(m.target);
      await m.invoke(handlers, m.target, data);
      expect(addEntry).toHaveBeenCalledTimes(m.expectedFlush.length);
      for (const entry of m.expectedFlush) {
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, entry);
      }
    }
  );
});

// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 — #821 remainder
// item 7): the picker opened while dice remained; the pool drained during the
// picker dwell; the confirm re-read refuses honestly — W13=A row + popup,
// ZERO spend (the store still holds the drained bucket), the grant service is
// never called, and the modal still clears. The rolled die dies with the pick.
describe('useCharActionsModalHandlers - combat superiority confirm-time exhaustion refusal', () => {
  const CASES = [
    {
      name: 'Rally',
      invoke: (h, target, data) => h.handleRallyChoiceConfirm(target, data),
      service: executeRallyChoice,
      clearKey: 'rallyChoiceModal',
      // featureSlug law: the refusal row's automationType derives from the
      // TRANSPORTED maneuver name ('Rally the Brave' → multi-word slug).
      refusalSlug: 'rally_the_brave_refused',
      data: () => ({
        playerStats: fighterWithDice(), campaignName: CAMPAIGN, dieValue: 10,
        maneuverName: 'Rally the Brave', totalHp: 20, extraHp: 5, description: 'Rally description', expendedDie: true,
      }),
    },
    {
      name: "Commander's Strike",
      invoke: (h, target, data) => h.handleCommanderStrikeChoiceConfirm(target, data),
      service: executeCommanderStrikeChoice,
      clearKey: 'commanderStrikeChoiceModal',
      // featureSlug law: the refusal row's automationType derives from the
      // TRANSPORTED maneuver name ('Commander Strike', no apostrophe, in this
      // fixture → 'commander_strike').
      refusalSlug: 'commander_strike_refused',
      data: () => ({
        playerStats: fighterWithDice(), campaignName: CAMPAIGN, dieValue: 12,
        maneuverName: 'Commander Strike', expendedDie: true,
      }),
    },
    {
      name: 'Bait and Switch',
      invoke: (h, target, data) => h.handleBaitAndSwitchChoiceConfirm(target, data),
      service: executeBaitAndSwitchChoice,
      clearKey: 'baitAndSwitchChoiceModal',
      // W10(a) extension (owner ruling 2026-12-20 B4-4): the bait picker's
      // confirm leg is now a spend gate too — the drain refusal face is
      // identical. featureSlug law: 'Bait and Switch' → multi-word slug.
      refusalSlug: 'bait_and_switch_refused',
      data: () => ({
        playerStats: fighterWithDice(), campaignName: CAMPAIGN, dieValue: 15,
        maneuverName: 'Bait and Switch', expendedDie: true,
      }),
    },
    {
      name: 'Sweeping Attack',
      invoke: (h, target, data) => h.handleSweepingAttackConfirm(target, data),
      service: executeSweepingAttack,
      clearKey: 'sweepingAttackTargetModal',
      // W10(a) extension (owner ruling 2026-12-20 B4-4): the sweeping picker's
      // confirm leg is now a spend gate too — the drain refusal face is
      // identical, and the pendingSweepingAttack stash is NOT consumed (the
      // service is never called; the next open overwrites it). No dieValue:
      // this lane reads only maneuverName + expendedDie (the MANEUVERS
      // sweeping row matches).
      refusalSlug: 'sweeping_attack_refused',
      data: () => ({
        playerStats: fighterWithDice(), campaignName: CAMPAIGN,
        maneuverName: 'Sweeping Attack', expendedDie: true,
      }),
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    clearRuntimeState('TestChar');
    // The picker dwell drained the pool to zero before the confirm.
    setRuntimeValue('TestChar', 'superiorityDice', 0, CAMPAIGN);
  });

  it.each(CASES.map(c => [c]))(
    '$name: drained pool refuses at confirm — W13=A row + popup, zero spend, no service, modal clears',
    async (c) => {
      const { handlers, setPopupHtml, setModalState } = mount();
      await c.invoke(handlers, 'Ally1', c.data());

      // Zero spend: the store still holds the drained bucket — no decrement.
      expect(getRuntimeValue('TestChar', 'superiorityDice')).toBe(0);
      // The grant service is never called — the effect does not apply.
      expect(c.service).not.toHaveBeenCalled();
      // Honest popup on the lane's own channel.
      expect(setPopupHtml).toHaveBeenCalledTimes(1);
      const popupArg = setPopupHtml.mock.calls[0][0];
      expect(popupArg.type).toBe('automation_info');
      expect(popupArg.description).toContain('No Superiority Dice remaining');
      expect(popupArg.description).toContain('Nothing spent.');
      // W13=A refusal row (the fleet idiom — BEFORE any write).
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'automation',
        automationType: c.refusalSlug,
        reason: 'no_dice_remaining',
        characterName: 'TestChar',
        description: expect.stringContaining('Nothing spent.'),
      }));
      // The modal clears — the dead pick does not linger.
      expect(setModalState).toHaveBeenCalledWith({ [c.clearKey]: null });
    }
  );
});
