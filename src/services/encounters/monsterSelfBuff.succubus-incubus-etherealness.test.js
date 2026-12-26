// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1551: Succubus/Incubus "Etherealness" — rides the MA-0655/0780
// monster_self_buff seam: automation:{type:"monster_self_buff",
// effect:"ethereal", rounds:4800} (8 hours RAW sustain, §37 hours×600 —
// seam ROUND COUNTER, never wall-clock; the only Date.now() in play is the
// cosmetic log timestamp). RAW Etherealness is At Will → NO uses/maxUses
// authored → MA-0020 gate honestly null (§57; unlimited-row truth-table
// owned by monsterAbilityUses.test.js); the already-active te latch in the
// REAL targetEffects store is the only gate.
//
// LANE OWNERSHIP — ghost-ethereality.test.js cites this file as the
// byte-owner on the SAME `ethereal` effect key for: fiend prose branch of
// the shared ethereal grant note (#1145 — subject "the fiend", boundary
// "Ethereal Plane from the Material Plane, or vice versa", both derived
// from THIS row's own description), the `etherealness_refused` slug (§278,
// action-name-derived — distinct from the ghost's `ethereality_refused`),
// te stamp bytes, merged rounds:4800 clock (until:'rest'), zero-write
// census, PC decoy, popup copy, ability_use-absence. The ghost lane owns
// only the ghost-legit border prose + its own slug. te `ethereal` registry
// bytes → golden owner targetEffectDefinitions.test.js:120. Chip arming →
// MonsterAction.self-buff.test.jsx. Draining Kiss twin save bytes
// (save_dc/save_type/rider) are re-pinned here per delegation from
// MonsterCardHelpers.ma1547-draining-kiss.test.js — they stay intact (§543).
//
// TWO-CARD ADJUDICATION (#903/#1086): disk carries ONE lane card here —
// index 'succubus-incubus' (name "Succubus/Incubus") owns the Etherealness
// self-buff row; the separate 'succubus'/'incubus' cards have NO
// Etherealness row on disk (their lanes live in MonsterAction.ma1546 Charm
// and MonsterCardHelpers.ma1547 Draining Kiss). No it.each — one by-name
// disk pin, honest.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
} from './monsterSelfBuff.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs, expirations } = vi.hoisted(() => ({ store: {}, logs: [], expirations: [] }));
const TE_KEY = 'campaign|targetEffects|test-campaign';

// Store-faithful runtime (#1137): plain KV semantics only — the REAL
// registerTargetEffect/getActiveTargetEffect from targetEffectDefinitions.js
// run on top of it, so the already-active latch is store-backed, not an
// injected fixture (#949).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (scope, key, campaign) => store[`${scope}|${key}|${campaign}`],
  setRuntimeValue: (scope, key, value, campaign) => {
    store[`${scope}|${key}|${campaign}`] = value;
    return Promise.resolve();
  },
  getAllStoreKeys: () => [],
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: (campaign, entry) => {
    logs.push(entry);
    return Promise.resolve();
  },
}));
// addExpiration recorder: the expirationQueue consumer lane owns its own
// tests; here the exact clock stamp IS the contract.
vi.mock('../../services/rules/effects/expirations.js', () => ({
  addExpiration: (entry) => { expirations.push(entry); },
  KEY: 'pendingExpirations',
}));

const succubus = monstersData.find(m => m.index === 'succubus-incubus');
const ETHEREALNESS_ROW = succubus.actions.find(a => a.name === 'Etherealness');
const ETHEREALNESS_DESC = 'The fiend magically enters the Ethereal Plane from the Material Plane, or vice versa.';

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
  expirations.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-1551 Succubus/Incubus Etherealness disk row (by name) — At Will, honestly ungated', () => {
  it('disk row authors the monster_self_buff automation verbatim (no uses/maxUses) — exactly one self-buff row on the card', () => {
    expect(succubus?.name).toBe('Succubus/Incubus');
    // Full-row verbatim (#1142 shape, twin-consistent): name/description/
    // automation byte-preserved with NO extra keys — uses/maxUses absent,
    // At Will on this stat block.
    expect(ETHEREALNESS_ROW).toEqual({
      name: 'Etherealness',
      description: ETHEREALNESS_DESC,
      automation: { type: 'monster_self_buff', effect: 'ethereal', rounds: 4800 },
    });
    // The row predicate + rounds read are NOT re-asserted here: the verbatim
    // pin + the exactly-once filter below own the predicate (press 1's
    // rounds:4800 return + te/clock stamps own the read; base + imp lanes
    // pin the predicate/reader semantics on synthetic rows).
    // Discriminator exactly-once PER CARD (#1086): automation rides
    // Etherealness only — sibling rows (Claw/Charm/Draining Kiss) stay inert.
    expect(succubus.actions.filter(isMonsterSelfBuffRow).map(a => a.name)).toEqual(['Etherealness']);
    // Delegate owner MonsterCardHelpers.ma1547-draining-kiss.test.js cites
    // THIS file for the MA-1547/1550 save-path bytes on the card's
    // Draining Kiss row — pinned intact here (§543).
    const kiss = succubus.actions.find(a => a.name === 'Draining Kiss');
    expect(kiss.save_hp_max_reduce).toEqual({ equal_to: 'damage' });
    expect(kiss.save_dc).toBe(15);
    expect(kiss.save_type).toBe('Constitution');
  });
});

