// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Lane: SetConditionModal side effects only — immunity denial on the player-prompt
// seam (advisory, no ledger, incl. the per-condition applied/immune split),
// Channel Divinity charge spend, and the apply/expiration ledger on both save
// legs (multi-condition application, the until sweep marker).
// Roll-row honesty (save row shape, no damage claims) is owned by
// SetConditionModal.save-log-honesty.test.jsx; sendSavePrompt/sendSaveResult payloads
// and base NPC/prompt flows by SetConditionModal.test.jsx; TU contract by
// SetConditionModal.turnUndead.test.jsx; dismiss seam by SetConditionModal.save-dismissed.test.jsx.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SetConditionModal from './SetConditionModal.jsx';

// ── Mocked modules ──

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
  playerIsImmuneToCondition: vi.fn().mockReturnValue(false),
}));

// Apply seam mocked so denial vs application is observable at the modal boundary;
// addCondition internals are pinned in the conditionSaveService suites.
vi.mock('../../../../services/combat/conditions/conditionSaveService.js', () => ({
  addCondition: vi.fn(),
}));

vi.mock('../../../../services/ui/utils.js', () => {
  let counter = 0;
  const utilsMock = {
    guid: vi.fn(() => `guid-${++counter}`),
    getAbilityLongName: vi.fn((s) => s),
    getName: vi.fn((name) => name || 'Unknown'),
  };
  return { default: utilsMock };
});

