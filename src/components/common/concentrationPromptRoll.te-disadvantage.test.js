// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0038 unit tests — resolveConcentrationRoll: te-driven concentration
// disadvantage (Adult Black Dragon's Cloud of Insects failed-save clause).
//
// Mock boundaries (true seams only, mirroring ConcentrationPromptModal.test.jsx):
// - dice: deterministic queued values via rollD20; the queue throws if the
//   function reaches for a die the test never staged, so the exact die count
//   is pinned (alongside each test's rawRolls assertion), never NaN-silent.
// - runtime store: getRuntimeValue; its targetEffects array is the only
//   source of te data. The REAL selectors — getActiveTargetEffect,
//   getHolyAuraSaveAdvantage, hasSaveModifier, getAbilitySaveBonus — run
//   against realistic character shapes: te target-matching and save-bonus
//   arithmetic are production behavior, never encoded into stubs.
//
// Covered elsewhere, not repeated here:
// - Modal queue / dismissal / submission contract: ConcentrationPromptModal.test.jsx
// - Attacker-modifier concentration_breaker keep-low + the 2024 War Caster
//   concentration_saving_throws keep-high face (end-to-end):
//   ConcentrationPromptModal.test.jsx
// - Holy Aura advantage end-to-end and advantage-vs-breaker offsets:
//   ConcentrationPromptModal.holy-aura.test.jsx
// - Restore Balance (CLA-295, B4-2) armed-flag seam:
//   concentrationPromptRoll.restore-balance.test.js. resolveConcentrationRoll is
//   ASYNC from B4-2 (the cancel seam lives at its roll resolution), so this
//   file's pins await it; its disadvantage legs consult the armed flag and
//   ALWAYS miss (the store stub never arms a holder — getRuntimeValue answers
//   null for every key but targetEffects), so the pins below are the
//   consume-miss bytes: the computed mode stands.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Te data lives in the campaign runtime store — the single source of truth
// the real getActiveTargetEffect / getHolyAuraSaveAdvantage read through.
let targetEffects = [];
let diceQueue = [];

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (_key, propertyName) => (propertyName === 'targetEffects' ? targetEffects : null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: () => {
    if (diceQueue.length === 0) {
      throw new Error('rollD20 called with an empty dice queue — test staged too few dice');
    }
    return diceQueue.shift();
  },
}));

import { resolveConcentrationRoll } from './concentrationPromptRoll.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'AberrantSorcerer';
const BREAKER = 'Adult Black Dragon 1';

// Prompt: Haste concentration save, DC 13, forced by the dragon.
const current = { targetName: TARGET, spellName: 'Haste', dc: 13, attackerName: BREAKER };

// Real getAbilitySaveBonus shape: save (+3) must win over raw bonus (+2),
// proving totals here flow through the real selector, not a pinned number.
const roller = {
  name: TARGET,
  computedStats: { abilities: [{ name: 'Constitution', bonus: 2, save: 3 }] },
};

function runRoll(characters = [roller], auraBonus = 0) {
  return resolveConcentrationRoll({ current, characters, campaignName: CAMPAIGN, auraBonus, auraSourceName: undefined });
}

beforeEach(() => {
  targetEffects = [];
  diceQueue = [];
});