describe('MA-1551 honest double press — real te store latch, one merged rounds:4800 clock', () => {
  it('press 1 arms te `ethereal` exact bytes on self with zero spend; PC decoy untouched; press 2 refuses etherealness_refused/already_ethereal with zero extra writes', async () => {
    // Loud PC decoy (#948/#1057): same effect key on another target must
    // neither block the fiend's press nor be disturbed by it.
    store[TE_KEY] = [{ target: 'PC 1', effect: 'ethereal', source: 'Archfey', duration: 'minute' }];
    const setPopupHtml = vi.fn();
    const press = () => resolveMonsterSelfBuffRow({
      action: ETHEREALNESS_ROW,
      monsterName: 'Succubus/Incubus 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {},
      deps: {},
    });

    const first = await press();
    expect(first).toEqual({ resolved: true, effectKey: 'ethereal', rounds: 4800, remaining: null, thp: null, allyNames: [] });
    // te stamp exact producer bytes (#993): duration:minute from the seam's
    // extraProps overrides register's concentration default; no bolster legs
    // (no temp_hp/ally_radius_ft on this row).
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect: 'ethereal', source: 'Archfey', duration: 'minute' },
      { target: 'Succubus/Incubus 1', effect: 'ethereal', source: 'Succubus/Incubus 1', duration: 'minute', rounds: 4800, actionName: 'Etherealness' },
    ]);
    // Seam round counter (§37 hours×600), never wall-clock: the clock stamp
    // is rounds:4800 with no timestamp/expiresAt field.
    expect(expirations).toEqual([{
      attackerName: 'Succubus/Incubus 1',
      targetName: 'Succubus/Incubus 1',
      campaignName: 'test-campaign',
      rounds: 4800,
      until: 'rest',
      effects: [{ type: 'remove_target_effect', effectKey: 'ethereal', source: 'Succubus/Incubus 1', target: 'Succubus/Incubus 1' }],
    }]);
    expect(logs).toHaveLength(1);
    // Monster-correct grant prose (#1145): the shared branch derives subject
    // ("the fiend"), boundary ("Ethereal Plane from the Material Plane, or
    // vice versa") and latch slug (`etherealness_refused`, matching press 2
    // below) from THIS row's own name/description — not the ghost's border
    // copy. §70 residual unchanged. (The row-class stamps type/
    // characterName/abilityName are NOT re-asserted: automationType → the
    // census below; the name fields → this description's prefix, built from
    // the same builder params; type:'automation' → imp/base pins on the
    // shared buildSelfBuffGrantLog.)
    expect(logs[0].description).toBe("Succubus/Incubus 1 Etherealness: te `ethereal` armed on itself for 4800 rounds (8 hours) — the fiend enters the Ethereal Plane from the Material Plane, or vice versa — plane interaction (can't affect or be affected by anything on the other plane) is GM-enforced. At Will, no uses limit; a re-cast while ethereal refuses zero-cost via the `etherealness_refused` / already_ethereal latch.");
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('is Ethereal'));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('Border Ethereal'));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('At Will'));
    // Ethereal branch reached (§1035 guard) — never the invisibility else-copy.
    expect(setPopupHtml).not.toHaveBeenCalledWith(expect.stringContaining('turns invisible'));

    // Press 2 — latch read off REAL store bytes, not an injected fixture.
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'already-active' });
    // Zero-write census (#1026): te store byte-identical (decoy survivor),
    // one clock only, and no uses-store key ever written — At Will, zero
    // spend (the exact automationType census below doubles as the
    // ability_use-absence proof: any spend log would add an entry).
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect: 'ethereal', source: 'Archfey', duration: 'minute' },
      { target: 'Succubus/Incubus 1', effect: 'ethereal', source: 'Succubus/Incubus 1', duration: 'minute', rounds: 4800, actionName: 'Etherealness' },
    ]);
    expect(expirations).toHaveLength(1);
    expect(Object.keys(store)).toEqual([TE_KEY]);
    // Fiend-only slug (§278): "Etherealness" → etherealness_refused —
    // distinct from the ghost's ethereality_refused, never re-driven here.
    expect(logs.map(l => l.automationType)).toEqual(['ethereal_granted', 'etherealness_refused']);
    const refusal = logs[1];
    expect(refusal.automationDetail).toBe('already_ethereal');
    expect(refusal.characterName).toBe('Succubus/Incubus 1');
    expect(refusal.description).toBe('Succubus/Incubus 1 is already ethereal — Etherealness refused, zero use spent. Refusal reason: already_ethereal.');
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining('Already Ethereal'));
  });
});
