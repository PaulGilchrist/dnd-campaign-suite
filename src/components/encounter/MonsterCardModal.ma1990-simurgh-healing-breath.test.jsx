// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Re-maintain pass 2026-12-25: both tests re-classified KEEP as-is — the disk
// pin re-verified byte-exact against public/data/monsters.json, the fold claims
// re-verified present in siblings (legendary-uses turn latch/exhausted,
// ma1883 "economy refusals burn nothing", pounce-shadow-dragon own-turn,
// ma1991 Soothing-Cry + header economy). No additions/removals needed.
//
// MA-1990 regression: Simurgh "Healing Breath (Costs 2 Actions)"
// (legendary_actions[2]) shipped {name, description} only — the bare MA-0021
// generic Expend chip SPENT TWO legendary uses (MA-1883 name-cost parse live)
// and resolved NOTHING: no delegates_to, no numeric fields, and the row's
// "regains 22 (4d10) Hit Points" prose never matches
// extractDamageDiceFromDescription — final else console.error MA-0510
// silent-burn (live-confirmed 2026-10-12: spends {max:3, used:2},
// ability_use-only log, popup null, zero roll/hp_change entries).
//
// FIX shape = MA-1944 option-A precedent (orchestrator-adjudicated): flat
// `advisory: "healing_breath"` + `advisory_message` carrying the full RAW
// numerics. On legendary rows advisory PREEMPTS the numeric/delegate legs
// (resolveLegendaryRowMechanic's advisory branch, after the gate spend) and
// routes buildLegendaryAdvisoryPopup/Log — honest record-only spend.
// delegates_to is NOT co-authored (MA-1975 exclusivity: the delegate lane
// would replace mechanicAction before the advisory branch could inspect the
// child; a delegating press would force an unconditional Talon attack,
// MA-1847 axis).
//
// Trim fold (#751 rec): this file pins ONLY the Healing-Breath-unique faces —
// the fixed row fingerprint (advisory shape + RAW numerics + MA-1883 cost-2)
// and the honest press (spend 2 from the ROW NAME, advisory popup + record-only
// ability_use, zero rolls/heals, NO console MA-0510). Shared refusal gates are
// owned elsewhere and are NOT re-pinned here: turn latch + exhausted pool →
// MonsterCardModal.legendary-uses.test.jsx ("MA-0021 turn latch", "MA-0070
// exhausted"); cost-2 insufficient-shortfall →
// MonsterCardModal.ma1883-demogorgon-legendary-cast-spell.test.jsx ("economy
// refusals burn nothing") (+ service twin
// monsterLegendaryUses.ma1883-demogorgon-cast-a-spell.test.js); own-turn
// refusal → MonsterCardModal.pounce-shadow-dragon.test.jsx ("own-turn click
// refuses honestly"). Simurgh header economy (uses:3) + Talon-delegate +
// Soothing-Cry sibling fingerprints →
// MonsterCardModal.ma1991-simurgh-soothing-cry.test.jsx — not re-pinned here.
//
// Drift re-pin 2026-12-11 (merge 09b68d2e2: 904314a00/c8e8ee73c prose hygiene):
// the row's advisory_message lost its internal "advisory record: no ally-target
// heal transport …" engine clause and the "the engine spends 2 per press" tail;
// every RULES directive survives (RAW numerics, GM-enforced, canonical cost).
// Pins re-set byte-exact to the surviving disk string — a future meaning-losing
// strip fails HERE.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { legendaryActionCost } from '../../services/encounters/monsterLegendaryUses.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 10, rolls: [3, 3, 4], modifier: 0 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 20, rolls: [3, 3, 4], modifier: 0 })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => {
  const r = { rollAttack: null, rollDamage: null, rollSavingThrow: null };
  return r;
});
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
    popupHtml: _popupHtml,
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
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Bandit 1', creatures: [] } }));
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
  rangeToFeet: vi.fn(() => 30),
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
  { name: 'Simurgh 1', type: 'npc', monsterType: 'celestial', targetName: 'Bandit 1', currentHp: 486, maxHp: 486, ac: 21, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 5, maxHp: 11, ac: 12, conditions: [] },
];

const simurgh = () => monsters.find(m => m.index === 'simurgh');
const healingRow = () => simurgh().legendary_actions.find(a => a.name === 'Healing Breath (Costs 2 Actions)');