describe('resolveConcentrationRoll — concentration_disadvantage te (MA-0038)', () => {
  it('rolls 2d20 keep-low attributed to the te action and breaks the save below DC', async () => {
    targetEffects = [{ target: TARGET, effect: 'concentration_disadvantage', source: BREAKER, actionName: 'Cloud of Insects' }];
    diceQueue = [17, 4];

    const r = await runRoll();

    expect(r.rawRolls).toEqual([17, 4]);
    expect(r.roll).toBe(4);
    expect(r.saveBonus).toBe(3);
    expect(r.total).toBe(7); // 4 + CON save +3
    expect(r.success).toBe(false); // 7 < DC 13 — the clause is what makes this fail
    expect(r.mode).toBe('disadvantage');
    expect(r.disadvantageSource).toBe('Cloud of Insects');
    expect(r.advantageSources).toEqual([]);
  });

  it('attributes to te.source when the te records no actionName, succeeding exactly at the DC boundary', async () => {
    targetEffects = [{ target: TARGET, effect: 'concentration_disadvantage', source: BREAKER }];
    diceQueue = [17, 10];

    const r = await runRoll();

    expect(r.roll).toBe(10); // keep-low
    expect(r.total).toBe(13);
    expect(r.success).toBe(true); // boundary is inclusive: 13 vs DC 13
    expect(r.mode).toBe('disadvantage');
    expect(r.disadvantageSource).toBe(BREAKER);
  });

  it('offsets into a single plain d20 when the roller carries holy_aura advantage and the te (RAW)', async () => {
    targetEffects = [
      { target: TARGET, effect: 'concentration_disadvantage', source: BREAKER, actionName: 'Cloud of Insects' },
      { target: TARGET, effect: 'holy_aura', source: 'Cleric 1' },
    ];
    diceQueue = [7];

    const r = await runRoll();

    expect(r.rawRolls).toEqual([7]);
    expect(r.roll).toBe(7);
    expect(r.mode).toBe('normal');
    expect(r.advantageSources).toEqual(['Holy Aura']);
    // Attribution survives the RAW offset so downstream logs can still name
    // the clause — the mode, not the source field, is what changes.
    expect(r.disadvantageSource).toBe('Cloud of Insects');
  });

  // The 2014 War Caster face (public/data/feats.json war-caster automation):
  // the damage-triggered token shape the GM tracker deliberately does NOT
  // collect (createConcentrationHandlers.test.jsx) — this lane's own census
  // must still read it off the character. The 2024 concentration_saving_throws
  // face is pinned end-to-end in ConcentrationPromptModal.test.jsx, not here.
  it('grants keep-high advantage and attributes the source for the 2014 War Caster concentration_spell_damage face', async () => {
    const warCaster = {
      ...roller,
      saveModifiers: [{ source: 'War Caster', target: 'saving_throw', condition: 'concentration_spell_damage', effect: 'advantage', abilities: ['Constitution'] }],
    };
    diceQueue = [5, 16];

    const r = await runRoll([warCaster]);

    expect(r.rawRolls).toEqual([5, 16]);
    expect(r.roll).toBe(16); // keep-high
    expect(r.mode).toBe('advantage');
    expect(r.advantageSources).toEqual(['War Caster']);
    expect(r.disadvantageSource).toBeNull();
  });

  // The two plain-roll store states (mismatched te / empty te) take the SAME
  // single-die fall-through path — one parameterized pin, full baseline shape.
  // (The empty-store state is also pinned RB-side in
  // concentrationPromptRoll.restore-balance.test.js "plain check ⇒ never
  // consults"; the bonusDetail-undefined + attribution-null census stays here.)
  it.each([
    { label: 'a concentration_disadvantage te carried by a different creature', effects: [{ target: 'Goblin 1', effect: 'concentration_disadvantage', source: BREAKER, actionName: 'Cloud of Insects' }] },
    { label: 'no te at all', effects: [] },
  ])('leaves a plain single d20 when the store holds $label', async ({ effects }) => {
    targetEffects = effects;
    diceQueue = [15];

    const r = await runRoll();

    expect(r.rawRolls).toEqual([15]);
    expect(r.roll).toBe(15);
    expect(r.total).toBe(18);
    expect(r.success).toBe(true);
    expect(r.mode).toBe('normal');
    expect(r.advantageSources).toEqual([]);
    expect(r.disadvantageSource).toBeNull();
    expect(r.bonusDetail).toBeUndefined();
  });

  it('floors the te keep-low die to 10 under Starry Form (Dragon)', async () => {
    targetEffects = [{ target: TARGET, effect: 'concentration_disadvantage', source: BREAKER, actionName: 'Cloud of Insects' }];
    diceQueue = [17, 4];
    const starryRoller = {
      ...roller,
      saveModifiers: [{ source: 'Starry Form', target: 'ability_check', effect: 'bonus', abilities: ['Constitution'] }],
      activeBuffs: [{ name: 'Starry Form', constellation: 'Dragon' }],
    };

    const r = await runRoll([starryRoller]);

    expect(r.rawRolls).toEqual([17, 4]); // pre-floor dice still reported
    expect(r.roll).toBe(10); // floor applies after keep-low
    expect(r.total).toBe(13); // 10 + CON save +3 — exactly meets DC
    expect(r.success).toBe(true);
    expect(r.mode).toBe('disadvantage');
    expect(r.disadvantageSource).toBe('Cloud of Insects');
  });
});
