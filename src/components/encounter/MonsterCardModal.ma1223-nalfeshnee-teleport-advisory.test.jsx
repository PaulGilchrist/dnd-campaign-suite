// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1223 modal press seam: Nalfeshnee "Teleport" advisory chip →
// resolveMonsterActionAdvisoryRow (wired at MonsterCardModal.jsx:3307
// handleAdvisoryRow → MonsterCardBody onAdvisoryRow → MonsterAction
// AdvisoryLink).
// OWNERSHIP: disk row shape + detector + popup/log builders + resolver
// record-only contract (incl. the canonical zero-write pin and service-level
// refire) are owned by services/encounters/monsterActionAdvisory.test.js
// (family base); the MonsterAction AdvisoryLink chip lane (labels, press
// payload, inert lanes, legendaryGate suppression, no junk "+0" sibling) is
// owned by MonsterAction.ma1223-nalfeshnee-teleport-advisory-chip.test.jsx;
// the REACTION-category twin is
// MonsterCardModal.ma1224-nalfeshnee-pursuit-advisory.test.jsx. This file
// locks ONLY the full-card modal press seam for the ACTION category: the
// advisory chip survives the merged modal render (red if disk data
// regresses) and is the row's sole affordance, press lands popup + exactly
// ONE ability_use log per press with zero rolls and ZERO runtime-store
// writes (live bug: junk "+0" press → roll/attack bonus:0 vs armed Bandit
// AC 12 + lastAttack attackName:"Teleport" weaponType:"ranged" fabricated),
// the modal's creatureName flows through to the record, and refire stays
// record-only (chip stays live — never a uses gate on an advisory row).
//
// 2026-12-11 maintenance + drift resolution: monsters.json prose hygiene
// (c8e8ee73c) stripped the "advisory record" engine vocabulary from the
// Teleport advisory_message — the GM-enforced register survives verbatim
// ("relocation is GM-enforced; GM moves the token"), a sensible rendering
// with rules meaning intact → description pin re-set to that surviving
// directive (the same fragment the family base pins at builder level; it
// never appears in the resolver fallback copy, so it fails on BOTH
// register-loss and message-drop). The weak /GM-enforced/ pin is dropped
// (subsumed by the directive). Trim: 2 tests → 1 — the refire leg
// CONSOLIDATED into the press-seam test (same render path; the zero-roll /
// zero-store / console pins now cover BOTH presses). No pins added beyond
// the file's seam: resolver one-press/refire/builders/disk locks are owned
// by the cited siblings (the base lane's canonical zero-write pin is
// inherited, not restated).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => ({ rollAttack: null, rollDamage: null, rollSavingThrow: null }));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  const rollAttack = vi.fn();
  const rollDamage = vi.fn();
  const rollSavingThrow = vi.fn();
  ROLLERS.rollAttack = rollAttack;
  ROLLERS.rollDamage = rollDamage;
  ROLLERS.rollSavingThrow = rollSavingThrow;
  return { default: vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: _setPopupHtml,
    rollAttack, rollDamage, rollAbilityCheck: vi.fn(),
    rollSavingThrow, rollSkillCheck: vi.fn(), rollInitiative: vi.fn(), quickRollPlayerSave: vi.fn(),
  })), _setPopupHtml };
});
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ noAdvantageAgainst: false, targetDisadvantageCount: 0, riderSaveDisadvantage: false, riderAttackBonus: 0, riderCannotOpportunityAttack: false, speedZero: false })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Bandit', creatures: [] } }));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((t) => (t || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn((cs, name) => (cs?.creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn(() => Promise.resolve(ctx.value)),
}));
vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal', reason: '' })),
  getDistanceFeet: vi.fn(() => null),
  getNearestPlacedItem: vi.fn(() => null),
  rangeToFeet: vi.fn(() => 5),
}));
vi.mock('../../services/maps/mapsService.js', () => ({ loadMapData: vi.fn().mockResolvedValue(null) }));
const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    setRuntimeValue: vi.fn((k, p, v) => { store[`${k}.${p}`] = v; return Promise.resolve(); }),
    getRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
    useRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
  };
});
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
}));

import { addEntry } from '../../services/ui/logService.js';
import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
const setPopupHtml = useLoggedDiceRoll._setPopupHtml;

const CREATURES = [
  { name: 'Nalfeshnee 1', type: 'npc', monsterType: 'fiend', targetName: 'Bandit', currentHp: 184, maxHp: 184, ac: 16, conditions: [] },
  { name: 'Bandit', type: 'npc', currentHp: 999, maxHp: 999, ac: 12, conditions: [] },
];

const nalfeshnee = () => monstersData.find((m) => m.index === 'nalfeshnee');

describe('MA-1223 MonsterCardModal advisory press seam', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach((k) => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Bandit', creatures: CREATURES };
  });

  it('press lands popup + exactly ONE ability_use advisory log per press — zero rolls, zero runtime-store writes, console clean, refire record-only', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<MonsterCardModal {...makeProps(makeMonster({ name: 'Nalfeshnee', actions: nalfeshnee().actions }), { creatureName: 'Nalfeshnee 1', creatures: CREATURES })} />);

    // Disk-data regression pins: the advisory chip survives the merged modal
    // render and it is the row's ONLY affordance — the junk "+0" chip (and any
    // save/damage sibling) must stay dead.
    const row = Array.from(document.querySelectorAll('.mc-action')).find((r) => r.textContent.startsWith('Teleport'));
    const chip = row.querySelector('.mc-dice-link-advisory');
    expect(chip).not.toBe(null);
    expect(Array.from(row.querySelectorAll('.mc-dice-link')).filter((c) => c !== chip)).toHaveLength(0);
    expect(row.textContent).not.toContain('+0');

    // First press: one popup + exactly one record, carrying the modal's
    // creatureName as the log's characterName.
    fireEvent.click(chip);
    await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(String(setPopupHtml.mock.calls[0][0])).toMatch(/Action — Teleport/);
    const [entry] = addEntry.mock.calls.map((c) => c[1]);
    expect(entry).toMatchObject({ type: 'ability_use', abilityName: 'Teleport', characterName: 'Nalfeshnee 1' });
    // Drift re-pin 2026-12-11: the old /advisory record/ engine vocabulary is
    // gone from disk; the surviving GM-enforced directive is the pin.
    expect(entry.description).toMatch(/relocation is GM-enforced; GM moves the token/);

    // Refire: the chip stays live — second press lands a popup + logs again,
    // record-only (no uses gate exists on an advisory row).
    fireEvent.click(chip);
    await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(2));
    expect(setPopupHtml).toHaveBeenCalledTimes(2);
    expect(addEntry.mock.calls.map((c) => c[1]).every((e) => e.type === 'ability_use' && e.abilityName === 'Teleport')).toBe(true);

    // zero lastAttack/spend pollution: two presses write NOTHING to the
    // runtime store, never roll, and never console the legendary-delegate
    // dead-end.
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(Object.keys(runtime.store)).toHaveLength(0);
    expect(errSpy.mock.calls.flat().some((a) => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });
});