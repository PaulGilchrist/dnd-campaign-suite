// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// promptStakes (player-experience-polish P1) — the one plain-English
// consequence sentence per prompt family. Pure builders: every branch is a
// restatement of a fact the prompt payload already carries. One parameterized
// table per clause family pins the exact copy for every branch, including the
// no-figures and unknown-mode fallbacks.
import { describe, it, expect } from 'vitest';
import { buildSaveStakesLine, buildConcentrationStakesLine, buildDeathStakesLine } from './promptStakes.js';

describe('buildSaveStakesLine — dcSuccess clause per mode', () => {
  it.each([
    ['half with figures', { sourceName: 'Red Dragon Breath', rawDamage: 18, damageType: 'Fire', dcSuccess: 'half' },
      "What's at risk: 18 Fire damage from Red Dragon Breath — half on a success, all on a failure."],
    ['half without figures', { sourceName: 'Lightning Breath', dcSuccess: 'half' },
      "What's at risk: the Lightning Breath damage — half on a success, all on a failure."],
    ['none with figures', { sourceName: 'Finger of Death', rawDamage: 18, damageType: 'Necrotic', dcSuccess: 'none' },
      "What's at risk: 18 Necrotic damage from Finger of Death — none of it lands on a success."],
    ['none without figures', { sourceName: 'Finger of Death', dcSuccess: 'none' },
      "What's at risk: the Finger of Death effect — none of it lands on a success."],
    ['full', { sourceName: 'Infernal Glaive', dcSuccess: 'full' },
      "What's at risk: the Infernal Glaive damage lands either way — this save decides the additional effect."],
    ['generic with figures', { sourceName: 'Trap', rawDamage: 7, damageType: 'Piercing' },
      "What's at risk: 7 Piercing damage from Trap — the save decides what lands."],
    ['generic folds a damage formula into the amount', { sourceName: 'Wall of Fire', damageFormula: '5d8', damageType: 'Fire' },
      "What's at risk: 5d8 Fire damage from Wall of Fire — the save decides what lands."],
    ['unknown mode falls to the generic clause without figures', { sourceName: 'Trap', dcSuccess: 'mystery' },
      "What's at risk: the Trap effect — the save decides what lands."],
  ])('%s', (_name, payload, expected) => {
    expect(buildSaveStakesLine(payload)).toBe(expected);
  });
});

describe('buildSaveStakesLine — no-figures tail', () => {
  it.each([
    ['condition names the condition', { condition: 'Poisoned' },
      "What's at risk: Poisoned on a failure."],
    ['saveConditions[0] is the fallback condition clause', { saveConditions: ['Frightened'] },
      "What's at risk: Frightened on a failure."],
    ['a named source names its effect', { sourceName: 'Power Word Kill' },
      "What's at risk: the Power Word Kill effect on a failure."],
    ['name is an accepted source alias', { name: 'Ambush' },
      "What's at risk: the Ambush effect on a failure."],
    ['a bare prompt gets the incoming-effect line, never a doubled article', {},
      "What's at risk: the incoming effect lands on a failure."],
  ])('%s', (_name, payload, expected) => {
    expect(buildSaveStakesLine(payload)).toBe(expected);
  });

  it('null current is inert', () => {
    expect(buildSaveStakesLine(null)).toBeNull();
  });
});

describe('buildConcentrationStakesLine / buildDeathStakesLine', () => {
  it('concentration names the spell that ends', () => {
    expect(buildConcentrationStakesLine({ spellName: 'Bless' }))
      .toBe("What's at risk: your concentration on Bless — fail and the spell ends; succeed and it holds.");
  });

  it('concentration without a spell name is inert', () => {
    expect(buildConcentrationStakesLine({})).toBeNull();
  });

  it('death states the whole ladder in plain copy', () => {
    expect(buildDeathStakesLine('War_Cleric'))
      .toBe("What's at risk: three failures and War_Cleric dies; three successes and War_Cleric stabilizes. A natural 20 restores 1 HP; a natural 1 counts as two failures.");
  });

  it('death falls back to they with no target name', () => {
    expect(buildDeathStakesLine()).toBe("What's at risk: three failures and they dies; three successes and they stabilizes. A natural 20 restores 1 HP; a natural 1 counts as two failures.");
  });
});