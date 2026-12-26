// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1991 regression: Simurgh "Soothing Cry (Costs 2 Actions)"
// (legendary_actions[3]) shipped {name, delegates_to:null, description} only —
// the MA-1936/MA-1990 twin: the generic MA-0021 Expend chip SPENT TWO
// legendary uses (MA-1883 name-cost parse live) and resolved NOTHING:
// delegates_to:null is falsy so the delegate lane never runs, the row
// carries no numeric mechanic, and the final else hits the MA-0510
// console.error dead-end — live-confirmed 2026-10-13:
// spends {max:3, used:2}, ability_use-only log, popup null, Bandit 1
// pre-rigged Frightened INTACT after every press (no condition-END
// transport exists on the legendary lane).
//
// FIX shape = MA-1944/MA-1990 option-A precedent (orchestrator-adjudicated):
// flat `advisory: "soothing_cry"` + `advisory_message` carrying the full RAW
// text, authored AFTER `delegates_to:null` per the MA-1936 byte-shape
// (King Kong Climbing Dash / Ladon Vigilant Watch twins keep the explicit
// null — falsy, the delegate lane skips it, the advisory branch preempts).
//
// Trim fold (#752 recs): this file pins ONLY the Soothing-Cry-unique faces —
// the fixed row fingerprint (exact keys incl. explicit-null delegates_to,
// advisory shape + RAW text + MA-1883 cost-2 folded in per #747) — plus the
// SIMURGH HEADER ECONOMY SOLE-HOME (healing-breath ma1990 folded its header
// pin here) and the honest press (spend 2 from the ROW NAME, advisory popup +
// record-only ability_use, zero rolls, ZERO condition grants, NO console
// MA-0510). Shared refusal gates are owned elsewhere and are NOT re-pinned
// here: same-boundary turn latch + exhausted pool →
// MonsterCardModal.legendary-uses.test.jsx ("MA-0021 turn latch", "MA-0070
// exhausted"); cost-2 shortfall →
// MonsterCardModal.ma1883-demogorgon-legendary-cast-spell.test.jsx
// ("economy refusals burn nothing") (+ service twin
// monsterLegendaryUses.ma1883-demogorgon-cast-a-spell.test.js); own-turn →
// MonsterCardModal.pounce-shadow-dragon.test.jsx ("own-turn click refuses
// honestly"). Chip-render folded into the press per #752's ma1990 exemplar.
//
// Drift re-pin 2026-12-11 (merge 09b68d2e2: 904314a00/c8e8ee73c prose hygiene):
// the row's advisory_message lost its internal "advisory record: condition-end
// transport …" engine clause and the "the engine spends 2 per press" tail;
// every RULES directive survives (RAW text, GM-enforced, canonical cost).
// Pins re-set byte-exact to the surviving disk string — a future meaning-losing
// strip fails HERE. The dead /advisory record/ log lookup is replaced by a
// byte-exact record pin (buildLegendaryAdvisoryLog interpolates the row copy).
// The ma1990 twin (live, green) owns the Healing-Breath row fingerprint
// byte-exact, so the header test no longer re-checks heal.advisory.
//
// Re-maintain 2026-12-25: full audit — 3 tests verified MINIMAL and STRONG.
// Disk fingerprint row pin and header-economy sole-home are unique (no sibling
// coverage; ma1990/legendary-uses/ma1883/pounce own only the shared refusal
// gates and the healing-breath twin). Press test is the only behavioral pin of
// the advisory transport (spend arithmetic, popup, record, zero-roll/no-grant
// negatives) — nothing to prune or consolidate. No changes beyond the marker.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { legendaryHeaderAction, legendaryActionCost } from '../../services/encounters/monsterLegendaryUses.js';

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
  rangeToFeet: vi.fn(() => 60),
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
  { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11, ac: 12, conditions: ['frightened'] },
];

const simurgh = () => monsters.find(m => m.index === 'simurgh');
const legendaryRows = () => simurgh().legendary_actions;
const soothingRow = () => legendaryRows().find(a => a.name === 'Soothing Cry (Costs 2 Actions)');

