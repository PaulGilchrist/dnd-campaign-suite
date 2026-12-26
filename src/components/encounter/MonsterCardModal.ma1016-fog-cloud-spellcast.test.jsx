// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1016 modal seam: handleSpellCast forks the innate utility row
// (Ice Mephit "Fog Cloud", real monsters.json bytes: spellcasting_ability
// + numeric uses:1/maxUses:1 MA-0633 shape, usage "1/Day" on the FIELD —
// so the modal's own description-parsing spellUsesGate is a deliberate
// passthrough) to resolveUtilitySpellCastRow BEFORE the invisibility ender
// and BEFORE the block-save fork — routing the save seam here would spend
// then resolve "DC Unknown" (§218/§860; spell_save_dc never reaches the
// save DC). This lane pins the chip→modal WIRING through the real row:
// spend identity (press 1 spends the 1/Day via spendMonsterAbilityUse,
// monsterSpellUses {'Fog Cloud':1}, no monsterRecharge key — that economy
// is MA-1014 ice wall's), the B4-5 lastSpellCast stamp, the advisory cast
// resolved with the real spell ("(Charisma)" parenthetical, no fabricated
// save DC), and the live-store uses gate (press 2 refuses via the SERVICE
// numeric gate through the modal runtime store: mc-prerequisite-refusal
// popup + fog_cloud_refused log, zero extra records — §57). Advisory COPY
// is NOT re-pinned here: monsterUtilitySpellCast.ma1016 (service) holds the
// verbatim advisory/refusal strings. The press-2 + GM-cleared-uses re-arm
// share one lifecycle test: the service fog test has no recovered-row test
// (§70 rest-rearm stays GM-enforced), and the re-armed press must NOT emit
// a second refusal. Usage parse: monsterAbilityUses.test.js; chip spent
// state: MonsterAction.ma1016-fog-cloud-chip.test.jsx. Dead-mock purge per
// #677 utility-lane map — diceRoller/sanitize/mapsService/abilityLookup/
// conditionEffects/damageUtils/rangeValidation empirically inert on this
// path.
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));

// Disk-faithful: the utility row is actions[1] on the real ice-mephit bytes.
const FOG_ROW = monsters.find(m => m.index === 'ice-mephit').actions[1];
const MONSTER_NAME = 'Ice Mephit 1';

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn((version) => Promise.resolve(version === '2024' ? [] : spells5e)),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _rollAttack = vi.fn();
  const _rollSavingThrow = vi.fn();
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  const mockHook = vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: _setPopupHtml,
    rollAttack: _rollAttack,
    rollDamage: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: _rollSavingThrow,
    rollSkillCheck: vi.fn(),
    rollInitiative: vi.fn(),
    quickRollPlayerSave: vi.fn(),
  }));
  return { default: mockHook, _rollAttack, _rollSavingThrow, _setPopupHtml };
});

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => { store[`${characterKey}.${propertyName}`] = value; return Promise.resolve(); }),
    getRuntimeValue: vi.fn((characterKey, propertyName) => store[`${characterKey}.${propertyName}`] ?? null),
    useRuntimeValue: vi.fn((characterKey, propertyName) => store[`${characterKey}.${propertyName}`] ?? null),
  };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
}));

import { addEntry } from '../../services/ui/logService.js';
import { _rollAttack, _rollSavingThrow, _setPopupHtml } from '../../hooks/combat/useLoggedDiceRoll.js';

function chip() {
  return [...document.querySelectorAll('.mc-dice-link-spell')].find(el => el.textContent.includes('Fog Cloud'));
}

function abilityUses(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use' && e.abilityName === name);
}

function refusals() {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.automationType === 'fog_cloud_refused');
}

function writes(key) {
  return runtime.setRuntimeValue.mock.calls.filter(c => c[1] === key);
}

async function pressChip() {
  await act(async () => { fireEvent.click(chip()); });
}

