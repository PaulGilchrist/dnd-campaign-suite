// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1456/MA-1457 regression: Shadow Dragon legendary rows[0] "Pounce" carried
// `uses:1` with no header row above it — legendaryHeaderAction() swallowed
// Pounce as the economy header (name+counter render, zero affordance) and
// prose child "Veil of Shadow" silently BURNED the shared use through
// resolveLegendaryRowMechanic's final else console.error. Fix is DATA-only,
// header+children SAME pass: canonical header rows[0] "Legendary Action Uses:
// 2"; Pounce delegates_to:"Rend" resolving the shadow dragon's OWN Rend
// (+10 / 2d6 + 5 Slashing + 1d6 Necrotic) through the MA-0022 delegate attack
// seam — Rend's DC0 household decoy makes the label read "(Rend save)" while
// the row rides the ATTACK seam; Veil of Shadow carries damage_dice_primary
// "3d6" + damage_type_primary "Necrotic" so its gated click RIDES THE DAMAGE
// ELSE and rolls 3d6 Necrotic vs the armed target. Stealth stays GM-enforced,
// folded into `description`; once-per-turn cooldown engine-enforced by the
// MA-0073 legendary cooldown latch.
// 2026-12-11 drift re-pin: the owner's prose-hygiene strips (904314a00/
// c8e8ee73c) replaced "(movement advisory — GM moves the token; no
// movement-distance consumer)" with the surviving "(GM moves the token)"
// directive (byte-identical to the nine POUNCE census rows in
// MonsterCardModal.legendary-uses.test.jsx) and replaced the Veil
// "(stealth advisory …)" clause with the surviving "(GM moves the token into
// hiding)"; both re-pinned to disk bytes below — rules meaning intact,
// GM-enforced register kept.
// Unique residue: Shadow Dragon is in NO census (neither the POUNCE_MOVEMENT_
// BYTES list nor monsterLegendaryUses.test.js byte-twins/delegates census), so
// its full-row locks live here; Veil of Shadow is the only prose-style
// legendary row riding the rollDamage seam, so its press lane lives here.
// Trim (family pattern): the standalone header/chip-face render test is folded
// into the presses — counter "(2 left)" + exactly-ONE legendary chip ride the
// Pounce press (not-swallowed proof), Veil self-suppression rides the Veil
// press; spend-log pins upgraded to exactly-once filter+length (double-spend
// regression must fail). Refusal legs cite-owned, not restated: exhausted pool
// + turn latch MonsterCardModal.legendary-uses.test.jsx (MA-0070 / MA-0021).
// OWN-TURN full-popup bytes below are CANONICAL — cited by
// pounce-ancient-gold, terrifying-presence-dracolich and
// ma1991-simurgh-soothing-cry; do not trim.
// Mock hygiene: diceRoller/rangeValidation/mapsService unmocked per the gold
// run-unmocked-clean precedent (real parseable rolls feed totals into the
// mocked useLoggedDiceRoll hook; nothing roll-dependent is asserted).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';
import { legendaryHeaderAction, legendaryDelegateAction, legendaryDelegateAttackName } from '../../services/encounters/monsterLegendaryUses.js';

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
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Bandit 1', creatures: [] } }));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((t) => (t || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn((cs, name) => (cs?.creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn(() => Promise.resolve(ctx.value)),
}));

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
  { name: 'Shadow Dragon 1', type: 'npc', monsterType: 'dragon', targetName: 'Bandit 1', currentHp: 189, maxHp: 189, ac: 16, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 999, maxHp: 999, ac: 12, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const shadowDragon = () => monstersData.find(m => m.name === 'Shadow Dragon');
const legendaryRows = () => shadowDragon().legendary_actions;
const headerRow = () => legendaryRows()[0];
const pounceRow = () => legendaryRows().find(a => a.name === 'Pounce');
const veilRow = () => legendaryRows().find(a => a.name === 'Veil of Shadow');
const rendRow = () => shadowDragon().actions.find(a => a.name === 'Rend');

// Verbatim full-row toEqual locks re-verified against monsters.json bytes
// (2026-12-11 drift re-pin; header/children SAME pass — the full-row locks
// structurally guarantee children carry no per-child economy fields). Seam
// dispatch pinned by reference-identity: the header row is parsed as THE
// header (not a swallowed Pounce) and Pounce resolves the shadow dragon's OWN
// Rend row labelled "Pounce (Rend save)" (DC0 household decoy, attack seam).
describe('MA-1456/MA-1457 monsters.json data: shadow dragon legendary full-row locks + delegate-seam dispatch', () => {
  it('header rows[0] is the uses:2 economy header (Pounce NOT swallowed); Pounce delegates_to Rend with the surviving "(GM moves the token)" byte; Veil of Shadow numeric damage child; Rend carries the delegated numbers', () => {
    const header = headerRow();
    expect(header).toEqual({
      name: 'Legendary Action Uses: 2',
      uses: 2,
      description: "The shadow dragon takes 2 legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only immediately after another creature's turn. The shadow dragon regains expended legendary uses at the start of its turn.",
    });
    expect(legendaryHeaderAction(shadowDragon())).toBe(header);

    const pounce = pounceRow();
    expect(pounce).toEqual({
      name: 'Pounce',
      delegates_to: 'Rend',
      description: 'The dragon moves up to half its Speed (GM moves the token), and it makes one Rend attack.',
    });

    const veil = veilRow();
    expect(veil).toEqual({
      name: 'Veil of Shadow',
      description: "The dragon uses Shadow Stealth (GM moves the token into hiding), and one creature of its choice that it can see within 10 feet of it takes 10 (3d6) Necrotic damage. The dragon can't take this action again until the start of its next turn.",
      damage_dice_primary: '3d6',
      damage_type_primary: 'Necrotic',
    });

    const rend = rendRow();
    expect(rend).toEqual({
      name: 'Rend',
      description: 'Melee Attack Roll: +10, reach 10 ft. Hit: 12 (2d6 + 5) Slashing damage plus 3 (1d6) Necrotic damage.',
      attack_bonus: 10,
      save_dc: 0,
      save_type: '',
      save_effect: '',
      range: '',
      reach: '10 ft.',
      recharge: '',
      damage_dice_primary: '2d6 + 5',
      damage_type_primary: 'Slashing',
      damage_dice_secondary: '1d6',
      damage_type_secondary: 'Necrotic',
    });
    expect(legendaryDelegateAction(shadowDragon(), pounce)).toBe(rend);
    // DISTINCT from gold's "(Rend attack)" — household DC0 decoy cosmetic pin
    // (save_dc 0 != null ⇒ 'save' label) while the row rides the ATTACK seam.
    expect(legendaryDelegateAttackName(pounce, rend)).toBe('Pounce (Rend save)');
  });
});

// MA-1456 live seam: the Pounce press folds the header/chip-face render legs —
// the economy header renders the "(2 left)" counter and exactly ONE row in the
// block affords a spend chip (Pounce itself: the not-swallowed proof), while
// numeric Veil self-suppresses LegendarySpendLink and affords a plain damage
// chip (asserted in the Veil press below). One boundary click spends 2→1 then
// rolls the delegated +10 Rend attack (armed Bandit, MA-0022 seam, save lane
// never armed at DC0).
describe('MA-1456 MonsterCardModal shadow-dragon legendary gated rows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Bandit 1', creatures: CREATURES };
  });

  function renderShadowDragon(uses) {
    runtime.store['Shadow Dragon 1.monsterLegendaryUses'] = uses;
    const m = makeMonster({
      name: 'Shadow Dragon',
      actions: shadowDragon().actions,
      legendary_actions: shadowDragon().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Shadow Dragon 1', creatures: CREATURES })} />);
  }
  function laRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => (r.querySelector('strong')?.textContent || '').startsWith(name));
  }

  it('Pounce press: "(2 left)" counter + exactly ONE legendary chip (Pounce NOT swallowed); spends 2→1 and rolls the delegated +10 Rend attack, logs the spend exactly once, no save leg, no console error', async () => {
    renderShadowDragon({ max: 2, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(2 left)');
    expect(document.querySelectorAll('.mc-dice-link-legendary')).toHaveLength(1);
    const chip = laRow('Pounce').querySelector('.mc-dice-link-legendary');
    expect(chip.textContent).toContain('Expend Legendary');
    fireEvent.click(chip);
    await waitFor(() => expect(runtime.store['Shadow Dragon 1.monsterLegendaryUses']).toEqual({ max: 2, used: 1 }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalledTimes(1));
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Pounce (Rend save)');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(10);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('2d6 + 5');
    expect(options.autoDamageName).toBe('Pounce (Rend save)');
    expect(options.damageType).toBe('Slashing');
    expect(options.autoDamageSecondaryFormula).toBe('1d6');
    expect(options.autoDamageSecondaryDamageType).toBe('Necrotic');
    expect(options.isSpellDamage).toBe(false);
    expect(options.targetName).toBe('Bandit 1');
    expect(options.saveDc).toBeNull();
    // Exactly-once spend log (filter + length, not .find — a double-spend
    // regression must fail here, family pattern).
    const spends = addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use' && /Pounce/.test(e.description));
    expect(spends).toHaveLength(1);
    expect(spends[0].description).toMatch(/expends a legendary use for Pounce/);
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });

  // MA-1457: the gated numeric chip self-suppresses the legendary spend link,
  // then spends honestly and ROLLS 3d6 Necrotic vs the armed Bandit through the
  // damage else. Stealth stays GM-enforced (folded into description). MA-0073
  // cooldown latch still stamps.
  it('Veil of Shadow press: row self-suppresses the legendary chip and affords the plain 3d6 damage chip; spends honestly, rolls 3d6 Necrotic vs the armed target, MA-0073 cooldown stamps, spend logged exactly once', async () => {
    renderShadowDragon({ max: 2, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const veil = laRow('Veil of Shadow');
    expect(veil.querySelector('.mc-dice-link-legendary')).toBe(null);
    const chip = veil.querySelector('.mc-dice-link');
    expect(chip.textContent).toContain('3d6');
    fireEvent.click(chip);
    await waitFor(() => expect(runtime.store['Shadow Dragon 1.monsterLegendaryUses']).toEqual({ max: 2, used: 1 }));
    await waitFor(() => expect(ROLLERS.rollDamage).toHaveBeenCalledTimes(1));
    const dmg = ROLLERS.rollDamage.mock.calls[0][0];
    expect(dmg.name).toBe('Veil of Shadow');
    expect(dmg.formula).toBe('3d6');
    expect(dmg.context.damageType).toBe('Necrotic');
    expect(dmg.context.targetName).toBe('Bandit 1');
    expect(dmg.context.attackerName).toBe('Shadow Dragon 1');
    // Exactly-once spend log (filter + length, not .find — family pattern).
    const spends = addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use' && /Veil of Shadow/.test(e.description));
    expect(spends).toHaveLength(1);
    expect(spends[0].description).toMatch(/expends a legendary use for Veil of Shadow/);
    // MA-0073: the row's own once-per-turn clause stamps the cooldown latch.
    expect(runtime.store['Shadow Dragon 1.monsterLegendaryActionCooldowns']?.veil_of_shadow).toBeTruthy();
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });

  // CANONICAL own-turn refusal (cited by pounce-ancient-gold /
  // terrifying-presence-dracolich / ma1991-simurgh-soothing-cry): full-popup
  // byte, zero spend, zero roll.
  it('own-turn click refuses honestly (after ANOTHER creature\'s turn, not its own)', async () => {
    ctx.value = { round: 1, activeCreatureName: 'Shadow Dragon 1', creatures: CREATURES };
    renderShadowDragon({ max: 2, used: 0 });
    fireEvent.click(laRow('Pounce').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalled());
    expect(String(setPopupHtml.mock.calls[0][0])).toContain("after ANOTHER creature's turn, not its own");
    await waitFor(() => expect(addEntry.mock.calls.map(c => c[1]).some(e => e.automationType === 'legendary_use_refused')).toBe(true));
    expect(runtime.store['Shadow Dragon 1.monsterLegendaryUses']).toEqual({ max: 2, used: 0 });
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
  });
});
