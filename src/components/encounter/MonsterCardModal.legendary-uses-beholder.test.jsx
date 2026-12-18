// @maintained-by-ai 2026-12-11
// MA-0375 regression: Beholder legendary header was display-only prose
// ("Legendary Action Uses: 3 (4 in Lair)" with NO `uses` field) —
// legendaryHeaderAction() returned null and the card rendered the UNGATED
// branch (no counter, zero chips, forced clicks fire-free). Fix was
// DATA-only, mirroring the verified MA-0227 (ancient green) / MA-0306
// (arch-hag) shape: header uses:3 arms the counter/spend/refusal economy;
// Chomp gets delegates_to:"Bite" (MA-0022 seam — Bite +8 / 3d6+3 Piercing
// verified live at the click ctx); Glare gets the MA-0058/0270 eye_rays
// advisory seam with row-authored honest copy (Eye Rays multi-ray block is
// MA-0374 unparseable — advisory spend + "GM picks one eye ray"
// adjudication is the honest engine seam; MA-0164 silent-burn rule: every
// child row resolves a mechanic, proven live by the two effect-distinct
// clicks below).
//
// 2026-12-11 maintenance + drift resolution: owner prose-hygiene commits
// (b6fbb95eb/904314a00/c8e8ee73c) stripped internal authoring vocabulary
// from the beholder rows — Glare's advisory_message lost its "advisory
// record" lead-in and the "MA-0374 pending subsystem" tag; the GM
// directives survive verbatim ("GM picks one eye ray and adjudicates its
// save/damage. Canonical cost is 1 legendary use."). Sensible rendering,
// rules meaning intact → data locks re-set BYTE-EXACT (toBe) to the current
// disk strings, and the live-press advisory log pin re-set off the stripped
// "advisory record" phrase onto the interpolated surviving row copy
// (buildLegendaryAdvisoryLog interpolates advisory_message — the phrase only
// survives in the invisibility fallback branch, service-owned;
// arch-hag/androsphinx precedent). Live presses STRENGTHENED with exact
// spend-log arithmetic (expends-a-legendary-use verb ×1; "2 of 3 left") —
// double-spend guard.
// DATA CONSISTENCY (SESSION 25 adjudication, Wave 9 ruling (a) — BACKFILL THE
// PROSE, 2026-12-18): the header is NAMED "(4 in Lair)" and its description
// formerly OMITTED the "In its lair the beholder has 4 uses." sentence every
// other 4-in-Lair header carries — the omission was verified PRE-EXISTING
// (absent before hygiene merge 09b68d2e2). Owner ruling: monsters.json now
// carries the sibling-idiom sentence; the byte-exact pin below locks the
// COMPLETE string (the old omission lock is retired — its premise, "disk
// reality is the omission", is false as of the backfill).
//
// TRIM (this pass): the exhausted (3/3) refusal clone was REMOVED —
// MonsterCardModal.legendary-uses.test.jsx's canonical MA-0070 lane (live +
// green, verified 2026-12-11) explicitly absorbs per-monster exhausted
// clones (the gate fires before chip-type dispatch, so the attack-chip face
// adds nothing), and the service owner monsterLegendaryUses.test.js pins
// the refusal popup + legendary_use_refused wording byte-exactly.
//
// Cite-skipped generics (covered by owners — verified):
// - gate / spend / turn-latch / exhausted / refusal / regain units +
//   advisory builder chrome + invisibility fallback branch:
//   src/services/encounters/monsterLegendaryUses.test.js
// - modal counter mount, delegated click, exhausted refusal, turn-latch
//   lanes: src/components/encounter/MonsterCardModal.legendary-uses.test.jsx
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';
import { legendaryHeaderAction, legendaryDelegateAction } from '../../services/encounters/monsterLegendaryUses.js';

