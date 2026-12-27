// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:21:29
// MA-0306/MA-0307/MA-0308 regression: Arch-hag legendary_actions[0] carried
// "Legendary Action Uses: 3 (4 in Lair)" ONLY as name-text — no numeric
// `uses` — so legendaryHeaderAction() returned null and the card rendered the
// UNGATED branch (no counter, Hag's Swipe / Malicious Magic bare prose with
// 0 affordances, zero-delta clicks). Fix was DATA-only: header "uses":3 arms
// the counter/spend/refusal/regain economy; Hag's Swipe delegates_to
// "Spectral Claw" (MA-0220/0022 seam — the +14 / 3d6 + 7 Force + prone
// hit_conditions from MA-0302 ride the delegate); Malicious Magic is a
// cast-choice row with NO Spellcasting container to delegate into → the
// MA-0270/0271 advisory seam (advisory + honest advisory_message) spend +
// popup + ability_use record; its once-per-turn clause is enforced by the
// MA-0073 legendary gate cooldown.
//
// 2026-12-11 maintenance + drift resolution: owner prose-hygiene commits
// (b6fbb95eb/904314a00/c8e8ee73c) stripped internal authoring vocabulary
// from the arch-hag rows — the header's "(advisory — no lair flag consumer;
// GM-enforced)" note and Malicious Magic's "no Spellcasting container
// authored" advisory clause are gone; the rules text survives verbatim
// ("In its lair the hag has 4 uses." / "GM adjudicates spell choice; the
// once-per-turn clause is enforced by the legendary gate."). Sensible
// rendering, rules meaning intact → data pins re-set BYTE-EXACT (toBe) to
// the current disk strings so any future meaning-losing strip fails here.
// The live-press advisory log pin re-set off the stripped "advisory record"
// phrase onto the surviving row copy (buildLegendaryAdvisoryLog interpolates
// advisory_message — the phrase only survives in the fallback branch, which
// monsterLegendaryUses.test.js owns via Cloaked Flight). Live presses
// STRENGTHENED with exact spend-log arithmetic (expends-a-legendary-use
// verb ×1; "2 of 3 left" — the former hardcoded "4 in lair advisory" tail
// quirk is FIXED by fixpass#506 (the tail rides the header's "(N in Lair)"
// marker only; lair-less monsters get NO tail; androsphinx-lane precedent).
//
// TRIM (this pass): the old "anchor discipline" green/night/sea-hag test was
// VACUOUS — all three daughters carry legendary_actions: [] so every
// optional-chain assertion was trivially true; removed. The old direct
// buildLegendaryAdvisoryPopup/Log calls were redundant: builder chrome +
// fallback (invisibility) branch live in services/encounters/
// monsterLegendaryUses.test.js, and the advisory_message branch is exercised
// through this file's live press (same ownership split as the androsphinx/
// gynosphinx lanes) — the meaningful negative (advisory copy must not fall
// through to the invisibility fallback) moved onto the live popup assertion.
// Also dropped from the data locks: legendaryMaxUses/legendaryUsesRemaining
// (generic math, service-owned; the live "(3 left)" counter covers it) and
// the direct hasLegendaryCooldownClause/legendaryActionSlug calls (the
// byte-locked description plus the live refusal's
// malicious_magic_refused (once per turn) automationType pin both ends).
//
// CITATION-SKIP (generic engine, do not re-litigate here): counter/spend/
// latch/exhausted/regain/refusal mechanics — services/encounters/
// monsterLegendaryUses.test.js; modal render/latch/exhausted templates +
// delegated-roll face — MonsterCardModal.legendary-uses.test.jsx (aboleth
// Lash / red Pounce). The ma1581 tarrasque lane explicitly delegates the
// arch-hag Malicious Magic modal press leg to this file.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';
import {
  legendaryHeaderAction, legendaryDelegateAction, legendaryDelegateAttackName,
  MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY,
} from '../../services/encounters/monsterLegendaryUses.js';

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
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Thug 1', creatures: [] } }));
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
  { name: 'Arch-hag 1', type: 'npc', monsterType: 'Fey', targetName: 'TestPC', currentHp: 333, maxHp: 333, ac: 20, conditions: [] },
  { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32, conditions: [] },
  { name: 'Brute 1', type: 'npc', currentHp: 32, maxHp: 32, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const KEY = 'Arch-hag 1.monsterLegendaryUses';
const COOLDOWN_KEY = `Arch-hag 1.${MONSTER_LEGENDARY_ACTION_COOLDOWNS_KEY}`;

const hag = () => monstersData.find(m => m.index === 'arch-hag');
const legendary = () => hag().legendary_actions;
const row = (name) => legendary().find(a => a.name === name);
const clawRow = () => hag().actions.find(a => a.name === 'Spectral Claw');

// MA-0306 data lock: economy header authors numeric uses:3 (was: 3 only in
// the name string — legendaryHeaderAction null, ungated branch, no counter).
// The "(4 in Lair)" clause stays advisory; the 2026-12-11 strips left the
// lair 4-use rule byte-intact, pinned toBe here, and the aboleth byte-mirror
// (aboleth→hag shape) still detects one-sided sibling drift.
describe('MA-0306 monsters.json data: arch-hag legendary header authors uses:3', () => {
  it('rows[0] carries uses:3, arms legendaryHeaderAction, lair 4-use rule survives byte-exact, mirrors the aboleth sibling', () => {
    expect(legendary()[0].name).toBe('Legendary Action Uses: 3 (4 in Lair)');
    expect(legendary()[0].uses).toBe(3);
    expect(legendaryHeaderAction(hag())).toBe(legendary()[0]);
    expect(legendary()[0].description).toBe("Immediately after another creature's turn, the hag can expend a use to take one of the following actions. The hag regains all expended uses at the start of each of its turns. In its lair the hag has 4 uses.");
    const sibling = monstersData.find(m => m.index === 'aboleth').legendary_actions[0];
    expect(legendary()[0].description).toBe(sibling.description.replace(/\baboleth\b/g, 'hag'));
  });
});

// MA-0307: Hag's Swipe delegates_to the hag's OWN Spectral Claw attack row by
// exact actions[] name — no own numeric mechanic, no silent burn. The prone
// hit_conditions authored on Spectral Claw (MA-0302) ride the delegate.
describe('MA-0307 monsters.json data: Hag\'s Swipe delegates to Spectral Claw', () => {
  it('Hag\'s Swipe delegates_to Spectral Claw (no own numeric mechanic) and resolves the +14 / 3d6 + 7 Force prone row', () => {
    const swipe = row('Hag\'s Swipe');
    expect(swipe.delegates_to).toBe('Spectral Claw');
    expect(swipe.attack_bonus).toBeUndefined();
    expect(swipe.save_dc).toBeUndefined();
    expect(swipe.description).toBe('The hag makes one Spectral Claw attack.');
    const claw = clawRow();
    expect(claw.attack_bonus).toBe(14);
    expect(claw.damage_dice_primary).toBe('3d6 + 7');
    expect(claw.damage_type_primary).toBe('Force');
    expect(claw.hit_conditions).toEqual(['prone']);
    expect(legendaryDelegateAction(hag(), swipe)).toBe(claw);
    expect(legendaryDelegateAttackName(swipe, claw)).toBe('Hag\'s Swipe (Spectral Claw attack)');
  });
});

// MA-0308: Malicious Magic is a cast-choice row (Dimension Door / Hypnotic
// Pattern) with NO Spellcasting container to delegate into on the legendary
// block → MA-0270/0271 advisory seam. The 2026-12-11 strips removed the
// "no Spellcasting container authored" engine-vocabulary clause from
// advisory_message; the GM-adjudicates + legendary-gate directives survive
// and are pinned byte-exact. The canonical once-per-turn clause stays
// byte-intact in the description (the MA-0073 cooldown gate reads it — the
// live refusal leg below proves the seam end to end).
describe('MA-0308 monsters.json data: Malicious Magic advisory seam, honest copy', () => {
  it('advisory cast-choice row: no numeric mechanic, no delegate; byte-exact honest advisory_message; once-per-turn description', () => {
    const mm = row('Malicious Magic');
    expect(mm.advisory).toBe('malicious_magic');
    expect(mm.attack_bonus).toBeUndefined();
    expect(mm.save_dc).toBeUndefined();
    expect(mm.delegates_to).toBeUndefined();
    expect(mm.description).toBe('The hag uses Spellcasting to cast <em>Dimension Door</em> or <em>Hypnotic Pattern</em>. The hag can\'t take this action again until the start of its next turn.');
    expect(mm.advisory_message).toBe('casts Dimension Door or Hypnotic Pattern — GM adjudicates spell choice; the once-per-turn clause is enforced by the legendary gate.');
  });
});

// MA-0306 live seam: counter mounts, both prose children render gated chips,
// Hag's Swipe gated click spends + rolls the delegated +14 / 3d6 + 7 Force
// attack (prone clause), Malicious Magic gated click spends + advisory
// popup/log + stamps its once-per-turn cooldown and re-click at the NEXT
// boundary refuses. Spend logs pinned exactly-once with the honest remaining
// counter (double-spend guard). Generic exhausted/own-turn/regain refusals
// are owner-tested elsewhere (header CITATION-SKIP).
describe('MA-0306 MonsterCardModal arch-hag gated legendary economy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Thug 1', creatures: CREATURES };
  });

  function renderAHag(uses) {
    runtime.store[KEY] = uses;
    const m = makeMonster({
      name: 'Arch-hag',
      actions: hag().actions,
      legendary_actions: hag().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Arch-hag 1', creatures: CREATURES })} />);
  }
  function hagRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => r.textContent.startsWith(name));
  }

  it('header shows (3 left); both prose children render gated chips', () => {
    renderAHag({ max: 3, used: 0 });
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(3 left)');
    for (const name of ['Hag\'s Swipe', 'Malicious Magic']) {
      const chip = hagRow(name).querySelector('.mc-dice-link-legendary');
      expect(chip).not.toBe(null);
      expect(chip.textContent).toContain('Expend Legendary');
    }
  });

  it('Hag\'s Swipe gated click spends 1 and rolls the delegated +14 / 3d6 + 7 Force + prone clause, spend logged exactly once, zero console dead-end', async () => {
    renderAHag({ max: 3, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(hagRow('Hag\'s Swipe').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Hag\'s Swipe (Spectral Claw attack)');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(14);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('3d6 + 7');
    expect(options.damageType).toBe('Force');
    expect(options.hitClause.conditions).toEqual(['prone']);
    expect(options.targetName).toBe('TestPC');
    await waitFor(() => {
      const spends = addEntry.mock.calls.map(c => c[1]).filter(e => /expends a legendary use for Hag's Swipe/.test(String(e.description)));
      expect(spends.length).toBe(1);
      expect(spends[0].description).toMatch(/2 of 3 left/);
    });
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });

  it('Malicious Magic gated click spends 1 + advisory popup/log + stamps cooldown, zero rolls; NEXT-boundary re-click refuses once-per-turn, zero extra spend', async () => {
    renderAHag({ max: 3, used: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(hagRow('Malicious Magic').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalled());
    const html = String(setPopupHtml.mock.calls.map(c => String(c[0])).find(h => /Malicious Magic/.test(h)));
    expect(html).toMatch(/Legendary Action — Malicious Magic/);
    expect(html).toMatch(/casts Dimension Door or Hypnotic Pattern/);
    // the row's own honest copy must win — never the MA-0058 invisibility fallback
    expect(html).not.toMatch(/invisibility/);
    await waitFor(() => expect(addEntry.mock.calls.map(c => c[1]).some(e =>
      e.type === 'ability_use' && e.abilityName === 'Malicious Magic' && /GM adjudicates spell choice/.test(String(e.description)))).toBe(true));
    // once-per-turn cooldown stamped on the spend
    expect(runtime.store[COOLDOWN_KEY]).toMatchObject({ malicious_magic: expect.any(Object) });
    // advance to another creature's turn boundary (turn latch no longer matches;
    // the arch-hag row's own once-per-turn gate must hold)
    ctx.value = { round: 1, activeCreatureName: 'Brute 1', creatures: CREATURES };
    fireEvent.click(hagRow('Malicious Magic').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(addEntry.mock.calls.map(c => c[1]).some(e =>
      /malicious_magic_refused \(once per turn\)/.test(String(e.automationType)))).toBe(true));
    expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 });
    // refusal spent nothing: the spend log stays exactly-once with honest remainder
    await waitFor(() => {
      const spends = addEntry.mock.calls.map(c => c[1]).filter(e => /expends a legendary use for Malicious Magic/.test(String(e.description)));
      expect(spends.length).toBe(1);
      expect(spends[0].description).toMatch(/2 of 3 left/);
    });
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });
});