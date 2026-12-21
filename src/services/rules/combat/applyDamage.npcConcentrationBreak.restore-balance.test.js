// @maintained-by-ai 2026-12-20
// Owns the Restore Balance (CLA-295, owner ruling 2026-12-20 B4-2) seam of
// applyDamage.handleNpcConcentrationBreak: the NPC concentration auto-roll
// (the NPC counterpart of the GM concentration seam #858 gated in
// createConcentrationHandlers.js), so an armed holder within 60 ft who can see
// the roller cancels the save's forced mode to a single normal d20 — the same
// consumeArmedRestoreBalance 'save' idiom as the two #777 save lanes.
// #974/F30 (owner ruling 2026-12-21): this lane's dice now CARRY a collected
// advantage source (the trigger-aware home for the 2014 War Caster face — the
// census faces are pinned in applyDamage.npcConcentrationAdvanced.test.js), so
// the consult gates on the EFFECTIVE forced mode — the breaker disadvantage
// (static concentration_breaker OR the live MA-0038 te) OR a collected
// advantage source — mirroring #969's resolveEffectiveConcentrationMode seam
// shape. A normal concentration save (neither flag) NEVER spends the reaction.
// All-or-nothing (B4-2): on consumption BOTH the flag and the sources clear,
// and the roll + the log mode resolve from the EFFECTIVE flags (a consumed save
// never rolls/logs 'advantage'/'disadvantage'). The Dragon constellation floor
// is a minimum-roll mechanic, not adv/dis — never consumed. The consume owns
// the campaign-log row (restoreBalanceState.test.js) — this lane stamps NO
// second row. Owned ELSEWHERE: the lane's advantage-arming/Relentless-Hunter/
// state canon + the F30 census faces (applyDamage.npcConcentrationAdvanced.
// test.js — its pins ride the consume-miss bytes, no armed holder in its store
// stub); the MA-0038 te attribution face (its own pins there).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { rollConcentrationSave } from '../../combat/concentration/concentrationRules.js';
import { addEntry } from '../../ui/logService.js';
import { consumeArmedRestoreBalance } from '../../combat/restoreBalanceState.js';

// ── Mocks (the npcConcentrationAdvanced graph set + the B4-2 seam mock) ─────

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001') } }));

vi.mock('../../automation/handlers/spells/tashasLaughterHandler.js', () => ({
  processTashasLaughterRepeatSave: vi.fn(),
  handle: vi.fn(),
}));

