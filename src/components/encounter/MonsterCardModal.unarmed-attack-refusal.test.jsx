// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:16:43
// TA-1116 (2026-11-16): an attack chip pressed on a monster card with NO armed
// target used to roll real dice, log a dangling `roll attack` row missing
// targetName/hit, and pop a verdict-less panel. The press now refuses LOUD
// through the MA-0049 no-target popup lane with ZERO roll dispatch, ZERO
// campaign-log rows and ZERO runtime writes.
// Ownership (2026-12-28 trim): this file owns the modal ATTACK-CHIP unarmed
// refusal WIRING — the popup lands as a plain string (the sheet lane's
// { html, armTargetName} deep-link face belongs to refuseUnarmedAttackPress),
// names the attacker's BOARD row + the pressed action, carries the modal-header
// DEFAULT hint (not the sheet override) and the attack-noun copy, and nothing
// else fires. The refusal COPY bytes are byte-pinned in
// services/combat/noTargetRefusal.test.js; the sheet-seam wiring (refusal
// before hostile-action ends, <slug>_refused log row, gate-inert paths) by
// hooks/combat/useLoggedDiceRollAttack.no-target-refusal.test.js; the modal
// spell-cast refusal lane by ma1150-merfolk-wavebender-spellcasting.test.jsx;
// the map-pending silent refusal by first-press-map-gate.test.jsx. The ARMED
// press dispatch (one rollAttack with targetName/attackerName/autoDamageFormula,
// no refusal popup) is owned by attack-logic.test.jsx + auto-damage-roll.test.jsx
// — the armed leg formerly living here was removed as redundant: every armed
// sibling press fails if the gate ever misfires (rollAttack never fires).
// Harness mirrors MonsterCardModal.ma1569-swarm-of-stirges-proboscises.test.jsx
// (same mock family; the useLoggedDiceRoll stub exposes _rollAttack/_setPopupHtml).
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _rollAttack = vi.fn();
  const _rollDamage = vi.fn().mockResolvedValue();
  const _setPopupHtml = vi.fn((val) => { _popupHtml = typeof val === 'function' ? val(_popupHtml) : val; });
  return {
    default: vi.fn(() => ({
      get popupHtml() { return _popupHtml; },
      setPopupHtml: _setPopupHtml,
      rollAttack: _rollAttack,
      rollDamage: _rollDamage,
    })),
    _rollAttack,
    _setPopupHtml,
  };
});

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ attackAdvantageCount: 0, attackDisadvantageCount: 0 })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => {
  let _findCreatureReturn = null;
  return {
    extractDamageTypes: vi.fn(() => []),
    formatDamageTypes: vi.fn((types) => (types || []).join(', ') || ''),
    getTargetFromAttacker: vi.fn(() => null),
    getResistanceNotice: vi.fn(() => null),
    findCreatureByName: vi.fn(() => _findCreatureReturn),
    getCombatContext: vi.fn().mockResolvedValue(null),
    __setFindCreatureReturn(val) { _findCreatureReturn = val; },
  };
});

vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal', reason: '' })),
  getDistanceFeet: vi.fn(() => null),
  getNearestPlacedItem: vi.fn(() => null),
  rangeToFeet: vi.fn((range) => (typeof range === 'number' ? range : 5)),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMapData: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn().mockResolvedValue(),
}));

import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import * as damageUtils from '../../services/rules/combat/damageUtils.js';
import { addEntry } from '../../services/ui/logService.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const { _rollAttack: rollAttack, _setPopupHtml } = useLoggedDiceRoll;

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));

// Live-board fixture: the attacker's initiative row carries NO targetName and a
// valid target (Bandit 1) sits on the board — the refusal names the missing
// ARM, not a missing roster. The gate reads the attacker row through the
// findCreatureByName mock (set in renderGoblin), never this array directly.
const CREATURES = [
  { name: 'Goblin 1' },
  { name: 'Bandit 1', type: 'player', size: 'Medium' },
];

function renderGoblin() {
  const m = makeMonster({ name: 'Goblin', actions: monsters.find((mo) => mo.index === 'goblin').actions });
  damageUtils.__setFindCreatureReturn({ name: 'Goblin 1', conditions: [] });
  return render(<MonsterCardModal {...makeProps(m, { creatures: CREATURES, creatureName: 'Goblin 1' })} />);
}

function pressScimitarChip() {
  const row = Array.from(document.querySelectorAll('.mc-action')).find((a) => /^Scimitar/.test(a.textContent.trim()));
  expect(row, 'Expected a Scimitar action row').toBeTruthy();
  const chip = Array.from(row.querySelectorAll('.mc-dice-link')).find((el) => el.textContent.trim() === '+4');
  expect(chip, 'Expected Scimitar +4 dice link').toBeTruthy();
  fireEvent.click(chip);
}

beforeEach(() => {
  vi.clearAllMocks();
  // Reset the stub's popup state, then drop the reset call itself so press
  // assertions count ONLY the handler's setPopupHtml dispatches.
  _setPopupHtml(null);
  _setPopupHtml.mockClear();
});

describe('TA-1116 unarmed monster-card attack chip refuses loudly', () => {
  it('unarmed press → one string popup on the shared refusal lane (board-row name, pressed action, modal-header hint, attack copy), zero roll, zero log rows, zero runtime writes', () => {
    renderGoblin();
    pressScimitarChip();

    // Loud refusal in the shared popup lane — the modal attack lane keeps the
    // plain-STRING face (the sheet lane's { html, armTargetName} deep-link
    // object belongs to refuseUnarmedAttackPress, not here).
    expect(_setPopupHtml).toHaveBeenCalledTimes(1);
    const html = _setPopupHtml.mock.calls[0][0];
    expect(typeof html).toBe('string');
    expect(html).toContain('mc-no-target-refusal');
    // Wiring args, not copy (the bytes are byte-pinned in noTargetRefusal.test.js):
    // the attacker's BOARD row ('Goblin 1', not the bare 'Goblin') + the pressed
    // action; the modal-header DEFAULT hint (the full attack flow completes
    // inside the modal — XD-1116); the attack-noun copy ('No attack rolled' —
    // the save lane's AoE parenthetical never rides an attack chip).
    expect(html).toContain('Goblin 1 cannot use Scimitar');
    expect(html).toContain('Arm a target with the Target select at the top of this card');
    expect(html).toContain('No attack rolled, nothing spent.');

    // Zero dice, zero ledger rows, zero game-state writes.
    expect(rollAttack).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});