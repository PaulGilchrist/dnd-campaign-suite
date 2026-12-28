// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:53:40
// Regression lock for bug-setconditionmodal-saves-logged-as-caster-damage-rolls:
// a condition-only SetConditionModal save (Celestial Revelation → Necrotic
// Shroud, Abjure Foes, Nature's Wrath …) rolls NO damage, yet every resolution
// used to write a `type:'roll'` row with rollType 'save-damage' under the
// CASTER's name carrying the TARGET's save total and save formula — the
// chronicle claimed "AasimarTest rolls Necrotic Shroud damage: 21 (1d20+10)".
// The full 2×2 lock — both save legs (failure/success) × both lanes (NPC
// auto-roll + player prompt), one test per lane:
//  • the resolution row is rollType 'save', attributed to the creature MAKING
//    the save (describeSaveRoll lane; caster rides attackerName), on BOTH legs,
//  • the arming seam logs NOTHING — the resolve seam owns the row,
//  • ZERO rows carry a damage-class rollType (or damage totals/formulas),
//  • the honest `condition` row lands on the failure leg ONLY.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SetConditionModal from './SetConditionModal.jsx';

// ── Mocked modules (mirror SetConditionModal.sideEffects.test.jsx) ──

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
import * as conditionSaveService from '../../../../services/combat/conditions/conditionSaveService.js';

// The server-side formatter vocabulary (logService.js DAMAGE_ROLL_TYPES):
// a row with any of these rollTypes renders "<characterName> rolls <name>
// damage" — none may ever appear on this damageless lane.
const DAMAGE_ROLL_TYPES = ['damage', 'save-damage', 'aoe-damage', 'overchannel-damage', 'graze-damage'];

const mockCombatSummary = {
  creatures: [
    { name: 'Attacker', type: 'player' },
    { name: 'Goblin A', type: 'npc', conditions: [] },
    { name: 'Goblin B', type: 'npc', conditions: [], saveBonuses: { wis: 2 } },
    { name: 'Player Ally', type: 'player' },
  ],
};

function makeProps(overrides) {
  return {
    combatSummary: mockCombatSummary,
    attackerName: 'Attacker',
    attackerPos: { gridX: 0, gridY: 0 },
    saveDc: 14,
    campaignName: 'test-campaign',
    mapData: null,
    onClose: vi.fn(),
    featureName: 'Necrotic Shroud',
    // rangeFeet is a REQUIRED producer prop (no component default — batch #475):
    // the Necrotic Shroud lane's real range (celestialRevelationHandler delegates
    // to conditionHandler with the authored '10 ft').
    rangeFeet: 10,
    ...(overrides || {}),
  };
}

// Checkbox order follows combatSummary minus the attacker: [Goblin A, Goblin B, Player Ally]
function selectAndConfirm(index) {
  fireEvent.click(screen.getAllByRole('checkbox')[index]);
  fireEvent.click(screen.getByRole('button', { name: /Necrotic Shroud \(1 target\)/ }));
}

const entriesOf = (type) =>
  logService.addEntry.mock.calls.map(call => call[1]).filter(e => e?.type === type);

const rollRows = () => entriesOf('roll');

function assertNoDamageClaimRows() {
  for (const row of logService.addEntry.mock.calls.map(c => c[1])) {
    if (!row) continue;
    expect(DAMAGE_ROLL_TYPES).not.toContain(row.rollType);
    expect(row).not.toHaveProperty('damageType');
    expect(row).not.toHaveProperty('finalDamage');
  }
}

