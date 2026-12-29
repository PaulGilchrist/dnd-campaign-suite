// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:12:24
// The High Elf wizard-cantrip swap — sheet/casting READ point pin.
// 2024 PHB High Elf: "You know the prestidigitation cantrip. Whenever you finish
// a Long Rest, you can replace that cantrip with a different cantrip from the
// Wizard spell list." The swap seam's runtime seed (_elfishLineageWizardCantrip —
// confirmElfisLineage seeds it from disk; changeElfisLineageCantrip swaps it)
// must REPLACE the disk baseline in the spellAbilities grant
// (spellCalc2024 applyLineageFeatureSpells), mirroring the fiendish-legacy
// runtime-read idiom in the same function. Every option/cantrip name below is
// read programmatically from public/data/2024/races.json — never hand-transcribed
// (drift precedents #1239/#1267).
// SCOPE: the swap-seed seam only. The no-seed baseline path (unstamped seed →
// the disk cantrip grants exactly) is pinned — more strongly, as an exact grant
// set at levels 1/3/5 — by spellCalc2024-lineage.test.js LINEAGE_ROWS (High Elf
// is one of its rows); it is NOT duplicated here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getSpellAbilities } from './spellCalc2024.js';
import races from '../../../../public/data/2024/races.json';
import classes from '../../../../public/data/2024/classes.json';
import spellsDb from '../../../../public/data/2024/spells.json';

// ── Module-level mocks for runtime/class-data-backed collaborators only ──
vi.mock('../../character/classRules2024.js', () => ({
  default: {
    getHighestMajorLevel: vi.fn(() => undefined),
  },
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
}));

const { getRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');

// ── Fixtures (disk-sourced) ──

const ABILITY_BONUSES = { Strength: 1, Dexterity: 2, Constitution: 0, Intelligence: 3, Wisdom: 4, Charisma: 5 };

function makeAbilities() {
  return Object.entries(ABILITY_BONUSES).map(([name, bonus]) => ({
    name, baseScore: 12 + bonus * 2, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0, bonus,
  }));
}

const wizardDisk = classes.find(c => c.name === 'Wizard');
const wizardClass = { name: 'Wizard', class_levels: wizardDisk.class_levels, spell_casting_ability: 'Intelligence' };

function wizardStats(level, automation) {
  return {
    name: 'TestCharacter',
    level,
    proficiency: 2,
    class: wizardClass,
    abilities: makeAbilities(),
    spells: ['Magic Missile'],
    automation,
  };
}

// The Elf Elfish Lineage trait row + options straight off the disk.
const elfRace = races.find(r => r.name === 'Elf');
const elfishTrait = elfRace.traits.find(t => t.automation?.type === 'elfish_lineage');
const highElfOption = elfishTrait.automation.options.find(o => o.name === 'High Elf');
const drowOption = elfishTrait.automation.options.find(o => o.name === 'Drow');

// Drift alarms on the disk faces this pin reasons about.
const BASELINE_CANTRIP = 'Prestidigitation'; // the book's default High Elf cantrip
const SWAP_TARGET = 'Fire Bolt';             // a real Wizard cantrip on the 2024 spell disk

// Collector-shaped automation row (automationInfoBuilder/core-handlers.js shape).
function elfishAutomation() {
  return { specialActions: [{ type: 'elfish_lineage', name: elfishTrait.name, options: elfishTrait.automation.options }] };
}

function highElfCall(automation) {
  return [spellsDb, wizardStats(1, automation), { campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'High Elf' } } }];
}

describe('spellCalc2024-elfish-cantrip-swap', () => {
  let errSpy;
  beforeEach(() => {
    vi.resetAllMocks();
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getRuntimeValue.mockReturnValue(null);

    // Disk drift alarms — this pin is only meaningful against the real faces.
    expect(highElfOption.wizardCantripSwap).toBe(true);
    expect(highElfOption.cantrips).toEqual([BASELINE_CANTRIP]);
    expect(drowOption.wizardCantripSwap).toBeUndefined();
    expect(spellsDb.find(s => s.name === SWAP_TARGET)).toBeTruthy();
  });
  afterEach(() => {
    errSpy.mockRestore();
  });

  it('a SWAPPED High Elf (seed stamped) gets the SWAPPED cantrip in spellAbilities, not the disk baseline', () => {
    getRuntimeValue.mockImplementation((_name, key) => (key === '_elfishLineageWizardCantrip' ? SWAP_TARGET : null));

    const result = getSpellAbilities(...highElfCall(elfishAutomation()));

    const granted = result.spells.map(s => s.name);
    expect(granted).toContain(SWAP_TARGET);
    // The falsifier: the disk baseline is REPLACED, never granted alongside.
    expect(granted).not.toContain(BASELINE_CANTRIP);
    // The swapped cantrip is always prepared (the sheet's casting face).
    expect(result.spells.find(s => s.name === SWAP_TARGET).prepared).toBe('Always');
    // The seed read rides the fiendish-precedent channel (character key + campaign).
    expect(getRuntimeValue).toHaveBeenCalledWith('TestCharacter', '_elfishLineageWizardCantrip', 'test-campaign');
    // The swap face is still ONE cantrip — the counter stays honest.
    expect(result.cantrips_known).toBe(wizardClass.class_levels[0].spellcasting.cantrips_known + 1);
  });

  it('a corrupt seed is LOUD and grants the disk baseline — never a fabricated value', () => {
    getRuntimeValue.mockImplementation((_name, key) => (key === '_elfishLineageWizardCantrip' ? 42 : null));

    const result = getSpellAbilities(...highElfCall(elfishAutomation()));

    expect(errSpy.mock.calls.some(c => String(c[0]).includes('corrupt wizard-cantrip swap seed'))).toBe(true);
    const granted = result.spells.map(s => s.name);
    expect(granted).toContain(BASELINE_CANTRIP);
    expect(granted).not.toContain(SWAP_TARGET);
  });

  it('a non-swap lineage (Drow) ignores a stray seed — the swap slot is per-option (wizardCantripSwap), not per-store', () => {
    getRuntimeValue.mockImplementation((_name, key) => (key === '_elfishLineageWizardCantrip' ? SWAP_TARGET : null));
    const drowCall = [spellsDb, wizardStats(1, elfishAutomation()), { campaignName: 'test-campaign', race: { name: 'Elf', subrace: { name: 'Drow' } } }];

    const result = getSpellAbilities(...drowCall);

    const granted = result.spells.map(s => s.name);
    expect(granted).toContain(drowOption.cantrips[0]);
    expect(granted).not.toContain(SWAP_TARGET);
    // The per-option gate PRECEDES the runtime read: the seed key is never
    // consulted for a lineage without wizardCantripSwap (same idiom as the
    // non-Tiefling fiendish gate in spellCalc2024-lineage.test.js).
    expect(getRuntimeValue).not.toHaveBeenCalledWith('TestCharacter', '_elfishLineageWizardCantrip', 'test-campaign');
  });
});