vi.mock('./rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 30),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

global.fetch = vi.fn(() => new Promise(() => {}));

// ── Helpers (the npcConcentrationAdvanced fixture shapes) ───────────────────

const CAMPAIGN = 'TestCampaign';
const ROLL_SUCCESS = { success: true, roll: 10, total: 10 };

function makeCreature(name, currentHp, extra = {}) {
  return {
    name,
    type: 'monster',
    maxHp: currentHp,
    currentHp,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
    ...extra,
  };
}

function makeCharacter(name, { level = 1, className = 'Fighter', features = [], saveModifiers } = {}) {
  const character = {
    name,
    level,
    computedStats: {
      resistances: [],
      immunities: [],
      class_levels: [{ level, features }],
      equipment: [],
      characterAdvancement: [],
      allFeatures: features,
      automation: { passives: [] },
      class: { name: className, class_levels: [{ level, features }] },
    },
  };
  if (saveModifiers) character.saveModifiers = saveModifiers;
  return character;
}

// Runtime store stub keyed `${name}.${key}` — keys not listed return undefined.
function stubRuntime(currentHp, overrides = {}) {
  getRuntimeValue.mockReset();
  getRuntimeValue.mockImplementation((name, key) => {
    const composite = `${name}.${key}`;
    if (composite in overrides) return overrides[composite];
    if (key in overrides) return overrides[key];
    if (key === 'currentHitPoints') return currentHp;
    if (key === 'activeConditions') return [];
    return undefined;
  });
}

function apply(cs, targetName, damage, options = {}) {
  return applyDamageToTarget(cs, targetName, damage, ['Slashing'], {
    campaignName: CAMPAIGN,
    characters: [makeCharacter(targetName)],
    ...options,
  });
}

function concentrator(name = 'Orc') {
  return makeCreature(name, 30, { concentration: { spell: 'Haste', dc: 10 } });
}

// #974/F30: a holder carrying the 2014 damage-scoped advantage face — the
// trigger-aware home's census source. The consult gates on it too (an
// advantage source is a dice-forcing mode like the breaker disadvantage).
function concentratorWithFace(name = 'Orc') {
  return makeCreature(name, 30, {
    concentration: { spell: 'Haste', dc: 10 },
    saveModifiers: [{ source: 'War Caster', target: 'saving_throw', condition: 'concentration_spell_damage', effect: 'advantage', abilities: ['Constitution'] }],
  });
}

// The save-honest consult argument shape: campaign, the live combat summary
// (the SAME reference applyDamageToTarget holds), the ROLLER, the check's
// identity ('Concentration' — the #858 concentration-lane vocabulary),
// rollType 'save'.
function expectedConsumeArgs(cs) {
  return [CAMPAIGN, cs, 'Orc', 'Concentration', 'save'];
}

function rollSaveMode() {
  return addEntry.mock.calls.find(call => call[1]?.type === 'roll' && call[1]?.name === 'Concentration Save')?.[1]?.mode;
}

beforeEach(() => {
  vi.clearAllMocks();
  rollConcentrationSave.mockReturnValue(ROLL_SUCCESS);
  // clearAllMocks does not reset implementations — pin the no-holder default.
  consumeArmedRestoreBalance.mockResolvedValue(null);
});

describe('Restore Balance seam in handleNpcConcentrationBreak (CLA-295, B4-2)', () => {
  it('MA-0038 te breaker + armed holder ⇒ the WHOLE roll forces to normal (roll + log mode)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const orc = concentrator();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30, { 'campaign.targetEffects': [{ target: 'Orc', effect: 'concentration_disadvantage', source: 'Adult Black Dragon', actionName: 'Cloud of Insects' }] });

    await apply(cs, 'Orc', 10);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    // All-or-nothing: the one forced flag clears — a plain d20.
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, false, false, false);
    // The log mode resolves from the EFFECTIVE flag — a consumed save never
    // logs 'disadvantage'.
    expect(rollSaveMode()).toBe('normal');
  });

  it('static concentration_breaker + armed holder ⇒ the WHOLE roll forces to normal', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const orc = concentrator();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30);

    await apply(cs, 'Orc', 10, {
      attackerName: 'Goblin Boss',
      characters: [
        makeCharacter('Orc'),
        makeCharacter('Goblin Boss', { saveModifiers: [{ condition: 'concentration_breaker', effect: 'disadvantage' }] }),
      ],
    });

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, false, false, false);
    expect(rollSaveMode()).toBe('normal');
  });

  it('breaker + consume miss ⇒ the computed mode stands (reaction stays armed)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const orc = concentrator();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30, { 'campaign.targetEffects': [{ target: 'Orc', effect: 'concentration_disadvantage', source: 'Adult Black Dragon' }] });

    await apply(cs, 'Orc', 10);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, false, true, false);
    expect(rollSaveMode()).toBe('disadvantage');
  });

  it('normal concentration save ⇒ never consults Restore Balance — the reaction stays armed', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const orc = concentrator();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30);

    await apply(cs, 'Orc', 10);

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, false, false, false);
  });

  it('the Dragon constellation floor is a minimum-roll mechanic, not adv/dis — never consumed (rides the effective flag)', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const orc = concentrator();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30, {
      'Orc.activeBuffs': [{ name: 'Starry Form', constellation: 'Dragon' }],
      'campaign.targetEffects': [{ target: 'Orc', effect: 'concentration_disadvantage', source: 'Adult Black Dragon' }],
    });

    await apply(cs, 'Orc', 10);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    // The floor flag rides untouched; only the forced disadvantage clears.
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, true, false, false);
  });

  // ── #974/F30: the consult now gates on the EFFECTIVE forced mode — a
  // collected advantage source is dice-forcing like the breaker disadvantage,
  // so it is consulted + consumed all-or-nothing (B4-2: BOTH the flag and the
  // sources clear). The census faces themselves are pinned in
  // applyDamage.npcConcentrationAdvanced.test.js; these pins own the consume
  // seam's interaction with the threaded advantage. ──

  it('F30: advantage-only save + armed holder ⇒ consults; consumption clears the sources — plain d20, mode normal', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const orc = concentratorWithFace();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30);

    await apply(cs, 'Orc', 10);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    // All-or-nothing: the sources clear — a plain d20, never 'advantage'.
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, false, false, false);
    expect(rollSaveMode()).toBe('normal');
  });

  it('F30: advantage-only save + consume miss ⇒ the roll CARRIES the advantage and logs mode advantage', async () => {
    consumeArmedRestoreBalance.mockResolvedValue(null);
    const orc = concentratorWithFace();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30);

    await apply(cs, 'Orc', 10);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    // THE ruling face: the threaded advantage survives a consume miss.
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, false, false, true);
    expect(rollSaveMode()).toBe('advantage');
  });

  it('F30: breaker + advantage sources + armed holder ⇒ consumption clears the flag AND the sources — plain d20, mode normal', async () => {
    consumeArmedRestoreBalance.mockResolvedValue('ArmedHolder');
    const orc = concentratorWithFace();
    const cs = { round: 1, creatures: [orc] };
    stubRuntime(30, { 'campaign.targetEffects': [{ target: 'Orc', effect: 'concentration_disadvantage', source: 'Adult Black Dragon' }] });

    await apply(cs, 'Orc', 10);

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(...expectedConsumeArgs(cs));
    // B4-2 all-or-nothing: both forced inputs clear — a plain d20.
    expect(rollConcentrationSave).toHaveBeenCalledWith(0, 10, false, false, false);
    expect(rollSaveMode()).toBe('normal');
  });
});