describe('SetConditionModal - save log honesty', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: vi.fn() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('NPC auto-roll lane: the save row is attributed to the saving target on BOTH legs, zero damage claims, the condition row lands on the failure leg only', () => {
    // Failure leg: Goblin B (wis +2) rolls 5 → 7 < DC 14 — the save row lands
    // under GOBLIN B's name (not the caster's) and frightened lands.
    diceRoller.rollD20.mockReturnValue(5);

    const view = render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(1); // Goblin B

    const failureRolls = rollRows();
    expect(failureRolls).toHaveLength(1);
    expect(failureRolls[0]).toEqual(expect.objectContaining({
      type: 'roll',
      rollType: 'save',
      name: 'Necrotic Shroud',
      characterName: 'Goblin B', // the creature making the save, not the caster
      attackerName: 'Attacker',
      targetName: 'Goblin B',
      saveType: 'WIS',
      saveDc: 14,
      saveResult: 'failure',
      total: 7,
      rolls: [5],
      bonus: 2,
    }));
    expect(failureRolls[0]).not.toHaveProperty('formula');
    assertNoDamageClaimRows();

    const conditionLogs = entriesOf('condition');
    expect(conditionLogs).toHaveLength(1);
    expect(conditionLogs[0]).toEqual(expect.objectContaining({
      action: 'applied',
      characterName: 'Goblin B',
      condition: 'Frightened',
      dc: 14,
      sourceName: 'Attacker',
    }));
    view.unmount();

    // Success leg (15 + 2 = 17 ≥ DC 14): the save row STILL lands — attributed
    // to the target with the success mapping — while nothing claims a damage
    // roll and no condition is applied or logged.
    vi.clearAllMocks();
    diceRoller.rollD20.mockReturnValue(15);
    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(1); // Goblin B

    const successRolls = rollRows();
    expect(successRolls).toHaveLength(1);
    expect(successRolls[0]).toEqual(expect.objectContaining({
      type: 'roll',
      rollType: 'save',
      characterName: 'Goblin B',
      attackerName: 'Attacker',
      saveResult: 'success',
      total: 17,
      rolls: [15],
      bonus: 2,
    }));
    expect(successRolls[0]).not.toHaveProperty('formula');
    assertNoDamageClaimRows();
    expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
    expect(entriesOf('condition')).toHaveLength(0);
  });

  it('player prompt lane: arming logs nothing; the resolved save row is attributed to the saving player on BOTH legs, zero damage claims', async () => {
    // Failure leg: the prompt arm rolls NO dice and logs NO row — the resolve
    // seam owns the row.
    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(2); // Player Ally rides the savePrompt lane — no auto-roll

    expect(diceRoller.rollD20).not.toHaveBeenCalled();
    expect(rollRows()).toHaveLength(0);

    const failedPromptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: failedPromptId, targetName: 'Player Ally', success: false, total: 10, roll: 8, saveBonus: 2 },
    }));

    await waitFor(() => expect(entriesOf('condition')).toHaveLength(1));
    const failureRolls = rollRows();
    expect(failureRolls).toHaveLength(1);
    expect(failureRolls[0]).toEqual(expect.objectContaining({
      type: 'roll',
      rollType: 'save',
      name: 'Necrotic Shroud',
      characterName: 'Player Ally',
      attackerName: 'Attacker',
      targetName: 'Player Ally',
      saveResult: 'failure',
      total: 10,
      rolls: [8],
      bonus: 2,
    }));
    expect(failureRolls[0]).not.toHaveProperty('formula');
    assertNoDamageClaimRows();

    // Success leg: same lane, successful save → the save row still lands under
    // the player's name; no condition is applied or logged.
    vi.clearAllMocks();
    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(2); // Player Ally

    const savedPromptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: savedPromptId, targetName: 'Player Ally', success: true, total: 16, roll: 14, saveBonus: 2 },
    }));

    await waitFor(() => expect(rollRows()).toHaveLength(1));
    const successRolls = rollRows();
    expect(successRolls).toHaveLength(1);
    expect(successRolls[0]).toEqual(expect.objectContaining({
      type: 'roll',
      rollType: 'save',
      characterName: 'Player Ally',
      attackerName: 'Attacker',
      saveResult: 'success',
      total: 16,
      rolls: [14],
      bonus: 2,
    }));
    expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
    expect(entriesOf('condition')).toHaveLength(0);
    assertNoDamageClaimRows();
  });
});