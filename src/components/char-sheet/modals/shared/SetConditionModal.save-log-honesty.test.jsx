// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Regression lock for bug-setconditionmodal-saves-logged-as-caster-damage-rolls:
// a condition-only SetConditionModal save (Celestial Revelation → Necrotic
// Shroud, Abjure Foes, Nature's Wrath …) rolls NO damage, yet every resolution
// used to write a `type:'roll'` row with rollType 'save-damage' under the
// CASTER's name carrying the TARGET's save total and save formula — the
// chronicle claimed "AasimarTest rolls Necrotic Shroud damage: 21 (1d20+10)".
// Locks on both save legs and both lanes (NPC auto-roll + player prompt):
//  • the resolution row is rollType 'save', attributed to the creature MAKING
//    the save (describeSaveRoll lane; caster rides attackerName),
//  • ZERO rows carry a damage-class rollType (or damage totals/formulas),
//  • the honest `condition` row still lands on the failure leg.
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

  it('NPC failed save: one honest save row attributed to the target, no damage claim, condition row lands', () => {
    diceRoller.rollD20.mockReturnValue(5); // 5 + 2 = 7 < DC 14 → fails, frightened lands

    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(1); // Goblin B (wis +2)

    const rolls = rollRows();
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toEqual(expect.objectContaining({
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
    expect(rolls[0]).not.toHaveProperty('formula');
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
  });

  it('NPC successful save: the save row is still attributed to the target and nothing claims a damage roll', () => {
    diceRoller.rollD20.mockReturnValue(15); // 15 + 2 = 17 ≥ DC 14 → saves

    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(1); // Goblin B

    const rolls = rollRows();
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toEqual(expect.objectContaining({
      rollType: 'save',
      characterName: 'Goblin B',
      attackerName: 'Attacker',
      saveResult: 'success',
      total: 17,
      bonus: 2,
    }));
    assertNoDamageClaimRows();
    expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
    expect(entriesOf('condition')).toHaveLength(0);
  });

  it('player prompt resolution: save row attributed to the saving player, no damage claim, condition row lands', async () => {
    render(<SetConditionModal {...makeProps()} />);
    selectAndConfirm(2); // Player Ally rides the savePrompt lane — no auto-roll

    expect(diceRoller.rollD20).not.toHaveBeenCalled();
    // Arm time logs nothing on this lane (the resolve seam owns the row).
    expect(rollRows()).toHaveLength(0);

    const promptId = savePromptService.sendSavePrompt.mock.calls[0][1].promptId;
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId, targetName: 'Player Ally', success: false, total: 10, roll: 8, saveBonus: 2 },
    }));

    await waitFor(() => expect(entriesOf('condition')).toHaveLength(1));
    const rolls = rollRows();
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toEqual(expect.objectContaining({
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
    expect(rolls[0]).not.toHaveProperty('formula');
    assertNoDamageClaimRows();
  });
});
