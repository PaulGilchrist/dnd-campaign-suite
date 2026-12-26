// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
/* ------------------------------------------------------------------ */
/*  savePath.js — S317 Psychic Veil FORCED-SAVE ender wiring at the  */
/*  spell-cast save-dispatch seam.                                    */
/*                                                                      */
/*  Book authority: 2024 PHB Soulknife 13 — "This invisibility ends   */
/*  early immediately after you deal damage to a creature or you force */
/*  a creature to make a saving throw." A veil holder who casts a SAVE */
/*  spell (any source: class / Magic Initiate / race-grant) forces a   */
/*  saving throw → the veil ends. The ACT ends it; the save outcome is */
/*  irrelevant (S316's rider-seam precedent, attackRiderHandler.js:911).*/
/*                                                                      */
/*  SEAM + SAVE-GATING: handleSavePath is the save-dispatch module. The*/
/*  hub only reaches it when the cast carries a dc (execution/index.js */
/*  :1486 main path + :1224 auto-miss, both gated                     */
/*  `spell.dc || fullSpell.dc`); a NON-SAVE cast routes to             */
/*  handleNoSavePath and never lands here — the ender is save-gated,   */
/*  never cast-gated.                                                   */
/*                                                                      */
/*  OWNED HERE: the endPsychicVeil call itself — a veiled caster's save */
/*  cast strips the veil buff + invisible condition and logs the honest */
/*  end row; a NON-veiled caster is inert (zero writes / zero logs).    */
/*  psychicVeilService is deliberately NOT mocked: the REAL ender runs, */
/*  so this suite proves the full end (not merely that it was called).  */
/*  The ender's own contract is pinned in psychicVeilService.test.js.   */
/*                                                                      */
/*  MOCKS: useRuntimeState (the store the ender reads/writes),          */
/*  logService.addEntry (the end row), diceRoller + postCastRiderSvc + */
/*  damageUtils (the module's external edges, per the savePath-*        */
/*  suites).                                                            */
/*                                                                      */
/*  DISK: Hellish Rebuke loaded from BOTH rulesets — existence-        */
/*  verified, no fabricated spell shapes. Campaign 'test-campaign'.    */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cloneDeep } from 'lodash';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../postCastRiderService.js', () => ({
  triggerSculptSpells: vi.fn(),
  getEmpoweredEvocationFeatures: vi.fn(),
  getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => null),
}));

const { handleSavePath } = await import('./savePath.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { rollExpression } = await import('../../../../dice/diceRoller.js');
const { triggerSculptSpells } = await import('../../postCastRiderService.js');

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const disk5e = readDisk('public/data/spells.json');
const disk2024 = readDisk('public/data/2024/spells.json');

function diskSpell(name, ruleset = disk5e) {
  const found = ruleset.find((s) => s.name === name);
  if (!found) throw new Error(`disk row missing: ${name}`);
  return cloneDeep(found);
}

// Existence census up front — the named spell must be real disk bytes on both rulesets.
['Hellish Rebuke'].forEach((n) => {
  diskSpell(n);
  diskSpell(n, disk2024);
});

const CAMPAIGN = 'test-campaign';
const VEIL = { name: 'Psychic Veil', effect: 'invisible' };
const OTHER_BUFF = { name: 'Shield' };

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 13, modifier: 3 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
    ...overrides,
  };
}

// Caller-boundary arg shape mirrors the hub's savePathOpts (savePath-single-target twin).
function makeArgs(overrides = {}) {
  const spell = overrides.spell ?? diskSpell('Hellish Rebuke');
  return {
    spell,
    fullSpell: overrides.fullSpell ?? cloneDeep(spell),
    metaCtx: { targetName: 'Goblin', slotLevel: spell.level, metamagicHeighten: false },
    playerStats: makePlayerStats(),
    campaignName: CAMPAIGN,
    mapName: null,
    characters: [],
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
    getRuntimeValue: vi.fn(),
    innateSorceryActive: false,
    effectiveDamageType: 'Fire',
    spellSaveDc: 13,
    overchannelFormula: null,
    overchannelActive: false,
    overchannelUseCount: 0,
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    formula: '2d10',
    hasInvisible: false,
    ...overrides,
  };
}

// Store stub: veil-bearing caster unless overridden.
function stubStore({ buffs = [VEIL, OTHER_BUFF], conditions = ['invisible', 'poisoned'] } = {}) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'activeBuffs') return buffs;
    if (key === 'activeConditions') return conditions;
    return undefined;
  });
}

describe('savePath.js — S317 Psychic Veil forced-save ender (spell-cast save-dispatch seam)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    triggerSculptSpells.mockResolvedValue([]);
    rollExpression.mockReturnValue({ total: 10, rolls: [1, 2, 3, 4], modifier: 0, formula: '2d10' });
  });

  it('a veiled caster forcing a saving throw ENDS the veil: buff strip + invisible-condition strip + honest end row', async () => {
    stubStore();

    await handleSavePath(makeArgs());

    // The veil buff row is stripped (only the unrelated buff survives).
    expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'activeBuffs', [OTHER_BUFF], CAMPAIGN);
    // The invisible condition is stripped; the unrelated condition survives.
    expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'activeConditions', ['poisoned'], CAMPAIGN);
    // The honest end row carries the forced-save reason.
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestWizard',
      abilityName: 'Psychic Veil',
      description: 'Psychic Veil ends for TestWizard: target forced a creature to make a saving throw.',
    }));
    // The veil is NOT the Invisibility spell: the ender never writes the
    // campaign `_activeInvisibility_` latch (it never arms it either).
    const campaignWrites = setRuntimeValue.mock.calls.filter(call => call[0] === 'campaign');
    expect(campaignWrites).toEqual([]);
  });

  it('inert: a NON-veiled caster forcing a saving throw → zero writes, zero logs', async () => {
    stubStore({ buffs: [OTHER_BUFF], conditions: ['poisoned'] });

    await handleSavePath(makeArgs());

    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});