vi.mock('../../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

// ── Re-import mocked modules ──

import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as automationService from '../../../../services/combat/automation/automationService.js';
import * as expirations from '../../../../services/rules/effects/expirations.js';
import * as conditionSaveService from '../../../../services/combat/conditions/conditionSaveService.js';

// ── Test fixtures ──

const mockCombatSummary = {
  creatures: [
    { name: 'Attacker', type: 'player' },
    { name: 'Goblin A', type: 'npc', conditions: [] },
    { name: 'Goblin B', type: 'npc', conditions: [], saveBonuses: { wis: 2 } },
    { name: 'Player Ally', type: 'player' },
  ],
};

const mockAttackerPos = { gridX: 0, gridY: 0 };

function makeProps(overrides) {
  return {
    combatSummary: mockCombatSummary,
    attackerName: 'Attacker',
    attackerPos: mockAttackerPos,
    saveDc: 14,
    campaignName: 'test-campaign',
    mapData: null,
    // rangeFeet is a REQUIRED producer prop (no component default — batch #475):
    // the Abjure Foes lane's real range (conditionHandler threads the row's
    // authored '60 ft', 2024 classes.json).
    rangeFeet: 60,
    onClose: vi.fn(),
    ...(overrides || {}),
  };
}

// Checkbox order follows combatSummary minus the attacker: [Goblin A, Goblin B, Player Ally]
function selectAndConfirm(index) {
  fireEvent.click(screen.getAllByRole('checkbox')[index]);
  fireEvent.click(screen.getByRole('button', { name: /Abjure Foes \(1 target\)/ }));
}

const entriesOf = (type) =>
  logService.addEntry.mock.calls.map(call => call[1]).filter(e => e?.type === type);

const chargeWrites = () =>
  useRuntimeState.setRuntimeValue.mock.calls.filter(call => call[1] === 'channelDivinityCharges');

// ── Tests ──

describe('SetConditionModal - Side Effects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: vi.fn() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── Immunity denial on the player-prompt seam ──

  it('denies the condition to an immune player (advisory, no ledger) and applies it to a non-immune control', async () => {
    automationService.playerIsImmuneToCondition.mockReturnValue(true);
    const characters = [{ name: 'Player Ally', computedStats: { name: 'Player Ally' } }];

    const view = render(<SetConditionModal {...makeProps({ characters })} />);
    selectAndConfirm(2); // Player Ally goes through the prompt lane — no auto-roll
    const promptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId, targetName: 'Player Ally', success: false, total: 8, roll: 8, saveBonus: 0 },
    }));

    // The prompt fully resolves…
    await waitFor(() => expect(screen.queryByText(/Waiting for save roll/)).not.toBeInTheDocument());
    // …yet immunity means the condition never reaches the apply seam, and the denial
    // mints no ledger: no expiration clock, no 'applied' condition log —
    // only the honest immunity advisory (see logImmunity in SetConditionModal.jsx).
    expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(entriesOf('condition')).toHaveLength(0);
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'automation',
      automationType: 'condition_immune_advisory',
      characterName: 'Player Ally',
      sourceName: 'Attacker',
      abilityName: 'Abjure Foes',
      description: 'Player Ally failed WIS save against Abjure Foes but is immune to Frightened — condition not applied.',
      timestamp: expect.any(Number),
    });
    view.unmount();

    // Positive-leg-gated denial: same failed prompt, not immune → condition and
    // ledger land, no advisory. (The prompt-lane roll row is pinned in
    // SetConditionModal.save-log-honesty.test.jsx.)
    vi.clearAllMocks();
    automationService.playerIsImmuneToCondition.mockReturnValue(false);
    render(<SetConditionModal {...makeProps({ characters })} />);
    selectAndConfirm(2);
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: savePromptService.sendSavePrompt.mock.calls[0][1].promptId, targetName: 'Player Ally', success: false, total: 10, roll: 8, saveBonus: 2 },
    }));

    await waitFor(() => expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(1));
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(entriesOf('automation')).toHaveLength(0);
  });

  // Per-condition split falsifier: the outcome is decided PER condition, so a
  // target immune to ONE of the applied conditions still lands the other —
  // ledger, condition log and advisory are gated per outcome, never
  // all-or-nothing (an all-or-nothing refactor passes both pure-corner tests
  // above and fails here).
  it('splits a failed save per condition: the immune condition mints only the advisory, the other lands on the ledger', async () => {
    automationService.playerIsImmuneToCondition.mockImplementation(({ conditionKey }) => conditionKey === 'blinded');
    const characters = [{ name: 'Player Ally', computedStats: { name: 'Player Ally' } }];

    const view = render(<SetConditionModal {...makeProps({ characters, additionalCondition: 'blinded' })} />);
    selectAndConfirm(2); // Player Ally — prompt lane
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: savePromptService.sendSavePrompt.mock.calls[0][1].promptId, targetName: 'Player Ally', success: false, total: 8, roll: 8, saveBonus: 0 },
    }));

    await waitFor(() => expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(1));

    // Only the non-immune condition reaches the apply seam and rides the
    // single ledger clock…
    expect(conditionSaveService.addCondition.mock.calls[0][0].conditionDef.key).toBe('frightened');
    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
      targetName: 'Player Ally',
      effects: [{ type: 'frightened', condition: 'frightened' }],
    }));
    // …the condition log names ONLY what landed…
    expect(entriesOf('condition')).toHaveLength(1);
    expect(entriesOf('condition')[0].condition).toBe('Frightened');
    // …and the immune one mints the advisory and nothing else.
    expect(entriesOf('automation')).toHaveLength(1);
    expect(entriesOf('automation')[0]).toEqual(expect.objectContaining({
      automationType: 'condition_immune_advisory',
      characterName: 'Player Ally',
    }));
    expect(entriesOf('automation')[0].description).toContain('immune to Blinded');
    view.unmount();
  });

  // ── Channel Divinity charge spend ──

  it('spends exactly one Channel Divinity charge with a spend log, and writes nothing when the prop is absent', () => {
    diceRoller.rollD20.mockReturnValue(15); // Goblin A saves — the charge write is the only side effect

    const view = render(<SetConditionModal {...makeProps({ channelDivinityCharges: 3 })} />);
    selectAndConfirm(0);

    expect(chargeWrites()).toEqual([['Attacker', 'channelDivinityCharges', 2, 'test-campaign']]);
    const abilityLogs = entriesOf('ability_use');
    expect(abilityLogs).toHaveLength(1);
    expect(abilityLogs[0]).toEqual(expect.objectContaining({
      characterName: 'Attacker',
      abilityName: 'Abjure Foes',
      description: expect.stringContaining('Channel Divinity: 2 remaining'),
    }));
    view.unmount();

    // Positive-leg-gated absence: no charge prop → no charge write, no spend log.
    vi.clearAllMocks();
    diceRoller.rollD20.mockReturnValue(15);
    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(0);
    expect(chargeWrites()).toHaveLength(0);
    expect(entriesOf('ability_use')).toHaveLength(0);
  });

  // ── NPC apply/expiration ledger: multi-condition application, success silence ──

  it('failed save lands every condition on one expiration ledger; a successful save applies nothing', () => {
    // Failure leg: Goblin B (+2 WIS) rolls 5 → 7 < DC 14, frightened AND the
    // additionalCondition blinded both land, on one clock carrying durationRounds.
    diceRoller.rollD20.mockReturnValue(5);

    render(<SetConditionModal {...makeProps({ additionalCondition: 'blinded', durationRounds: 4 })} />);
    selectAndConfirm(1); // Goblin B

    expect(conditionSaveService.addCondition.mock.calls.map(c => [c[0].creatureName, c[0].conditionDef.key, c[0].dc]))
      .toEqual([['Goblin B', 'frightened', 14], ['Goblin B', 'blinded', 14]]);
    // One expiration clock for the failed save: durationRounds rides as rounds,
    // exactly one effect per applied condition. With NO expirationUntil threaded
    // (saveAttackHandler / celestial Revelation producers), the emitted entry
    // stays the plain finite shape — the until key never rides.
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
      attackerName: 'Attacker',
      targetName: 'Goblin B',
      campaignName: 'test-campaign',
      rounds: 4,
      effects: [
        { type: 'frightened', condition: 'frightened' },
        { type: 'blinded', condition: 'blinded' },
      ],
    }));
    expect(expirations.addExpiration.mock.calls[0][0]).not.toHaveProperty('until');
    const conditionLogs = entriesOf('condition');
    expect(conditionLogs).toHaveLength(1);
    expect(conditionLogs[0]).toEqual(expect.objectContaining({
      action: 'applied',
      characterName: 'Goblin B',
      condition: 'Frightened & Blinded',
      dc: 14,
      sourceName: 'Attacker',
    }));

    // Positive-leg-gated absence: same flow, save succeeds (13 + 2 = 15 ≥ DC 14)
    // → the save is broadcast, yet nothing lands: no condition, no clock, no
    // condition log.
    vi.clearAllMocks();
    diceRoller.rollD20.mockReturnValue(13);
    render(<SetConditionModal {...makeProps({ additionalCondition: 'blinded', durationRounds: 4 })} />);
    selectAndConfirm(1);

    expect(savePromptService.sendSaveResult).toHaveBeenCalledWith('test-campaign', 'Goblin B', expect.objectContaining({ success: true }));
    expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(entriesOf('condition')).toHaveLength(0);
  });

  // Thread leg: the conditionHandler ('1_minute'→10 Turn Undead/Abjure Foes recipe)
  // and grease (zone Prone) payloads thread expirationUntil:'combat' for ≥1-minute
  // combat durations; the modal rides it onto the entry as the until:'combat' sweep
  // marker (expirationQueue.js:7-22) so a new initiative roll / rest drains it early
  // — producer-decided, so the no-thread plain shape above holds for every other
  // modal consumer.
  it('rides a threaded expirationUntil onto the expiration entry as the until:combat sweep marker', () => {
    diceRoller.rollD20.mockReturnValue(10); // Goblin A: bonus 0, 10 < DC 14 → fails, frightened lands

    render(<SetConditionModal {...makeProps({ durationRounds: 10, expirationUntil: 'combat' })} />);
    selectAndConfirm(0);

    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration.mock.calls[0][0]).toEqual({
      attackerName: 'Attacker',
      targetName: 'Goblin A',
      effects: [{ type: 'frightened', condition: 'frightened' }],
      campaignName: 'test-campaign',
      rounds: 10,
      until: 'combat',
    });
  });

  it('two matching save-results in ONE flush resolve ONCE (fixpass#515 FACE-1): single apply, single ledger, single result row', async () => {
    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(2); // Player Ally — prompt lane
    const promptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    const detail = { promptId, targetName: 'Player Ally', success: false, total: 10, roll: 8, saveBonus: 2 };

    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', { detail }));
      // The second dispatch of the ONE flush shares the SAME stale
      // ctx.pendingPrompts snapshot (React has not re-rendered) — without the
      // claim guard it passes the same findIndex and double-resolves.
      window.dispatchEvent(new CustomEvent('save-result', { detail }));
    });

    // Resolved EXACTLY once: one apply, one expiration clock, one condition
    // row, ONE result row in the DOM (a double-resolve stacked a second).
    expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(entriesOf('condition')).toHaveLength(1);
    expect(screen.getAllByText(/Failed — Frightened!/)).toHaveLength(1);

    // The tail ran: a late dispatch after the drain is inert.
    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', { detail }));
    });
    expect(conditionSaveService.addCondition).toHaveBeenCalledTimes(1);
    expect(entriesOf('condition')).toHaveLength(1);
  });
});