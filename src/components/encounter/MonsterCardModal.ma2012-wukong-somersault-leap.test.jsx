// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-2012 regression: Sun Wukong "Somersault Leap" (legendary_actions[2])
// shipped {name, description} only — the generic MA-0021 "Expend Legendary"
// chip SPENT one use unconditionally and resolved NOTHING: no advisory, no
// ability_check, no delegates_to, no numeric fields — resolveLegendaryRowMechanic
// fell through every branch into the MA-0510 console.error dead-end (legal-boundary
// press burned {max:3, used:0→1}, spend-line-only log, popup null, console ERROR).
//
// FIX shape = MA-1944 option-A / MA-1990-1991 flat-advisory precedent, byte-twin
// of the MA-1936 King Kong Climbing Dash row: flat `advisory: "somersault_leap"` +
// `advisory_message` carrying the RAW clause ("flies up to his full fly Speed
// (300 ft.) without provoking Opportunity Attacks"). Movement distance + no-OA
// suppression are structurally unexpressible — advisory pins the honest GM-enforced
// advisory seam, never a fabricated movement consumer. Advisory PREEMPTS the
// numeric/delegate legs → honest record-only spend. delegates_to is NOT co-authored
// (MA-1975 exclusivity).
//
// 2026-12-11 drift re-pin (owner data-hygiene commits b6fbb95eb/904314a00/c8e8ee73c
// on public/data/monsters.json): the "(advisory record: …)" authoring label was
// stripped from the row copy — advisory_message now ends in the surviving
// GM-directive "— GM-enforced movement." (sensible rendering: rules meaning intact,
// internal vocabulary gone). The "advisory record" fragment survives ONLY in the
// service-owned MA-0058 invisibility fallback branch; this row's popup/log pins
// prove the row-copy branch wins (byte-exact + /invisibility/ negative).
//
// Coverage ownership: this file pins ONLY the Somersault-Leap-unique faces —
// flat-advisory row fingerprint (exact keys BY NAME + byte-exact row copy +
// MA-1883 name-cost parse = 1, plain press), the Wukong-only Club delegate
// sibling, and the honest press (spend 1 with byte-exact arithmetic, advisory
// popup + record-only ability_use, zero rolls incl. ability_check, NO console
// MA-0510). Shared refusal gates live elsewhere (NOT re-pinned here): same-
// boundary turn latch + exhausted pool → MonsterCardModal.legendary-uses.test.jsx;
// cost-shortfall → MonsterCardModal.ma1883-demogorgon-legendary-cast-spell.test.jsx;
// own-turn → MonsterCardModal.pounce-shadow-dragon.test.jsx. Row name/advisory
// values, the header row and Locking Word economy → saveProcessing.ma2013-sun-
// wukong-locking-word.test.js (:70 row name+advisory, :69 header disk shape,
// :43-44 save fields); the generic legendaryHeaderAction helper → services/
// encounters/monsterLegendaryUses.test.js. Deduped 2026-12-25: this file's
// name/advisory/header-identity copies of those pins were removed.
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
  const r = { rollAttack: null, rollDamage: null, rollAbilityCheck: null, rollSavingThrow: null };
  return r;
});
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  const rollAttack = vi.fn();
  const rollDamage = vi.fn();
  const rollAbilityCheck = vi.fn();
  const rollSavingThrow = vi.fn();
  ROLLERS.rollAttack = rollAttack;
  ROLLERS.rollDamage = rollDamage;
  ROLLERS.rollAbilityCheck = rollAbilityCheck;
  ROLLERS.rollSavingThrow = rollSavingThrow;
  return { default: vi.fn(() => ({
    popupHtml: _popupHtml,
    setPopupHtml: _setPopupHtml,
    rollAttack, rollDamage, rollAbilityCheck,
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
  { name: 'Sun Wukong 1', type: 'npc', monsterType: 'celestial', targetName: 'Bandit 1', currentHp: 520, maxHp: 520, ac: 23, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11, ac: 12, conditions: [] },
];

const wukong = () => monsters.find(m => m.index === 'sun-wukong');
const legendaryRows = () => wukong().legendary_actions;
const leapRow = () => legendaryRows().find(a => a.name === 'Somersault Leap');

// ---- disk fingerprint (folded: row shape + copy + cost parse + Club sibling, one lock) ----
describe('MA-2012 disk fingerprint: Sun Wukong Somersault Leap flat advisory (MA-1944 option-A / MA-1936 King Kong byte-twin shape)', () => {
  it('leap row keys exactly [name, advisory, advisory_message, description] — row copy byte-exact (RAW clause + surviving "— GM-enforced movement." directive; the stripped "(advisory record: …)" label must NEVER come back), description byte-unchanged, MA-1883 name-cost 1 (exact keys prove no delegates_to/numeric/economy co-authorship — MA-1975 exclusivity) — Club delegate sibling + 4-row economy intact (row name/advisory values + header/Locking-Word economy owned by ma2013 sibling)', () => {
    const row = leapRow();
    expect(Object.keys(row)).toEqual(['name', 'advisory', 'advisory_message', 'description']);
    // Byte-exact row copy — supersedes the old fragment regexes; any meaning-losing
    // strip (or label re-injection) fails here.
    expect(row.advisory_message).toBe('flies up to his full fly Speed (300 ft.) without provoking Opportunity Attacks — GM-enforced movement.');
    expect(row.description).toBe('Sun Wukong flies up to his full fly Speed without provoking Opportunity Attacks.');
    // Plain press — the spend the fix makes honest (behaviorally re-pinned below).
    expect(legendaryActionCost(row)).toBe(1);
    // Wukong-only economy anchors the press's {max: 3}/{used: 0→1} below. Row
    // name/advisory values, header row literals and Locking Word save_dc/save_type
    // are owned by saveProcessing.ma2013-sun-wukong-locking-word.test.js :70/:69/
    // :43-44; the generic legendaryHeaderAction helper by
    // services/encounters/monsterLegendaryUses.test.js — none re-pinned here.
    // Club delegate child has NO sibling owner; keep it.
    expect(legendaryRows()[1].name).toBe('Club');
    expect(legendaryRows()[1].delegates_to).toBe('Ruyi Jingu Bang');
    expect(legendaryRows().length).toBe(4);
  });
});

// ---- live press seam ----
describe('MA-2012 MonsterCardModal press: Somersault Leap spends 1 then lands the advisory record (no silent burn)', () => {
  let consoleSpy;
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Bandit 1', creatures: CREATURES };
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { consoleSpy.mockRestore(); });

  function renderWukong(uses) {
    runtime.store['Sun Wukong 1.monsterLegendaryUses'] = uses;
    const m = makeMonster({
      name: 'Sun Wukong',
      armor_class: 23,
      hit_points: 520,
      actions: wukong().actions,
      legendary_actions: wukong().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Sun Wukong 1', creatures: CREATURES })} />);
  }
  function laRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => (r.querySelector('strong')?.textContent || '').startsWith(name));
  }

  // Refusal faces deliberately NOT re-pinned (see header comment): shared gates
  // are owned by legendary-uses / ma1883-demogorgon / pounce-shadow-dragon files.
  it('gated Expend chip renders, press spends 1 and lands advisory popup + advisory ability_use record with the RAW clause — zero rolls, NO console MA-0510', async () => {
    renderWukong({ max: 3, used: 0 });
    const chip = laRow('Somersault Leap').querySelector('.mc-dice-link-legendary');
    expect(chip).not.toBe(null);
    expect(chip.textContent).toContain('Expend Legendary');
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(3 left)');

    fireEvent.click(chip);
    await waitFor(() => expect(runtime.store['Sun Wukong 1.monsterLegendaryUses']).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(addEntry).toHaveBeenCalled());

    // Popup: byte-exact interpolation of the row copy (row-copy branch wins —
    // the MA-0058 invisibility fallback would contain "invisibility"/"casts").
    const popups = setPopupHtml.mock.calls.map(c => String(c[0]));
    const advisoryPopups = popups.filter(h => h.includes('Legendary Action — Somersault Leap'));
    expect(advisoryPopups).toHaveLength(1);
    expect(advisoryPopups[0]).toBe('<div class="mc-prerequisite-refusal"><h3>Legendary Action — Somersault Leap</h3><p>Sun Wukong 1 flies up to his full fly Speed (300 ft.) without provoking Opportunity Attacks — GM-enforced movement.</p></div>');
    expect(advisoryPopups[0]).not.toMatch(/invisibility/i);

    // Spend log: exactly-once, byte-exact with spend arithmetic ("2 of 3 left").
    const entries = addEntry.mock.calls.map(c => c[1]);
    const spends = entries.filter(e => e.type === 'ability_use' && /expends a legendary use for Somersault Leap/.test(e.description));
    expect(spends).toHaveLength(1);
    expect(spends[0].characterName).toBe('Sun Wukong 1');
    expect(spends[0].description).toBe("Sun Wukong 1 expends a legendary use for Somersault Leap after Bandit 1's turn — 2 of 3 left (regain at the start of Sun Wukong 1's turn).");

    // Advisory record log: exactly-once, byte-exact — the "/advisory record/"
    // fragment is gone from row copy (2026-12-11 strip); the surviving shape is
    // "<monster> legendary action <row>: <monster> <advisory_message>".
    const advisories = entries.filter(e => e.type === 'ability_use' && e.abilityName === 'Somersault Leap' && /legendary action Somersault Leap:/.test(e.description));
    expect(advisories).toHaveLength(1);
    expect(advisories[0].description).toBe('Sun Wukong 1 legendary action Somersault Leap: Sun Wukong 1 flies up to his full fly Speed (300 ft.) without provoking Opportunity Attacks — GM-enforced movement.');

    // Advisory is record-only: no roll (attack/damage/ability-check/save), no
    // movement transport.
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(ROLLERS.rollAbilityCheck).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    // MA-0510 dead-end is DEAD: no console error on the resolved press.
    expect(consoleSpy).not.toHaveBeenCalled();
  });
});
