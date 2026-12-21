// @maintained-by-ai 2026-12-18
// W15(a) shared-module pins — saveRollAdvantage.js is the ONE canonical
// save-roll advantage lane (owner ruling, test-maintain-gated.md SESSION 25
// Wave 15: "REROLLS READ ALL ADVANTAGE SOURCES"). This file pins:
// - the FULL advantage census (computeSaveAdvantage): every passive source —
//   saveModifiers (CLA-034 condition key + CLA-324 against_spell + the #22
//   situation-detection disjuncts: 'magic' / unconditional ability-scoped /
//   'not_incapacitated'), Dodge
//   (BA-001 2024 gate, DEX-only), Zealous Presence, Beacon of Hope (SP-014
//   root te + WIS + target match), Circle of Power, Holy Aura, Holy Nimbus —
//   plus the census-ORDER law (explicit flag > disadvantage-cancels-passives
//   > passive sources).
// - the consolidated RAW-offset arithmetic (rollSaveDice/saveRollMode): the
//   three former copies (primary modal fixpass#453 · concentration twin ·
//   reroll helper fixpass#454 rollRerollDice) live here now — one canonical
//   copy, no duplicate arithmetic survives.
// End-to-end faces pinned elsewhere (not repeated here): the reroll lane's
// passive-source pins in savePromptHandlers.disciplined-survivor.test.js
// (W15(a) describe); the concentration twin's identical arithmetic in
// concentrationPromptRoll.te-disadvantage.test.js; the primary modal's
// per-source pins in the SavePromptModal.{holy-aura,dodge-2024,zealous-
// presence,evasion-effects,cla034-conditional-save-advantage} lanes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Keyed runtime store + throwing dice queue (the te-disadvantage idiom):
// the census reads route through getRuntimeValue; the queue THROWS when a
// roll reaches for an unstaged die, so the exact die count is pinned — a
// mutant that rolls a second die on the equal-flags face fails loudly.
let runtimeStore = {};
let diceQueue = [];

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../dice/diceRoller.js', () => ({
  rollD20: () => {
    if (diceQueue.length === 0) {
      throw new Error('rollD20 called with an empty dice queue — test staged too few dice');
    }
    return diceQueue.shift();
  },
}));

// The census's Holy Aura / Holy Nimbus faces live in savePromptUtils — mocked
// at the seam so the unit pins the CENSUS, not the te/targetEffects readers
// (those are pinned by savePromptUtils.test.js + the modal lanes). Circle of
// Power is NOT mocked: the REAL isCircleOfPowerActive reads the campaign root
// targetEffects through getRuntimeValue, so the store rows below drive it.
vi.mock('../../components/common/savePromptUtils.js', () => ({
  getHolyAuraSaveAdvantage: vi.fn(() => false),
  getHolyNimbusSaveAdvantage: vi.fn(() => false),
}));

import { computeSaveAdvantage, rollSaveDice, saveRollMode } from './saveRollAdvantage.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getHolyAuraSaveAdvantage, getHolyNimbusSaveAdvantage } from '../../components/common/savePromptUtils.js';

