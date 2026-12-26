// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// MA-1673: Vrock "Spores" on the processSaveRoll seam — this row's unique
// clause contract at both lanes (NPC inline + player prompt). The monsters.json
// row (vrock.actions "Spores": Constitution DC 15, dc_success:"none", 1d10
// Poison, Poisoned fail-only) drives the context byte-for-byte: FAIL pays FULL
// 1d10 (rolled 7) + grants Poisoned; SUCCESS pays ZERO (fd 0) + no condition —
// closing the MV-20 half-default leak (§63/§456 family MA-0481/MA-0622/MA-0781)
// where the absent dc_success field defaulted 'half' and a saving throw SUCCESS
// still paid half. The player-lane payload assertion is this file's non-vacuity
// byte for the data: processPlayerSave forwards `context.dcSuccess || 'half'`,
// so a regressed or absent disk byte surfaces there as payload 'half'.
// Delegated coverage (sibling-grep verified, NOT re-pinned here): disk data lock
// (dc_success value + byte order + damage_type_primary) and compute-level
// arithmetic — services/rules/combat/vrock-spores-dc-success.test.js; generic
// half/none arithmetic — applyDamage.helpers.test.js; generic fail/success
// condition legs — saveProcessing.failed-save-conditions.test.js; the Stunning
// Scream twin row (MA-1674) + its 1/Day gate —
// encounters/monsterAbilityUses.vrock-stunning-scream.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = vi.hoisted(() => ({}));
const savePrompt = vi.hoisted(() => ({ next: null, lastPayload: null }));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
  setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
  default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

// Deterministic 1d10 = 7 (matches the live FAIL ledger byte: rolls [7]).
vi.mock('../../services/dice/diceRoller.js', () => ({
  rollExpression: () => ({ total: 7, rolls: [7], modifier: 0 }),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
  createSaveListener: (_campaign, payload) => {
    savePrompt.lastPayload = payload;
    return { payload, promise: Promise.resolve(savePrompt.next) };
  },
}));

vi.mock('../../services/ui/logService.js', () => ({ addEntry: () => Promise.resolve() }));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: async () => ({
    creatures: [
      { name: 'Vrock 1', type: 'npc', currentHp: 152, maxHp: 152, ac: 15, resistances: [], immunities: [] },
      { name: 'Bandit 1', type: 'npc', currentHp: 999, maxHp: 999, ac: 12, resistances: [], immunities: [] },
      { name: 'AasimarTest', type: 'player', currentHp: 999, maxHp: 999, ac: 19, resistances: [], immunities: [] },
    ],
  }),
  getCurrentCombatRound: () => 1,
  getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.hoisted(() => vi.fn(async (_cs, _t, fd) => ({ finalDamage: fd, newHp: 999 - fd })));

// applyDamage.js manual mock — folder idiom (importOriginal would pull the real
// 30+ module applyDamage graph; useLoggedDiceRollAttack.test.js:45). Both
// helpers byte-mirror the REAL semantics: normalizeSaveType full-word→abbr
// uppercase (applyDamage.js:116-129 — feeds the live consumeResistanceSaveBonus,
// unarmed-inert here), computeDamageAfterEvasion three-mode (§87/MA-0367:
// fail → raw, 'half' → floor, 'full' → raw, else → 0).
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  normalizeSaveType: (t) => {
    if (!t) return '';
    const upper = String(t).toUpperCase();
    return { STRENGTH: 'STR', DEXTERITY: 'DEX', CONSTITUTION: 'CON', INTELLIGENCE: 'INT', WISDOM: 'WIS', CHARISMA: 'CHA' }[upper] || upper;
  },
  computeDamageAfterEvasion: (raw, success, dcSuccess, evasionActive) => {
    if (evasionActive && dcSuccess === 'half') return success ? 0 : Math.floor(raw / 2);
    if (!success) return raw;
    if (dcSuccess === 'half') return Math.floor(raw / 2);
    if (dcSuccess === 'full') return raw;
    return 0;
  },
  applyDamageToTarget: (...a) => applyDamageToTarget(...a),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
  isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasIgnoreResistance: vi.fn(() => false),
  playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn(),
}));

