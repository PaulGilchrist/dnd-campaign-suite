// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// Gynosphinx legendary-economy lane (uses:2 pool): header/delegate data locks,
// the exact-exhausting cost-2 Teleport, and the MA-1883 insufficient-cost
// refusal (costs-3 vs 2-pool — impossible on the Androsphinx 3-pool sibling;
// the sibling's cost-3 FULL-pay live test lives in
// legendary-uses-androsphinx.test.jsx and is the cross-reference for this
// refusal). Generic legs owned elsewhere, NOT re-run here: turn-latch /
// own-turn / exhausted gates + turn-start regain —
// services/encounters/monsterLegendaryUses.test.js (regain lifecycle
// :184-193; this file's gynosphinx regain clone was REMOVED as redundant,
// owner verified green at this pass); modal latch/exhausted template:
// MonsterCardModal.legendary-uses.test.jsx; advisory popup/log SHAPE:
// monsterLegendaryUses.test.js + ma1581.
// 2026-12-11 drift pass (monsters.json hygiene 904314a00/c8e8ee73c): both
// sphinx advisory_message strings lost their internal authoring labels —
// "advisory record:" prefix, MA-1883/CLA vocabulary, "disk-canonical",
// "no monster spell-slot machinery app-wide" and "spell list lives only in
// the prose Spellcasting trait" are GONE from disk; the GM-enforced
// directives and the honest RAW-vs-pool meaning survive. Data pins are
// byte-exact to disk; interpolated popup/log pins use the surviving-
// directive fragments (androsphinx-lane pattern) plus an /invisibility/
// negative proving the row-copy branch beats the MA-0058 fallback. The spend
// log's "in lair advisory" tail is NOT re-pinned here — fixpass#506 fixed
// the former hardcoded-tail bug: the tail rides the header's "(N in Lair)"
// marker only, so this lair-less uses:2 monster's spend log carries NO tail
// (the parse→tail contract lives in monsterLegendaryUses.test.js).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';
import {
  legendaryHeaderAction, legendaryMaxUses, legendaryUsesRemaining,
  legendaryDelegateAction, legendaryDelegateAttackName,
} from '../../services/encounters/monsterLegendaryUses.js';

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 10, rolls: [3, 3, 4], modifier: 0 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 20, rolls: [3, 3, 4], modifier: 0 })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => {
  const rollAttack = vi.fn();
  const rollDamage = vi.fn();
  const rollSavingThrow = vi.fn();
  return { rollAttack, rollDamage, rollSavingThrow };
});
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  return { default: vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: _setPopupHtml,
    rollAttack: ROLLERS.rollAttack, rollDamage: ROLLERS.rollDamage, rollAbilityCheck: vi.fn(),
    rollSavingThrow: ROLLERS.rollSavingThrow, rollSkillCheck: vi.fn(), rollInitiative: vi.fn(), quickRollPlayerSave: vi.fn(),
  })), _setPopupHtml };
});
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ noAdvantageAgainst: false, targetDisadvantageCount: 0, riderSaveDisadvantage: false, riderAttackBonus: 0, riderCannotOpportunityAttack: false, speedZero: false })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Thug 1', creatures: [] } }));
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
  { name: 'Gynosphinx 1', type: 'npc', monsterType: 'monstrosity', targetName: 'TestPC', currentHp: 136, maxHp: 136, ac: 17, conditions: [] },
  { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const KEY = 'Gynosphinx 1.monsterLegendaryUses';

const sphinx = () => monstersData.find(m => m.index === 'gynosphinx');
const legendary = () => sphinx().legendary_actions;
const row = (name) => legendary().find(a => a.name === name);
const clawRow = () => sphinx().actions.find(a => a.name === 'Claw');

// MA-0956 data lock: economy header PREPENDED with numeric uses:2 (was: no
// header — rows[0] was the Claw Attack prose row). The header description is
// byte-pinned to disk: the RAW sphinx boilerplate with NO lair clause (the
// gynosphinx has no "In its lair" rule — pin what disk actually says).
describe('MA-0956 monsters.json data: gynosphinx legendary header authors uses:2', () => {
  it('rows[0] is the economy header with uses:2 (was: Claw Attack)', () => {
    expect(legendary()[0].name).toBe('Legendary Action Uses: 2');
    expect(legendary()[0].uses).toBe(2);
    expect(legendary()[1].name).toBe('Claw Attack');
    expect(legendaryHeaderAction(sphinx())).toBe(legendary()[0]);
    expect(legendaryMaxUses(legendary()[0], null)).toBe(2);
    expect(legendaryUsesRemaining(legendary()[0], { max: 2, used: 1 })).toBe(1);
    expect(legendary()[0].description).toBe("The sphinx takes 2 legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only immediately after another creature's turn. The sphinx regains expended legendary uses at the start of its turn.");
  });

  it('Claw Attack delegates to the sphinx own Claw (+9 / 2d8 + 4 slashing, MA-0955 twin), no own numeric mechanic, no per-child uses (§165)', () => {
    const claw = row('Claw Attack');
    expect(claw.delegates_to).toBe('Claw');
    expect(claw.description).toBe('The sphinx makes one claw attack.');
    expect(claw.attack_bonus).toBeUndefined();
    expect(claw.save_dc).toBeUndefined();
    expect(claw.uses).toBeUndefined();
    const own = clawRow();
    expect(own.attack_bonus).toBe(9);
    expect(own.damage_dice_primary).toBe('2d8 + 4');
    expect(own.damage_type_primary).toBe('slashing');
    const delegate = legendaryDelegateAction(sphinx(), claw);
    expect(delegate).toBe(own);
    expect(legendaryDelegateAttackName(claw, own)).toBe('Claw Attack (Claw attack)');
  });

  // MA-0957: advisory fields — 2026-12-11 hygiene strips removed the internal
  // authoring labels from advisory_message; the GM-moves-token directive and
  // the canonical-cost sentence survive, so the copy is byte-pinned to disk
  // AND kept as an Androsphinx byte-twin (sibling lane owns the andro literal).
  it('MA-0957 Teleport is an advisory row: byte-pinned copy + Androsphinx byte-twin', () => {
    const t = row('Teleport (Costs 2 Actions)');
    expect(t.delegates_to).toBeUndefined();
    expect(t.advisory).toBe('sphinx_teleport');
    expect(t.attack_bonus).toBeUndefined();
    expect(t.save_dc).toBeUndefined();
    expect(t.description).toBe('The sphinx magically teleports, along with any equipment it is wearing or carrying, up to 120 feet to an unoccupied space it can see.');
    expect(t.advisory_message).toBe('magically teleports up to 120 feet to an unoccupied space it can see — GM moves the token. Canonical cost is 2 legendary uses; relocation stays GM-enforced.');
    const andro = monstersData.find(m => m.index === 'androsphinx').legendary_actions.find(a => a.name === 'Teleport (Costs 2 Actions)');
    expect(t.advisory).toBe(andro.advisory);
    expect(t.advisory_message).toBe(andro.advisory_message);
  });

  // MA-0958: the cast child rides the MA-0270 advisory seam with the
  // Androsphinx sibling KEY ("spellcast_adjudication") — copy deviates where
  // honesty demands: RAW costs-3 EXCEEDS this card's disk-canonical uses:2
  // pool. 2026-12-11 hygiene strips removed the "advisory record:" label,
  // the machinery/Spellcasting-trait notes and the MA-1883 vocabulary; the
  // GM-enforced directives + honest RAW-vs-pool meaning survive — byte-pinned.
  it('MA-0958 Cast a Spell is an advisory row: sibling key + byte-pinned honest slot/cost/RAW-vs-pool copy', () => {
    const c = row('Cast a Spell (Costs 3 Actions)');
    expect(c.delegates_to).toBeUndefined();
    expect(c.attack_bonus).toBeUndefined();
    expect(c.save_dc).toBeUndefined();
    expect(c.uses).toBeUndefined();
    expect(c.description).toBe('The sphinx casts a spell from its list of prepared spells, using a spell slot as normal.');
    expect(c.advisory).toBe('spellcast_adjudication');
    expect(c.advisory_message).toBe("casts a spell from its list of prepared spells, using a spell slot as normal — GM adjudicates spell choice and spell-slot spend. RAW costs 3 legendary uses — exceeds this card's 2-use pool, RAW-unusable as printed; spell-slot adjudication stays GM-enforced.");
    const andro = monstersData.find(m => m.index === 'androsphinx').legendary_actions.find(a => a.name === 'Cast a Spell (Costs 3 Actions)');
    expect(c.advisory).toBe(andro.advisory);
  });
});

// MA-0956 live seam: counter mounts on the gated branch, gated spend delegates
// the +9/2d8+4 Claw attack, refusals hold. Generic modal legs (turn-latch
// re-click, exhausted, own-turn) and the turn-start regain belong to the
// template suite MonsterCardModal.legendary-uses.test.jsx (:310/:418/:190),
// the service gates monsterLegendaryUses.test.js (:86/:93-97/:99-103) and the
// service regain lifecycle (:184-193); only the gynosphinx-distinct effect
// legs are here — one click per distinct row effect (delegate roll /
// exact-exhaust cost-2 advisory / insufficient-cost refusal).
describe('MA-0956 MonsterCardModal gynosphinx gated legendary economy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Thug 1', creatures: CREATURES };
  });

  function renderASphinx(uses) {
    runtime.store[KEY] = uses;
    const m = makeMonster({
      name: 'Gynosphinx',
      actions: sphinx().actions,
      legendary_actions: sphinx().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Gynosphinx 1', creatures: CREATURES })} />);
  }
  function sphinxRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => r.textContent.startsWith(name));
  }

  it('header shows (2 left); Claw Attack renders a gated Expend chip', () => {
    renderASphinx({ max: 2, used: 0 });
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(2 left)');
    const chip = sphinxRow('Claw Attack').querySelector('.mc-dice-link-legendary');
    expect(chip).not.toBe(null);
    expect(chip.textContent).toContain('Expend Legendary');
  });

  it('Claw Attack gated click spends 1 and rolls the delegated +9 / 2d8 + 4 attack, exact-once spend log, zero console dead-end', async () => {
    renderASphinx({ max: 2, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(sphinxRow('Claw Attack').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 2, used: 1 }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Claw Attack (Claw attack)');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(9);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('2d8 + 4');
    expect(options.targetName).toBe('TestPC');
    // Spend-log arithmetic: exactly-once (filter + length, catches
    // double-spend) + the honest remainder.
    const spends = addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use' && /expends a legendary use for Claw Attack/.test(String(e.description)));
    expect(spends.length).toBe(1);
    expect(spends[0].description).toMatch(/1 of 2 left/);
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });

  // MA-0957: the gate-armed Teleport child must NOT silent-burn (MA-0696/
  // §98 shape: spend 1 + console.error "no resolvable mechanic", no popup).
  // With the advisory fields it routes the MA-0058 advisory seam: spend +
  // advisory popup + ability_use record, zero rolls, zero console dead-end.
  // The /invisibility/ negatives prove the row-copy branch wins over the
  // MA-0058 invisibility fallback copy (the only surviving "advisory record"
  // phrase owner, service-side). MA-1883: canonical RAW cost 2 is PAID per
  // press — on the gynosphinx 2-pool this EXACTLY exhausts it.
  it('MA-0957 Teleport gated click spends its RAW cost 2 and lands the advisory record (popup + ability_use log), zero rolls, zero console dead-end', async () => {
    renderASphinx({ max: 2, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(sphinxRow('Teleport (Costs 2 Actions)').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 2, used: 2 }));
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalled());
    const html = String(setPopupHtml.mock.calls.map(c => String(c[0])).find(h => /Teleport/.test(h)));
    expect(html).toMatch(/Legendary Action — Teleport \(Costs 2 Actions\)/);
    expect(html).toMatch(/GM moves the token\. Canonical cost is 2 legendary uses; relocation stays GM-enforced\./);
    expect(html).not.toMatch(/invisibility/);
    await waitFor(() => {
      const records = addEntry.mock.calls.map(c => c[1]).filter(e =>
        e.type === 'ability_use' && e.abilityName === 'Teleport (Costs 2 Actions)' && /GM moves the token/.test(String(e.description)));
      expect(records.length).toBe(1);
      expect(records[0].description).not.toMatch(/invisibility/);
    });
    await waitFor(() => {
      const spends = addEntry.mock.calls.map(c => c[1]).filter(e => /spends 2 legendary uses for Teleport/.test(String(e.description)));
      expect(spends.length).toBe(1);
      expect(spends[0].description).toMatch(/0 of 2 left/);
    });
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });

  // MA-0958 + MA-1883: "(Costs 3 Actions)" on the disk-canonical uses:2 pool
  // is RAW-enforced — the press refuses insufficient-cost with zero spend,
  // zero advisory record: RAW-unusable as printed, exactly as the row's honest
  // copy promised. This leg is gynosphinx-DISTINCT: the Androsphinx sibling's
  // 3-use pool pays cost 3 fine (legendary-uses-androsphinx.test.jsx, its
  // cost-3 FULL-pay live test).
  it('MA-0958+MA-1883 Cast a Spell gated click refuses insufficient-cost (3 > 2-use pool): zero spend, zero advisory record, zero console dead-end', async () => {
    renderASphinx({ max: 2, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const chip = sphinxRow('Cast a Spell (Costs 3 Actions)').querySelector('.mc-dice-link-legendary');
    expect(chip).not.toBe(null);
    fireEvent.click(chip);
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalled());
    const popup = String(setPopupHtml.mock.calls.map(c => String(c[0])).find(h => /Legendary Action Refused/.test(h)));
    expect(popup).toMatch(/Cast a Spell \(Costs 3 Actions\) costs 3 legendary uses but Gynosphinx 1 has only 2 left/);
    expect(popup).toMatch(/Nothing spent, no roll\./);
    expect(runtime.store[KEY]).toEqual({ max: 2, used: 0 });
    expect(addEntry.mock.calls.map(c => c[1]).some(e => e.automationType === 'legendary_use_refused' && /insufficient-cost: costs 3, 2 left/.test(String(e.description)))).toBe(true);
    // Zero ability_use entries — proves BOTH zero spend log and zero advisory
    // record (the gate fires before any row-copy/advisory branch).
    expect(addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use').length).toBe(0);
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });
});