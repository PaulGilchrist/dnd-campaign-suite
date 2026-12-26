// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1014 modal seam: handleSpellCast forks the spell_save_dc-only utility
// row (Ice Devil "Ice Wall") to resolveUtilitySpellCastRow BEFORE the
// invisibility ender and BEFORE the block-save fork — routing the save seam
// here would spend then resolve "DC Unknown" (§218/§860: spell_save_dc never
// reaches the save DC). This lane owns the chip→modal→seam press transport
// for the RECHARGE economy: real-row field→advisory wiring (DC 17/
// Intelligence from the row's fields, "Level 8 version." from the modal-side
// castLevel parse), the recharge spend + B4-5 cast-event stamp landing in the
// modal runtime store, second-press refusal transport (ice_wall_refused +
// mc-recharge-refusal, zero extra writes), no save/attack route, and no
// monsterSpellUses key (the row authors no N/Day tier). OWNED elsewhere, not
// re-driven here: resolver adjudication + advisory bytes verbatim incl. the
// §-ban/GM-places clauses (services/encounters/
// monsterUtilitySpellCast.ma1014-ice-wall.test.js), disk fingerprint + chip
// shapes (MonsterAction.ma1014-ice-wall-chip.test.jsx), the 1/Day sibling
// economy (MonsterCardModal.ma1016-fog-cloud-spellcast.test.jsx).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));

const ICE_DEVIL = monsters.find(m => m.index === 'ice-devil');
const ICE_WALL_ROW = ICE_DEVIL.actions.find(a => a.name === 'Ice Wall');
const MONSTER_NAME = 'Ice Devil 1';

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
  return [...document.querySelectorAll('.mc-dice-link-spell')].find(el => el.textContent.includes('Wall of Ice'));
}

function abilityUses(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use' && e.abilityName === name);
}

function renderDevil() {
  // No ability-score override on purpose: the advisory DC 17 is authored on
  // the row's spell_save_dc field — never ability arithmetic (§218 family).
  const m = makeMonster({ name: 'Ice Devil', actions: [ICE_WALL_ROW] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: 'fiend', targetName: 'Bandit', ac: 18, currentHp: 228, maxHp: 228, conditions: [] },
    { name: 'Bandit', type: 'player', ac: 12, currentHp: 11, maxHp: 11, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

describe('MA-1014 modal: Ice Wall chip → recharge-gated advisory cast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('first press spends recharge + logs the RAW advisory cast + B4-5 cast-event stamp, no save/attack route', async () => {
    renderDevil();
    await waitFor(() => expect(chip()).toBeTruthy());
    await act(async () => { fireEvent.click(chip()); });
    await waitFor(() => expect(abilityUses('Wall of Ice').length).toBe(1));
    expect(runtime.store[`${MONSTER_NAME}.monsterRecharge`]).toEqual({ 'Ice Wall': { recharged: false, threshold: 6 } });
    // B4-5: the utility cast stamps the campaign cast-event record (#789
    // shape — the gate's second leg; monster utility casts were invisible to
    // it pre-fix). Cold board cache → round 1.
    expect(runtime.store['campaign.lastSpellCast']).toEqual({
      casterName: MONSTER_NAME, spellName: 'Wall of Ice', round: 1, timestamp: expect.any(Number),
    });
    const cast = abilityUses('Wall of Ice')[0];
    // Row-authored fields (spell_save_dc 17 + spellcasting_ability) reach the
    // advisory verbatim — the fork, not the save seam, carries the DC.
    expect(cast.description).toContain('(spell save DC 17, Intelligence)');
    // modal-side castLevel parse (spellCastLevelFromSpellcasting on the row
    // text — the service test passes castLevel directly, so this parse is
    // pinned ONLY in this lane).
    expect(cast.description).toContain('Level 8 version.');
    // Advisory copy bytes (§-ban, GM-places clause) are service-owned and
    // pinned verbatim there — not re-driven here. The recharge spend record
    // ("Ice Wall") stays distinct from the cast record ("Wall of Ice").
    expect(abilityUses('Ice Wall').length).toBe(1);
    expect(_rollSavingThrow).not.toHaveBeenCalled();
    expect(_rollAttack).not.toHaveBeenCalled();
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`] ?? null).toBeNull();
  });

  it('spent row: second press refuses (popup + ice_wall_refused), zero extra records', async () => {
    renderDevil();
    await waitFor(() => expect(chip()).toBeTruthy());
    await act(async () => { fireEvent.click(chip()); });
    await waitFor(() => expect(abilityUses('Wall of Ice').length).toBe(1));
    await act(async () => { fireEvent.click(chip()); });
    await waitFor(() => expect(addEntry.mock.calls.map(c => c[1]).filter(e => e.automationType === 'ice_wall_refused')).toHaveLength(1));
    expect(abilityUses('Wall of Ice').length).toBe(1);
    expect(abilityUses('Ice Wall').length).toBe(1);
    expect(_setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('mc-recharge-refusal'));
    // B4-5: the refusal press stamps NOTHING — the single cast-event write is
    // the first (proceeding) press's (the proceeding-face principle).
    expect(runtime.setRuntimeValue.mock.calls.filter(c => c[1] === 'lastSpellCast')).toHaveLength(1);
    // Zero-spend ledger: the refusal also rewrites NOTHING on the recharge
    // map — the single monsterRecharge write is the first press's spend.
    expect(runtime.setRuntimeValue.mock.calls.filter(c => c[1] === 'monsterRecharge')).toHaveLength(1);
  });
});