const PROMPT = { targetName: 'Hero', saveType: 'con', saveDc: 15 };
const BASE = {
  current: PROMPT,
  campaignName: 'test-campaign',
  hasDisadvantage: false,
  saveModifiers: [],
  characters: [{ name: 'Hero' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  runtimeStore = {};
  diceQueue = [];
  getRuntimeValue.mockReset();
  getRuntimeValue.mockImplementation((name, key) => runtimeStore[`${name}:${key}`] ?? null);
  getHolyAuraSaveAdvantage.mockReset();
  getHolyAuraSaveAdvantage.mockReturnValue(false);
  getHolyNimbusSaveAdvantage.mockReset();
  getHolyNimbusSaveAdvantage.mockReturnValue(false);
});

describe('computeSaveAdvantage — the full census (W15(a))', () => {
  it('the explicit prompt flag grants advantage — and outranks disadvantage', () => {
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, advantage: true }, hasDisadvantage: true })).toBe(true);
  });

  it('disadvantage cancels every passive source — census order (only the flag outranks it)', () => {
    // Every source below WOULD grant on its own (dodge active on a DEX save,
    // Circle of Power + Holy Aura live) — the census-order leg returns false
    // before any of them is consulted.
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ effect: 'dodge' }];
      if (key === 'targetEffects') return [{ target: 'Hero', effect: 'circle_of_power' }];
      return null;
    });
    getHolyAuraSaveAdvantage.mockReturnValue(true);
    expect(computeSaveAdvantage({ ...BASE, hasDisadvantage: true, current: { ...PROMPT, saveType: 'dex' } })).toBe(false);
  });

  it('saveModifiers condition match grants advantage (CLA-034 — keyed on the SAVE\'s condition)', () => {
    const saveModifiers = [{ target: 'saving_throw', effect: 'advantage', condition: 'poison' }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, condition: 'poison' }, saveModifiers })).toBe(true);
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveConditions: ['poison'] }, saveModifiers })).toBe(true);
    // keyed on the save's condition — a prompt carrying no matching condition saves nothing.
    expect(computeSaveAdvantage({ ...BASE, saveModifiers })).toBe(false);
  });

  it('against_spell saveModifiers grant only on spell-origin saves (CLA-324)', () => {
    const saveModifiers = [{ target: 'saving_throw', effect: 'advantage', condition: 'against_spell' }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, isSpellDamage: true }, saveModifiers })).toBe(true);
    expect(computeSaveAdvantage({ ...BASE, saveModifiers })).toBe(false);
  });

  // #22 (digest, owner ruling SESSION 29 wave-77 — "build full situation-
  // detection"; RAW-backed): the save-advantage producer gap. Each pin pairs
  // the TRIGGERING situation (grants) with the NON-triggering one (does NOT
  // grant) — the census disjuncts behind Gnome Cunning / Gnomish Cunning /
  // Danger Sense (2024).
  it('Gnome Cunning (2014) grants on magic-origin INT/WIS/CHA saves only', () => {
    const saveModifiers = [{ target: 'saving_throw', effect: 'advantage', condition: 'magic', abilities: ['INT', 'WIS', 'CHA'] }];
    // magic-origin via the prompt flag (the CLA-324 channel):
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'wis', isSpellDamage: true }, saveModifiers })).toBe(true);
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'int', isSpellDamage: true }, saveModifiers })).toBe(true);
    // magic-origin via a spell-save campaign lastAttack (attacker match):
    runtimeStore['campaign:lastAttack'] = { rollType: 'spell-save', attackerName: 'Evoker 1' };
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'cha', attackerName: 'Evoker 1' }, saveModifiers })).toBe(true);
    // ability scope — a CON save against magic grants nothing:
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'con', isSpellDamage: true }, saveModifiers })).toBe(false);
    // non-magic origin — an unrelated WIS save grants nothing:
    delete runtimeStore['campaign:lastAttack'];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'wis' }, saveModifiers })).toBe(false);
  });

  it('Gnomish Cunning (2024 — unconditional) grants on INT/WIS/CHA saves only', () => {
    // The corrected 2024 disk shape: NO condition + the ability list
    // (PHB-2024 p.191 — the 2014 "against magic" qualifier is retired).
    const saveModifiers = [{ target: 'saving_throw', effect: 'advantage', abilities: ['INT', 'WIS', 'CHA'] }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'wis' }, saveModifiers })).toBe(true);
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'cha' }, saveModifiers })).toBe(true);
    // ability scope — a DEX/CON/STR save grants nothing:
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'dex' }, saveModifiers })).toBe(false);
    expect(computeSaveAdvantage(BASE)).toBe(false);
  });

  it('Danger Sense (2024) grants on DEX saves unless the target is Incapacitated', () => {
    // The corrected 2024 disk shape: 'not_incapacitated' token + DEX scope
    // (PHB-2024 — "Advantage on Dexterity saving throws unless you have the
    // Incapacitated condition").
    const saveModifiers = [{ target: 'saving_throw', effect: 'advantage', condition: 'not_incapacitated', abilities: ['DEX'] }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'dex' }, saveModifiers })).toBe(true);
    // ability scope — a non-DEX save grants nothing:
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'wis' }, saveModifiers })).toBe(false);
    // Incapacitated suppression (the save-lane activeConditions idiom):
    runtimeStore['Hero:activeConditions'] = ['incapacitated'];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'dex' }, saveModifiers })).toBe(false);
  });

  it('the 2014 visible_effect row stays inert — no visibility producer exists (#22 STOP+REPORT blocker)', () => {
    // RAW 2014 requires BOTH "effects that you can see" AND not
    // blinded/deafened/incapacitated; the app has NO visibility signal, so the
    // census grants NOTHING on the visible_effect token (owner short-list
    // pending — do not "fix" by dropping the see-leg; that over-grants).
    const saveModifiers = [{ target: 'saving_throw', effect: 'advantage', condition: 'visible_effect', abilities: ['DEX'] }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'dex', isSpellDamage: true }, saveModifiers })).toBe(false);
  });

  it('Dodge grants on 5e DEX saves only (BA-001 ruleset gate)', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs' ? [{ effect: 'dodge' }] : null));
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'dex' } })).toBe(true);
    // DEX-only:
    expect(computeSaveAdvantage({ ...BASE })).toBe(false);
    // BA-001: 2024 Dodge grants no saving-throw benefit.
    expect(computeSaveAdvantage({
      ...BASE,
      current: { ...PROMPT, saveType: 'dex' },
      characters: [{ name: 'Hero', rules: '2024' }],
    })).toBe(false);
  });

  it('Zealous Presence grants blanket advantage (advantage_attacks_and_saves buff)', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs' ? [{ effect: 'advantage_attacks_and_saves' }] : null));
    expect(computeSaveAdvantage(BASE)).toBe(true);
  });

  it('Beacon of Hope grants on WIS saves only (SP-014 root te + target match)', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'targetEffects' ? [{ target: 'Hero', effect: 'beacon_of_hope' }] : null));
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'wis' } })).toBe(true);
    // WIS-only:
    expect(computeSaveAdvantage(BASE)).toBe(false);
    // cross-target never grants:
    getRuntimeValue.mockImplementation((name, key) => (key === 'targetEffects' ? [{ target: 'Someone Else', effect: 'beacon_of_hope' }] : null));
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'wis' } })).toBe(false);
  });

  // #20(a) Foresight (owner ruling 2026-12-20 — RAW-backed census extension):
  // "advantage on attack rolls, ability checks, and saving throws" (2014) /
  // "Advantage on D20 Tests" (2024) — ANY save, root te + target match.
  it('Foresight grants advantage on ANY save (root te, target match)', () => {
    runtimeStore['campaign:targetEffects'] = [{ target: 'Hero', effect: 'foresight' }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'dex' } })).toBe(true);
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'wis' } })).toBe(true);
    // cross-target never grants:
    runtimeStore['campaign:targetEffects'] = [{ target: 'Someone Else', effect: 'foresight' }];
    expect(computeSaveAdvantage(BASE)).toBe(false);
  });

  // #20(b) Empyrean Bolster (owner ruling 2026-12-20 — RAW-backed): "the
  // empyrean and each ally within 30 feet of it gain Advantage on D20 Tests"
  // (monsters.json legendary action) — ANY save, root te + target match.
  it('Empyrean Bolster grants advantage on ANY save (root te, target match)', () => {
    runtimeStore['campaign:targetEffects'] = [{ target: 'Hero', effect: 'bolster_advantage', source: 'Empyrean 1' }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveType: 'con' } })).toBe(true);
    // cross-target never grants:
    runtimeStore['campaign:targetEffects'] = [{ target: 'Someone Else', effect: 'bolster_advantage' }];
    expect(computeSaveAdvantage(BASE)).toBe(false);
  });

  // #20(c) Protection from Poison (owner ruling 2026-12-20 — RAW-scoped):
  // "advantage on saving throws against being poisoned" (2014) / "to avoid or
  // end the Poisoned condition" (2024) — POISON saves ONLY. The retired
  // blanket-while-poisoned face (conditionEffects.js) is the false face this
  // pin falsifies: an unrelated save while the buff stands grants NOTHING.
  it('Protection from Poison grants on poison saves only (RAW-scoped)', () => {
    runtimeStore['Hero:activeBuffs'] = [{ name: 'Protection from Poison', saveAdvantageTypes: ['poisoned'] }];
    // poison-condition save (the CLA-034 channel, both key spellings):
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveConditions: ['poisoned'] } })).toBe(true);
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, condition: 'poison' } })).toBe(true);
    // an UNRELATED save while the buff stands grants nothing:
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveConditions: ['frightened'] } })).toBe(false);
    expect(computeSaveAdvantage(BASE)).toBe(false);
    // buff without the poisoned marker: no grant even on a poison save.
    runtimeStore['Hero:activeBuffs'] = [{ name: 'Protection from Poison' }];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveConditions: ['poisoned'] } })).toBe(false);
    // no buff at all:
    delete runtimeStore['Hero:activeBuffs'];
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, saveConditions: ['poisoned'] } })).toBe(false);
  });

  it('Circle of Power grants blanket advantage', () => {
    runtimeStore['campaign:targetEffects'] = [{ target: 'Hero', effect: 'circle_of_power' }];
    expect(computeSaveAdvantage(BASE)).toBe(true);
  });

  it('Holy Aura grants advantage to warded targets', () => {
    getHolyAuraSaveAdvantage.mockReturnValue(true);
    expect(computeSaveAdvantage(BASE)).toBe(true);
  });

  it('Holy Nimbus grants source-restricted advantage', () => {
    getHolyNimbusSaveAdvantage.mockReturnValue(true);
    expect(computeSaveAdvantage({ ...BASE, current: { ...PROMPT, attackerName: 'Pit Fiend' } })).toBe(true);
  });

  it('no source → no advantage', () => {
    expect(computeSaveAdvantage(BASE)).toBe(false);
  });
});

