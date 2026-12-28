// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:42:53
// S296 (owner ruling 2026-12-23 — Class C family-extension of S287, #1351):
// Magical Ambush picker-route pins. S287 built the overlay-armed fold
// (aoeService processAoeNpcs + sendAoePlayerSaves); THE SAME bug family
// persisted here — the picker lane's disadvantage legs (computeNpcSave +
// promptDisadvantage) read the heightenTarget picker + corona + rider/ability
// te and NEVER consulted the Magical Ambush cast-seam signal, so the rogue's
// own subclass feature did not auto-disadvantage the affected targets.
//
// The signal (stamped at the execution/index.js CLA-219 chokepoint, threaded
// by savePath's buildSaveAttackAoePopup) folds per-creature via
// ambushDisadvantagesCreature — the resolver's own unit lives in
// hiddenStateService.test.js; these pins prove the MODAL lanes consume it:
//   2024 { mode:'invisible', armed }  → armed disadvantages EVERY creature.
//   2014 { mode:'hidden', hiddenFromAll, hiddenFrom } → only the covered
//       observers (per-observer hidden state).
// Book text both rulesets: "any saving throw it makes against the spell" —
// the picker forces exactly those, on BOTH the NPC save lane and the player
// prompt lane (Sage Advice 2017: area saves included).
//
// Harness mirrors SaveAttackAoeModal.corona.test.jsx (same family kit, real
// mount). One test per signal shape, each asserting both lanes:
//   absent → byte-inert control · universal shapes (2024 armed, 2014
//   hidden-from-all) → every creature pays · armed:false → byte-inert ·
//   2014 hidden-from-cover → only the covered observer pays.
//
// RNG — BRANCH-SEMANTICS proof, draw-order-independent. computeNpcSave draws
// two consecutive dice (raw1, raw2) then keeps min() ONLY when the disadvantage
// branch is live, else raw1. The position-independent alternating stream hands
// every target one 0.95 (→20) and one 0.05 (→2) per consecutive pair, so each
// target's saveRawRolls is always the distinct pair {20, 2}. The proof of the
// fold is therefore WHICH die is kept:
//   disadvantage live → saveRoll === min(raw1, raw2) === 2, mode 'disadvantage'
//       (a would-be 20 save flips to a failing 2 — the outcome face)
//   disadvantage off  → saveRoll === raw1 (first die), mode 'normal'.
// A mutant that un-threads the signal from either lane, truthiness-checks the
// signal object, ignores armed/hiddenFromAll/hiddenFrom, or drops the min()
// branch reddens these pins.

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules (same family kit as corona.test.jsx) ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin One', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Goblin Two', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
      { name: 'Player Two', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
    ],
  })),
  getCombatContext: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// Active-map loader the corona gate uses — no aura bearer in this rig, so the
// gate stays inert (activeMapName null → loadMapData never called). The rest
// of the module stays real (importActual spread — family rec :50 partial-mock
// rule).
vi.mock('../../../../services/maps/mapsService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadMapData: vi.fn(() => Promise.resolve(null)),
}));

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';

// ── Fixtures ──

const baseProps = {
  action: { name: 'Fireball', automation: { scaling: { damage: '8d6' } } },
  playerStats: { name: 'Cleric1', level: 12 },
  campaignName: 'test-campaign',
  range: 20,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

// S287 signal shapes (produced by the execution/index.js resolver
// discriminant; consumed here pure — zero store reads).
const INVISIBLE_ARMED = { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] };
const INVISIBLE_DISARMED = { mode: 'invisible', armed: false, hiddenFromAll: false, hiddenFrom: [] };
const HIDDEN_FROM_ALL = { mode: 'hidden', armed: false, hiddenFromAll: true, hiddenFrom: [] };
const hiddenFrom = (...names) => ({ mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: names });

