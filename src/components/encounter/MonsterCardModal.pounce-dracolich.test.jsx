// @maintained-by-ai 2026-11-28
// MA-0620/MA-0621 regression: Dracolich legendary rows carried `uses:1` on
// "Pounce" with no header row — legendaryHeaderAction() swallowed Pounce as
// the economy header (MA-0567/MA-0510 header-swallow) and the prose spellcast
// child "Sickening Ray" had no numeric mechanic, so its gated chip silently
// BURNED the use with console.error "no resolvable mechanic" (§46). Fix is
// DATA-only, header+children SAME pass: canonical header rows[0]
// "Legendary Action Uses: 1" (MA-0040/Death Knight byte-shape, §165);
// Pounce delegates_to:"Rend" resolving the dracolich's OWN Rend numbers
// (+13 / 2d10 + 7 Slashing + 1d8 Necrotic) through the MA-0022 delegate
// attack seam, half-Speed movement advisory (§70 twin); Sickening Ray rides
// the MA-0219 Guiding Light numeric-spellchild seam (+11 spell attack,
// 3d8 Poison per 2024 Ray of Sickness level 2) and MA-0621 authors RAW
// level-2 poison-on-hit transport via hit_conditions (§150, MA-0010/MA-0452
// byte-shape twins — Assassin Shortsword, Bearded Devil Beard).
// Restatements shed to their owners (pounce-family precedent check done):
// the Pounce gated PRESS bytes (spend, delegated roll w/ both damage legs,
// spend log, no save leg, no console dead-end) are the monster-independent
// delegate seam — canonical at pounce-shadow-dragon.test.jsx 'Pounce chip
// spends 2->1 after another creature turn...' (identical shape incl. the
// secondary-Necrotic thread) and legendary-uses.test.jsx 'MA-0127 disk red
// Pounce'; the "(N left)" counter / NOT-swallowed header render at
// pounce-shadow-dragon.test.jsx 'header + chip faces'; refusal legs at
// legendary-uses.test.jsx 'MA-0070 exhausted (3/3)' and 'MA-0021 turn
// latch', own-turn popup at pounce-shadow-dragon.test.jsx 'own-turn click
// refuses honestly' (canonical); generic header/delegate/gate parser
// behavior at monsterLegendaryUses.test.js ('MA-0021 header / max /
// remaining', 'MA-0022 delegates_to resolution'). The Terrifying Presence
// child row is full-row locked by its owner file
// (terrifying-presence-dracolich.test.jsx 'MA-0622 monsters.json data
// lock').
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';
import { legendaryHeaderAction, legendaryDelegateAction, legendaryDelegateAttackName } from '../../services/encounters/monsterLegendaryUses.js';

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => ({
  rollAttack: null, rollDamage: null, rollSavingThrow: null,
}));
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