vi.mock('../char-sheet/modals/shared/SaveAttackAoeModal.jsx', () => ({
  default: () => <div className="sp-overlay sphere-picker-stub" />,
}));

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 10, rolls: [3, 3, 4], modifier: 0 })),
}));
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
  { name: 'Beholder 1', type: 'npc', monsterType: 'aberration', targetName: 'TestPC', currentHp: 136, maxHp: 136, ac: 17, conditions: [] },
  { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const KEY = 'Beholder 1.monsterLegendaryUses';
const LATCH_KEY = 'Beholder 1._legendaryUses_usedRound';

const beholder = () => monstersData.find(m => m.name === 'Beholder');
const row = (name) => beholder().legendary_actions.find(a => a.name === name);

describe('MA-0375 monsters.json data: beholder legendary rows by-name locks', () => {
  it('header authors uses:3 — legendaryHeaderAction resolves it (was prose-only null); byte-exact description with the Wave 9 ruling lair sentence (see header note)', () => {
    const header = row('Legendary Action Uses: 3 (4 in Lair)');
    expect(header.uses).toBe(3);
    expect(legendaryHeaderAction(beholder())).toBe(header);
    expect(header.description).toBe("Immediately after another creature's turn, the beholder can expend a use to take one of the following actions. The beholder regains all expended uses at the start of each of its turns. In its lair the beholder has 4 uses.");
  });

  it('Chomp delegates_to Bite, no own numeric mechanic; delegate resolves the real Bite row (MA-0022 seam)', () => {
    const chomp = row('Chomp');
    expect(chomp.delegates_to).toBe('Bite');
    expect(chomp.attack_bonus).toBeUndefined();
    expect(chomp.save_dc).toBeUndefined();
    expect(chomp.advisory).toBeUndefined();
    expect(chomp.description).toBe('The beholder makes two Bite attacks.');
    expect(legendaryDelegateAction(beholder(), chomp)).toBe(beholder().actions.find(a => a.name === 'Bite'));
  });

  it('Glare is the eye_rays advisory row — no fabricated ray numbers, byte-exact honest GM-adjudication copy (MA-0058 seam)', () => {
    const glare = row('Glare');
    expect(glare.advisory).toBe('eye_rays');
    expect(glare.attack_bonus).toBeUndefined();
    expect(glare.save_dc).toBeUndefined();
    expect(glare.damage_dice_primary).toBeUndefined();
    expect(glare.delegates_to).toBeUndefined();
    expect(glare.description).toBe('The beholder uses Eye Rays.');
    expect(glare.advisory_message).toBe('uses Eye Rays — GM picks one eye ray and adjudicates its save/damage. Canonical cost is 1 legendary use.');
  });
});

// Live seam: counter mounts, gated effect-distinct clicks run their honest
// lanes once. Exhausted refusal is owner-tested (canonical MA-0070 — see
// header TRIM note); own-turn + turn-latch refusals are service/template
// generics (cite-skipped header above).
describe('MA-0375 MonsterCardModal beholder gated legendary economy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Thug 1', creatures: CREATURES };
  });

  function renderBeholder(uses) {
    if (uses !== undefined) runtime.store[KEY] = uses;
    const m = makeMonster({
      name: 'Beholder',
      actions: beholder().actions,
      legendary_actions: beholder().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Beholder 1', creatures: CREATURES })} />);
  }
  function beholderRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => r.textContent.startsWith(name));
  }

  it('header shows (3 left); Chomp and Glare render gated Expend Legendary chips', () => {
    renderBeholder({ max: 3, used: 0 });
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(3 left)');
    for (const name of ['Chomp', 'Glare']) {
      const chip = beholderRow(name).querySelector('.mc-dice-link-legendary');
      expect(chip, name).not.toBe(null);
      expect(chip.textContent).toContain('Expend Legendary');
    }
  });

  it('cold start: no store entry → Chomp gated click spends 1 (creates uses + turn latch), rolls delegated +8 / 3d6+3 Piercing Bite, spend logged exactly once with honest remainder, zero console dead-end', async () => {
    renderBeholder();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runtime.store[KEY]).toBeUndefined();
    fireEvent.click(beholderRow('Chomp').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(runtime.store[LATCH_KEY]).toEqual({ round: 1, activeCreature: 'Thug 1' }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Chomp (Bite attack)');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(8);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('3d6 + 3');
    expect(options.damageType).toBe('Piercing');
    expect(options.targetName).toBe('TestPC');
    await waitFor(() => {
      const spends = addEntry.mock.calls.map(c => c[1]).filter(e =>
        e.type === 'ability_use' && /Beholder 1 expends a legendary use for Chomp/.test(String(e.description)));
      expect(spends.length).toBe(1);
      expect(spends[0].description).toMatch(/2 of 3 left/);
    });
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });

  it('Glare gated click spends 1 and lands the advisory record — byte-exact surviving row copy in popup + ability_use log (exactly once), never the invisibility fallback, zero rolls', async () => {
    renderBeholder();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(beholderRow('Glare').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalled());
    const html = String(setPopupHtml.mock.calls[0][0]);
    expect(html).toContain('Legendary Action — Glare');
    expect(html).toContain('GM picks one eye ray');
    // the row's own honest copy must win — never the MA-0058 invisibility fallback
    expect(html).not.toMatch(/invisibility/);
    await waitFor(() => {
      const records = addEntry.mock.calls.map(c => c[1]).filter(e =>
        e.type === 'ability_use' && /Beholder 1 legendary action Glare:/.test(String(e.description)));
      expect(records.length).toBe(1);
      expect(records[0].description).toBe('Beholder 1 legendary action Glare: Beholder 1 uses Eye Rays — GM picks one eye ray and adjudicates its save/damage. Canonical cost is 1 legendary use.');
    });
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });
});
