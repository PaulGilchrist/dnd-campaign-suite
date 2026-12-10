// promptStakes (player-experience-polish P1) — the one plain-English
// consequence sentence per prompt family. Pure builders: every branch is a
// restatement of a fact the prompt payload already carries.
import { describe, it, expect } from 'vitest';
import { buildSaveStakesLine, buildConcentrationStakesLine, buildDeathStakesLine } from './promptStakes.js';

describe('buildSaveStakesLine — damage-bearing prompts', () => {
  it('half mode names the figures and both outcomes', () => {
    const line = buildSaveStakesLine({
      sourceName: 'Red Dragon Breath', rawDamage: 18, damageType: 'Fire', dcSuccess: 'half',
    });
    expect(line).toBe("What's at risk: 18 Fire damage from Red Dragon Breath — half on a success, all on a failure.");
  });

  it('half mode without figures still states the consequence (the subsumed-note case)', () => {
    const line = buildSaveStakesLine({
      sourceName: 'Lightning Breath', dcSuccess: 'half',
    });
    expect(line).toBe("What's at risk: the Lightning Breath damage — half on a success, all on a failure.");
  });

  it('none mode promises nothing lands on a success', () => {
    const line = buildSaveStakesLine({ sourceName: 'Finger of Death', rawDamage: 0, dcSuccess: 'none' });
    expect(line).toBe("What's at risk: the Finger of Death effect — none of it lands on a success.");
  });

  it('full mode states the damage stands either way', () => {
    const line = buildSaveStakesLine({ sourceName: 'Infernal Glaive', dcSuccess: 'full' });
    expect(line).toBe("What's at risk: the Infernal Glaive damage lands either way — this save decides the additional effect.");
  });

  it('a formula-only payload folds the formula into the amount', () => {
    const line = buildSaveStakesLine({
      sourceName: 'Wall of Fire', damageFormula: '5d8', damageType: 'Fire', dcSuccess: 'half',
    });
    expect(line).toContain('5d8 Fire damage from Wall of Fire');
  });

  it('an unnamed mode falls to the generic clause', () => {
    const line = buildSaveStakesLine({ sourceName: 'Trap', rawDamage: 7, damageType: 'Piercing' });
    expect(line).toBe("What's at risk: 7 Piercing damage from Trap — the save decides what lands.");
  });
});

describe('buildSaveStakesLine — condition and bare prompts', () => {
  it('a condition save names the condition', () => {
    expect(buildSaveStakesLine({ condition: 'Poisoned' }))
      .toBe("What's at risk: Poisoned on a failure.");
  });

  it('saveConditions[0] is the fallback condition clause', () => {
    expect(buildSaveStakesLine({ saveConditions: ['Frightened'] }))
      .toBe("What's at risk: Frightened on a failure.");
  });

  it('a bare prompt gets the incoming-effect line, never a doubled article', () => {
    expect(buildSaveStakesLine({})).toBe("What's at risk: the incoming effect lands on a failure.");
  });

  it('a named source without figures or mode names the source effect', () => {
    expect(buildSaveStakesLine({ sourceName: 'Power Word Kill' }))
      .toBe("What's at risk: the Power Word Kill effect on a failure.");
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
    expect(buildDeathStakesLine()).toContain('three failures and they dies');
  });
});