const CREATURES = [
  { name: 'Dracolich 1', type: 'npc', monsterType: 'dragon', targetName: 'Bandit 1', currentHp: 225, maxHp: 225, ac: 20, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 999, maxHp: 999, ac: 12, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const dracolich = () => monstersData.find(m => m.name === 'Dracolich');
const legendaryRows = () => dracolich().legendary_actions;

// Verbatim full-row toEqual locks re-verified against monsters.json bytes
// (#2226-era canon; header/children SAME pass, §165: children carry no
// per-child `uses` — structurally guaranteed by the full-row locks).
// Seam dispatch pinned by reference-identity: the header row is parsed as
// THE header (not a swallowed Pounce) and Pounce resolves the dracolich's
// OWN Rend row labelled "Pounce (Rend attack)".
describe('MA-0620/MA-0621 monsters.json data: dracolich legendary full-row locks + delegate-seam dispatch', () => {
  it('header rows[0] uses:1 / Pounce full-row delegates_to Rend (advisory prose, no own numbers) resolving own Rend +13 / 2d10 + 7 Slashing + 1d8 Necrotic / Sickening Ray numeric spellchild +11, 3d8 Poison, hit_conditions ["poisoned"], no save leg', () => {
    const header = legendaryRows()[0];
    expect(header).toEqual({
      name: 'Legendary Action Uses: 1',
      uses: 1,
      description: "The dracolich takes 1 legendary action, choosing from the options below. Only one legendary action option can be used at a time and only immediately after another creature's turn. The dracolich regains expended legendary uses at the start of its turn.",
    });
    expect(legendaryHeaderAction(dracolich())).toBe(header);

    const pounce = legendaryRows().find(a => a.name === 'Pounce');
    expect(pounce).toEqual({
      name: 'Pounce',
      delegates_to: 'Rend',
      description: 'The dracolich moves up to half its Speed (movement advisory — GM moves the token; no movement-distance consumer), and it makes one Rend attack.',
    });

    const sickeningRay = legendaryRows().find(a => a.name === 'Sickening Ray');
    expect(sickeningRay).toEqual({
      name: 'Sickening Ray',
      attack_bonus: 11,
      spell_attack_bonus: 11,
      range: '60 feet',
      damage_dice_primary: '3d8',
      damage_type_primary: 'Poison',
      hit_conditions: ['poisoned'],
      description: "The dracolich uses Spellcasting to cast <em>Ray of Sickness</em> (level 2 version): Ranged Spell Attack: +11 to hit. Hit: 3d8 Poison damage, and the target has the <strong>Poisoned</strong> condition until the end of its next turn (MA-0010 hit_conditions seam; end-of-target-turn expiry anchor is GM-enforced, CLA-325). The dracolich can't take this action again until the start of its next turn.",
    });

    const rend = dracolich().actions.find(a => a.name === 'Rend');
    expect(rend).toEqual({
      name: 'Rend',
      description: 'Melee Attack Roll: +13, reach 10 ft. <strong>Hit:</strong> 18 (2d10 + 7) Slashing damage plus 4 (1d8) Necrotic damage.',
      attack_bonus: 13,
      reach: '10 ft.',
      damage_dice_primary: '2d10 + 7',
      damage_type_primary: 'Slashing',
      damage_dice_secondary: '1d8',
      damage_type_secondary: 'Necrotic',
    });
    expect(legendaryDelegateAction(dracolich(), pounce)).toBe(rend);
    expect(legendaryDelegateAttackName(pounce, rend)).toBe('Pounce (Rend attack)');
  });
});

// MA-0219/MA-0621 live seam — the lane unique to this monster: a NUMERIC
// legendary spellchild carrying hit_conditions. The generic .mc-dice-link
// press (no gated prose chip) spends the use, rolls +11 with 3d8 Poison
// spell-origin damage and threads the MA-0010 hitClause ["poisoned"]
// labelled "Sickening Ray" — no save leg, no console silent-burn, spend
// logged, MA-0073 once-per-turn clause latches. Press-shape restatements
// live with their owners (see header cites).
describe('MA-0621 MonsterCardModal Sickening Ray spellchild press — spend, +11 roll, poisoned hitClause, zero silent burn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Bandit 1', creatures: CREATURES };
  });

  it('+11 spell chip press spends 1, rolls 3d8 Poison spell-origin with poisoned hitClause, logs the spend, stamps the cooldown, no save leg, zero console dead-end', async () => {
    runtime.store['Dracolich 1.monsterLegendaryUses'] = { max: 1, used: 0 };
    const m = makeMonster({
      name: 'Dracolich',
      actions: dracolich().actions,
      legendary_actions: dracolich().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Dracolich 1', creatures: CREATURES })} />);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const row = Array.from(document.querySelectorAll('.mc-action')).find(r => (r.querySelector('strong')?.textContent || '').startsWith('Sickening Ray'));
    expect(row.querySelector('.mc-dice-link-legendary')).toBe(null);
    const chip = row.querySelector('.mc-dice-link');
    expect(chip.textContent).toContain('+11');
    fireEvent.click(chip);
    await waitFor(() => expect(runtime.store['Dracolich 1.monsterLegendaryUses']).toEqual({ max: 1, used: 1 }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Sickening Ray');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(11);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('3d8');
    expect(options.damageType).toBe('Poison');
    expect(options.isSpellDamage).toBe(true);
    expect(options.hitClause).not.toBeNull();
    expect(options.hitClause.conditions).toEqual(['poisoned']);
    expect(options.hitClause.attackName).toBe('Sickening Ray');
    const spend = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use' && /Sickening Ray/.test(e.description));
    expect(spend.description).toMatch(/expends a legendary use for Sickening Ray/);
    expect(runtime.store['Dracolich 1.monsterLegendaryActionCooldowns']?.sickening_ray).toBeTruthy();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });
});