// ---- disk fingerprint ----
describe('MA-1990 disk fingerprint: Simurgh Healing Breath flat advisory (MA-1944 option-A shape)', () => {
  it('row keys exactly [name, advisory, advisory_message, description] — advisory "healing_breath", RAW numerics carried, description byte-unchanged, MA-1883 name-cost 2 (exact keys prove no delegates_to/numeric/economy co-authorship — MA-1975 exclusivity: the delegate lane would replace mechanicAction before resolveLegendaryRowMechanic\'s advisory branch can inspect the child)', () => {
    const row = healingRow();
    expect(Object.keys(row)).toEqual(['name', 'advisory', 'advisory_message', 'description']);
    expect(row.name).toBe('Healing Breath (Costs 2 Actions)');
    expect(row.advisory).toBe('healing_breath');
    // Drift re-pin 2026-12-11: byte-exact surviving copy (the strips removed the
    // "advisory record:" engine clause + "engine spends 2 per press" tail only —
    // RAW numerics, GM-enforced and canonical-cost directives all survive).
    expect(row.advisory_message).toBe('exhales warm wind over one creature within 30 ft — the target regains 22 (4d10) Hit Points and the Simurgh regains 5 Hit Points — healing is GM-enforced. Canonical cost is 2 legendary uses.');
    expect(row.description).toBe('The Simurgh exhales warm wind over one creature within 30 ft. The target regains 22 (4d10) Hit Points and the Simurgh regains 5 Hit Points.');
    // The spend the fix makes honest (behaviorally re-pinned by the press below).
    expect(legendaryActionCost(row)).toBe(2);
  });
});

// ---- live press seam ----
describe('MA-1990 MonsterCardModal press: Healing Breath spends 2 then lands the advisory record (no silent burn)', () => {
  let consoleSpy;
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Bandit 1', creatures: CREATURES };
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { consoleSpy.mockRestore(); });

  function renderSimurgh(uses) {
    runtime.store['Simurgh 1.monsterLegendaryUses'] = uses;
    const m = makeMonster({
      name: 'Simurgh',
      armor_class: 21,
      hit_points: 486,
      actions: simurgh().actions,
      legendary_actions: simurgh().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Simurgh 1', creatures: CREATURES })} />);
  }
  function laRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => (r.querySelector('strong')?.textContent || '').startsWith(name));
  }

  // Refusal faces deliberately NOT re-pinned (fold rec #751, precedents
  // #735/#744): turn latch + exhausted pool → legendary-uses.test.jsx;
  // cost-2 shortfall → ma1883-demogorgon modal (+ service twin);
  // own-turn → pounce-shadow-dragon.test.jsx.
  it('gated Expend chip renders, press spends 2 (3->1 left) and lands the advisory popup + byte-exact advisory ability_use record with the RAW numerics — zero rolls, zero heals, NO console MA-0510', async () => {
    renderSimurgh({ max: 3, used: 0 });
    const chip = laRow('Healing Breath').querySelector('.mc-dice-link-legendary');
    expect(chip).not.toBe(null);
    expect(chip.textContent).toContain('Expend Legendary');
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(3 left)');

    fireEvent.click(chip);
    await waitFor(() => expect(runtime.store['Simurgh 1.monsterLegendaryUses']).toEqual({ max: 3, used: 2 }));
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalledTimes(1));
    // the advisory popup is the row's own surviving copy — byte-exact, and the
    // MA-0058 invisibility fallback copy never appears.
    const popup = String(setPopupHtml.mock.calls[0][0]);
    expect(popup).toBe('<div class="mc-prerequisite-refusal"><h3>Legendary Action — Healing Breath (Costs 2 Actions)</h3><p>Simurgh 1 exhales warm wind over one creature within 30 ft — the target regains 22 (4d10) Hit Points and the Simurgh regains 5 Hit Points — healing is GM-enforced. Canonical cost is 2 legendary uses.</p></div>');
    expect(popup).not.toMatch(/invisibility/i);

    const entries = addEntry.mock.calls.map(c => c[1]);
    // spend lands exactly once with the honest MA-1883 multi-spend arithmetic.
    const spends = entries.filter(e => e.type === 'ability_use' && e.abilityName === 'Healing Breath (Costs 2 Actions)' && /spends 2 legendary uses/.test(e.description));
    expect(spends).toHaveLength(1);
    expect(spends[0].characterName).toBe('Simurgh 1');
    expect(spends[0].description).toBe('Simurgh 1 spends 2 legendary uses for Healing Breath (Costs 2 Actions) after Bandit 1\'s turn — 1 of 3 left (regain at the start of Simurgh 1\'s turn).');
    // Drift re-pin 2026-12-11: the old /advisory record/ lookup keyed on the
    // stripped engine vocabulary; the record is now pinned byte-exact off the
    // surviving GM-enforced copy (exactly once, record-only).
    const records = entries.filter(e => e.type === 'ability_use' && e.abilityName === 'Healing Breath (Costs 2 Actions)' && /legendary action Healing Breath/.test(e.description));
    expect(records).toHaveLength(1);
    expect(records[0].characterName).toBe('Simurgh 1');
    expect(records[0].description).toBe('Simurgh 1 legendary action Healing Breath (Costs 2 Actions): Simurgh 1 exhales warm wind over one creature within 30 ft — the target regains 22 (4d10) Hit Points and the Simurgh regains 5 Hit Points — healing is GM-enforced. Canonical cost is 2 legendary uses.');
    // advisory is record-only: no roll, no damage, no save, no heal transport.
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    // the "regains 22 (4d10) Hit Points" prose never becomes an actual heal
    // (MA-1990's silent-burn axis: record-only, GM-enforced).
    expect(entries.some(e => e.type === 'hp_change')).toBe(false);
    // MA-0510 dead-end is DEAD: no console error on the resolved press.
    expect(consoleSpy).not.toHaveBeenCalled();
  });
});