describe('rollSaveDice — the consolidated RAW-offset arithmetic', () => {
  it('equal flags (both or neither) roll ONE physical die', () => {
    diceQueue = [12];
    expect(rollSaveDice(true, true)).toEqual({ roll1: 12, roll2: 12, finalRoll: 12 });
    diceQueue = [7];
    expect(rollSaveDice(false, false)).toEqual({ roll1: 7, roll2: 7, finalRoll: 7 });
  });

  it('advantage keeps the HIGHER of two dice', () => {
    diceQueue = [4, 17];
    expect(rollSaveDice(true, false)).toEqual({ roll1: 4, roll2: 17, finalRoll: 17 });
  });

  it('disadvantage keeps the LOWER of two dice', () => {
    diceQueue = [15, 3];
    expect(rollSaveDice(false, true)).toEqual({ roll1: 15, roll2: 3, finalRoll: 3 });
  });
});

describe('saveRollMode — the mode matches the die actually rolled', () => {
  it('normal when the flags are equal (a lone die is never adv/dis)', () => {
    expect(saveRollMode(true, true)).toBe('normal');
    expect(saveRollMode(false, false)).toBe('normal');
  });

  it('advantage / disadvantage faces', () => {
    expect(saveRollMode(true, false)).toBe('advantage');
    expect(saveRollMode(false, true)).toBe('disadvantage');
  });
});