import { processSaveRoll } from './saveProcessing.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const ATTACKER = 'Vrock 1';
const TARGET = 'Bandit 1';
const PLAYER = 'AasimarTest';

// Live disk row transport (post-fix). computeNpcSave reads FULL-word
// saveBonuses (§163); the damage type rides the disk's authored
// damage_type_primary "Poison" (S79/#1138 — prose anchor "1d10 Poison damage"
// still on the row; the value lock lives in vrock-spores-dc-success.test.js).
const sporesRow = monstersData.find(m => m.index === 'vrock').actions.find(a => a.name === 'Spores');

const sporesContext = (over = {}) => ({
  saveDc: sporesRow.save_dc,
  saveType: sporesRow.save_type,
  attackerName: ATTACKER,
  actionName: sporesRow.name,
  dcSuccess: sporesRow.dc_success,
  autoDamageFormula: sporesRow.damage_dice_primary,
  autoDamageDamageType: sporesRow.damage_type_primary,
  saveConditions: ['poisoned'],
  effectiveBonus: 0,
  ...over,
});

function runNpcSave({ success }) {
  const d20 = success ? 15 : 6;
  return processSaveRoll({
    rollType: 'save',
    target: { name: TARGET, type: 'npc' },
    characterName: TARGET,
    campaignName,
    context: { ...sporesContext(), effectiveD20: d20 },
    bonus: success ? 19 : -19,
    r1: d20, r2: d20,
    logEntry: vi.fn(),
    setPopupHtml: vi.fn(),
  });
}

// The player lane resolves via the save prompt (bonus/r1/r2 are ignored
// there — the prompt payload carries the outcome).
function runPlayerSave(saveResult) {
  savePrompt.next = saveResult;
  return processSaveRoll({
    rollType: 'save',
    target: { name: PLAYER, type: 'player' },
    characterName: PLAYER,
    campaignName,
    context: sporesContext(),
    bonus: 19, r1: 15, r2: 15,
    logEntry: vi.fn(),
    setPopupHtml: vi.fn(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
});

describe('MA-1673 processSaveRoll seam: Vrock Spores dc_success "none"', () => {
  it('NPC inline lane: FAIL pays FULL 1d10 (fd 7) + grants Poisoned; SUCCESS pays ZERO (fd 0) + grants no condition', async () => {
    const fail = await runNpcSave({ success: false });
    expect(fail.saveSuccess).toBe(false);
    expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(applyDamageToTarget.mock.calls[0][2]).toBe(7);
    // The disk row's damage_type_primary "Poison" must ride the apply call —
    // processSaveRoll forwards [damageType] as arg 4 (saveProcessing.js:2054).
    expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['Poison']);
    expect(runtimeStore[`${TARGET}.activeConditions`]).toContain('poisoned');

    // Fresh condition slate for the success face — the fail face's grant
    // persists in the shared runtime store between the two runs.
    delete runtimeStore[`${TARGET}.activeConditions`];

    const ok = await runNpcSave({ success: true });
    expect(ok.saveSuccess).toBe(true);
    expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
    expect(applyDamageToTarget.mock.calls[1][2]).toBe(0);
    expect((runtimeStore[`${TARGET}.activeConditions`] || [])).not.toContain('poisoned');
  });

  it('Player prompt lane: payload carries the row dc_success "none" (never the "half" default) on both faces; FAIL pays FULL (fd 7), SUCCESS pays ZERO (fd 0)', async () => {
    const fail = await runPlayerSave({ success: false, roll: 6, total: -13 });
    expect(savePrompt.lastPayload.dcSuccess).toBe('none');
    expect(fail.saveSuccess).toBe(false);
    expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(applyDamageToTarget.mock.calls[0][2]).toBe(7);

    const ok = await runPlayerSave({ success: true, roll: 15, total: 34 });
    expect(savePrompt.lastPayload.dcSuccess).toBe('none');
    expect(ok.saveSuccess).toBe(true);
    expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
    expect(applyDamageToTarget.mock.calls[1][2]).toBe(0);
  });
});