function checkboxFor(name) {
  const row = [...document.querySelectorAll('.secondary-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

function pick(...names) {
  names.forEach(n => fireEvent.click(checkboxFor(n)));
  const confirmBtn = screen.getByRole('button', { name: new RegExp(`Fireball \\(${names.length}\\)`) });
  return act(async () => {
    fireEvent.click(confirmBtn);
  });
}

function saveDamageLog(targetName) {
  const logs = logService.addEntry.mock.calls
    .map(c => c[1])
    .filter(e => e && e.rollType === 'save-damage' && e.targetName === targetName);
  expect(logs, targetName).toHaveLength(1);
  return logs[0];
}

function promptFor(targetName) {
  const call = savePromptService.sendSavePrompt.mock.calls.find(c => c[1].targetName === targetName);
  expect(call, targetName).toBeTruthy();
  return call[1];
}

// Branch-semantics assertions — draw-order-independent (see header).
function expectDisadvantaged(log) {
  expect(log.saveRawRolls.slice().sort((a, b) => a - b)).toEqual([2, 20]); // the distinct pair
  expect(log.mode).toBe('disadvantage');
  expect(log.saveRoll).toBe(Math.min(...log.saveRawRolls)); // min kept — the branch fired
  expect(log.saveRoll).toBe(2);
  expect(log.saveResult).toBe('failure'); // 2+2 < DC 15
}

function expectNormal(log) {
  expect(log.saveRawRolls.slice().sort((a, b) => a - b)).toEqual([2, 20]); // the distinct pair
  expect(log.mode).toBe('normal');
  expect(log.saveRoll).toBe(log.saveRawRolls[0]); // first die kept — NO min logic
}

// ── RNG stream — position-independent alternating (call 1 → 0.95 → 20, call 2 → 0.05 → 2, …) ──

let randomSpy;
let callCount;

beforeEach(() => {
  vi.clearAllMocks();
  callCount = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => (callCount++ % 2 === 0 ? 0.95 : 0.05));
  diceRoller.rollExpression.mockImplementation(() => ({ total: 12, rolls: [12], modifier: 0 }));
  // No active map, no targetEffects, no activeConditions — the ambush signal
  // is the ONLY disadvantage source under test.
  useRuntimeState.getRuntimeValue.mockImplementation(() => null);
});

afterEach(() => randomSpy.mockRestore());

// ── Tests ──

describe('SaveAttackAoeModal - Magical Ambush picker route (S296)', () => {
  it('no signal (honest absence): both lanes byte-inert — NPC keeps the first die (20, the save passes), prompt disadvantage:false', async () => {
    render(<SaveAttackAoeModal {...baseProps} />);
    await pick('Goblin One', 'Player One');
    const log = saveDamageLog('Goblin One');
    expectNormal(log);
    expect(log.saveRoll).toBe(20); // first die of the deterministic pair
    expect(log.saveResult).toBe('success'); // 20+2 >= DC 15
    expect(promptFor('Player One').disadvantage).toBe(false);
  });

  it.each([
    ['2024 invisible armed', INVISIBLE_ARMED],
    ['2014 hidden-from-all', HIDDEN_FROM_ALL],
  ])('%s universal shape: EVERY creature pays on both lanes — NPC would-be 20 save flips to a failing 2, every prompt disadvantage:true', async (_label, magicalAmbush) => {
    render(<SaveAttackAoeModal {...baseProps} magicalAmbush={magicalAmbush} />);
    await pick('Goblin One', 'Goblin Two', 'Player One', 'Player Two');
    expectDisadvantaged(saveDamageLog('Goblin One'));
    expectDisadvantaged(saveDamageLog('Goblin Two'));
    expect(promptFor('Player One').disadvantage).toBe(true);
    expect(promptFor('Player Two').disadvantage).toBe(true);
  });

  it('2024 disarmed (armed:false): both lanes byte-inert — NPC stays on the first-die (normal) branch, prompt disadvantage:false', async () => {
    render(<SaveAttackAoeModal {...baseProps} magicalAmbush={INVISIBLE_DISARMED} />);
    await pick('Goblin One', 'Player One');
    expectNormal(saveDamageLog('Goblin One'));
    expect(promptFor('Player One').disadvantage).toBe(false);
  });

  it('2014 hidden-from-cover: ONLY the covered observer pays — on both lanes the uncovered creature stays normal/false', async () => {
    render(<SaveAttackAoeModal {...baseProps} magicalAmbush={hiddenFrom('Goblin One', 'Player One')} />);
    await pick('Goblin One', 'Goblin Two', 'Player One', 'Player Two');
    expectDisadvantaged(saveDamageLog('Goblin One'));
    expectNormal(saveDamageLog('Goblin Two'));
    expect(promptFor('Player One').disadvantage).toBe(true);
    expect(promptFor('Player Two').disadvantage).toBe(false);
  });
});