function renderMephit() {
  const m = makeMonster({ name: 'Ice Mephit', ability_score_modifiers: { ...makeMonster().ability_score_modifiers, cha: 1 }, actions: [FOG_ROW] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: 'elemental', targetName: 'Bandit', ac: 15, currentHp: 21, maxHp: 21, conditions: [] },
    { name: 'Bandit', type: 'player', ac: 12, currentHp: 11, maxHp: 11, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

describe('MA-1016 modal: Fog Cloud chip → 1/Day-gated advisory cast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('first press routes the chip through the utility fork: spends the 1/Day, logs spend-then-advisory, stamps B4-5 lastSpellCast — no save/attack/recharge route', async () => {
    renderMephit();
    await waitFor(() => expect(chip()).toBeTruthy());
    await pressChip();
    await waitFor(() => expect(abilityUses('Fog Cloud').length).toBe(2));

    // Spend identity: the 1/Day landed under monsterSpellUses; no recharge
    // key is touched (that economy is MA-1014 ice wall's).
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Fog Cloud': 1 });
    expect(runtime.store[`${MONSTER_NAME}.monsterRecharge`] ?? null).toBeNull();

    // Ordered spend-then-advisory; the modal resolved the REAL spell — the
    // "(Charisma)" parenthetical proves the spellcasting_ability lookup and
    // no "spell save DC" is fabricated (§218/§860 anti-"DC Unknown").
    expect(abilityUses('Fog Cloud')[0].description).toMatch(/1 use spent, 0 left today/);
    const cast = abilityUses('Fog Cloud')[1];
    expect(cast.description).toContain('Fog Cloud');
    expect(cast.description).toContain('(Charisma)');
    expect(cast.description).not.toMatch(/spell save DC/);

    // B4-5: the utility cast stamps the campaign cast-event record (#789
    // shape — the gate's second leg; monster utility casts were invisible to
    // it pre-fix). Cold board cache → round 1.
    expect(runtime.store['campaign.lastSpellCast']).toEqual({
      casterName: MONSTER_NAME, spellName: 'Fog Cloud', round: 1, timestamp: expect.any(Number),
    });

    // The save/attack fork never ran — routing this row there would spend
    // the use and then resolve "DC Unknown".
    expect(_rollSavingThrow).not.toHaveBeenCalled();
    expect(_rollAttack).not.toHaveBeenCalled();
  });

  it('uses-gate lifecycle: exhausted press refuses (popup + fog_cloud_refused, zero extra records); GM-cleared uses re-arm a fresh spend with no second refusal', async () => {
    renderMephit();
    await waitFor(() => expect(chip()).toBeTruthy());
    await pressChip();
    await waitFor(() => expect(abilityUses('Fog Cloud').length).toBe(2));

    // Exhausted: the service numeric gate reads the modal runtime store.
    await pressChip();
    await waitFor(() => expect(refusals().length).toBe(1));
    expect(abilityUses('Fog Cloud').length).toBe(2); // no second spend/cast record
    expect(_setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('mc-prerequisite-refusal'));
    // Zero-extra-records (§57): the refusal press wrote no spend and stamped
    // nothing (the proceeding-face principle — only proceeding presses stamp).
    expect(writes('monsterSpellUses')).toHaveLength(1);
    expect(writes('lastSpellCast')).toHaveLength(1);

    // Restored uses (long rest, GM-cleared): the gate reads the store live
    // per press, so the row casts again with a fresh spend and NO second refusal.
    runtime.store[`${MONSTER_NAME}.monsterSpellUses`] = {};
    await pressChip();
    await waitFor(() => expect(abilityUses('Fog Cloud').length).toBe(4));
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Fog Cloud': 1 });
    expect(refusals().length).toBe(1);
    // B4-5: two proceeding presses stamp twice.
    expect(writes('lastSpellCast')).toHaveLength(2);
  });
});