// ---- disk fingerprint ----
describe('MA-1991 disk fingerprint: Simurgh Soothing Cry flat advisory (MA-1944/MA-1990 option-A shape)', () => {
  it('row keys exactly [name, delegates_to, advisory, advisory_message, description] — explicit-null delegates_to (MA-1936 byte-shape: falsy, delegate lane never runs, advisory branch preempts), advisory "soothing_cry" carrying the RAW text, description byte-unchanged, MA-1883 name-cost 2 (exact keys prove no numeric/economy co-authorship)', () => {
    const row = soothingRow();
    expect(Object.keys(row)).toEqual(['name', 'delegates_to', 'advisory', 'advisory_message', 'description']);
    expect(row.name).toBe('Soothing Cry (Costs 2 Actions)');
    expect(row.delegates_to).toBe(null);
    expect(row.advisory).toBe('soothing_cry');
    // Drift re-pin 2026-12-11: byte-exact surviving copy (the strips removed the
    // "advisory record: condition-end transport …" engine clause and the
    // "the engine spends 2 per press" tail only — the RAW text, GM-enforced and
    // canonical-cost directives all survive).
    expect(row.advisory_message).toBe('Each ally within 60 ft. is calmed, ending one effect causing them to be Charmed, Frightened, or Confused — ending the Charmed, Frightened, or Confused effects is GM-enforced. Canonical cost is 2 legendary uses.');
    expect(row.description).toBe('Each ally within 60 ft. is calmed, ending one effect causing them to be Charmed, Frightened, or Confused.');
    // The spend the fix makes honest (behaviorally re-pinned by the press below).
    expect(legendaryActionCost(row)).toBe(2);
  });

  it('header economy and siblings byte-intact (header uses:3, Talon delegate child) and the card carries exactly 4 legendary rows — SIMURGH HEADER SOLE-HOME per ma1990 fold', () => {
    const h = legendaryRows()[0];
    expect(h.name).toBe('Legendary Action Uses: 3');
    expect(h.uses).toBe(3);
    expect(legendaryHeaderAction(simurgh())).toBe(h);
    expect(legendaryRows()[1].name).toBe('Talon');
    expect(legendaryRows()[1].delegates_to).toBe('Talon');
    expect(legendaryRows().length).toBe(4);
  });
});

// ---- live press seam ----
describe('MA-1991 MonsterCardModal press: Soothing Cry spends 2 then lands the advisory record (no silent burn)', () => {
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

  // Refusal faces deliberately NOT re-pinned (fold rec #752, precedents
  // #735/#744/#751): same-boundary turn latch + exhausted pool →
  // legendary-uses.test.jsx; cost-2 shortfall → ma1883-demogorgon modal
  // (+ service twin); own-turn → pounce-shadow-dragon.test.jsx.
  it('gated Expend chip renders, press spends 2 (3->1 left) and lands the advisory popup + byte-exact advisory ability_use record — zero rolls, ZERO condition grants, NO console MA-0510', async () => {
    renderSimurgh({ max: 3, used: 0 });
    const chip = laRow('Soothing Cry').querySelector('.mc-dice-link-legendary');
    expect(chip).not.toBe(null);
    expect(chip.textContent).toContain('Expend Legendary');
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(3 left)');

    fireEvent.click(chip);
    await waitFor(() => expect(runtime.store['Simurgh 1.monsterLegendaryUses']).toEqual({ max: 3, used: 2 }));
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalledTimes(1));
    // the advisory popup is the row's own surviving copy — byte-exact, and the
    // MA-0058 invisibility fallback copy never appears.
    const popup = String(setPopupHtml.mock.calls[0][0]);
    expect(popup).toBe('<div class="mc-prerequisite-refusal"><h3>Legendary Action — Soothing Cry (Costs 2 Actions)</h3><p>Simurgh 1 Each ally within 60 ft. is calmed, ending one effect causing them to be Charmed, Frightened, or Confused — ending the Charmed, Frightened, or Confused effects is GM-enforced. Canonical cost is 2 legendary uses.</p></div>');
    expect(popup).not.toMatch(/invisibility/i);

    const entries = addEntry.mock.calls.map(c => c[1]);
    // spend lands exactly once with the honest MA-1883 multi-spend arithmetic.
    const spends = entries.filter(e => e.type === 'ability_use' && e.abilityName === 'Soothing Cry (Costs 2 Actions)' && /spends 2 legendary uses/.test(e.description));
    expect(spends).toHaveLength(1);
    expect(spends[0].characterName).toBe('Simurgh 1');
    expect(spends[0].description).toBe('Simurgh 1 spends 2 legendary uses for Soothing Cry (Costs 2 Actions) after Bandit 1\'s turn — 1 of 3 left (regain at the start of Simurgh 1\'s turn).');
    // Drift re-pin 2026-12-11: the old /advisory record/ lookup keyed on the
    // stripped engine vocabulary; the record is now pinned byte-exact off the
    // surviving GM-enforced copy (exactly once, record-only).
    const records = entries.filter(e => e.type === 'ability_use' && e.abilityName === 'Soothing Cry (Costs 2 Actions)' && /legendary action Soothing Cry/.test(e.description));
    expect(records).toHaveLength(1);
    expect(records[0].characterName).toBe('Simurgh 1');
    expect(records[0].description).toBe('Simurgh 1 legendary action Soothing Cry (Costs 2 Actions): Simurgh 1 Each ally within 60 ft. is calmed, ending one effect causing them to be Charmed, Frightened, or Confused — ending the Charmed, Frightened, or Confused effects is GM-enforced. Canonical cost is 2 legendary uses.');
    // advisory is record-only: no roll, no damage, no save, and the
    // condition-END it describes never fabricates a grant (GM-enforced).
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(entries.some(e => e.type === 'condition' || e.type === 'condition removed')).toBe(false);
    // MA-0510 dead-end is DEAD: no console error on the resolved press.
    expect(consoleSpy).not.toHaveBeenCalled();
  });
});
