// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deep lane for the Heroes' Feast gate (spellGates.js gateHeroesFeast): the
// picker cap rides the DISK (owner dispatch 2026-11-30, G12c-5=A
// data-authority lineage, gateWindWalk precedent), with a LOUD fall-through to
// the prose "Up to twelve" value on a disk hole (windWalkHandler.handle
// disk-hole idiom) — never a silent guess. Owner ruling W12(a) 2026-12-18: the
// 5e prose "Up to twelve OTHER creatures" = caster + 12 others = 13 total under
// the caster-inclusive picker count; the 2024 prose "Up to twelve creatures"
// is unambiguous and stays 12. Scope: the gate lane ONLY — the generic
// extractMaxTargets ladder parsing is owned by useSpellMetamagicFlow.upcast.test.js,
// the pending-key routing by spellGates.host-audit.test.js, the corrupt-range
// refusal family by spellGates.mageArmor/stoneskin-routing, and the
// confirm/apply seam by heroesFeastHandler.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';
import spells2024 from '../../../public/data/2024/spells.json';

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

import { tryGateSpell } from './spellGates.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';

const CAMPAIGN = 'test-campaign';
const FEAST = spells5e.find(s => s.name === "Heroes' Feast");
const FEAST_2024 = spells2024.find(s => s.name === "Heroes' Feast");

function gate(spell) {
  const cfSetPending = vi.fn();
  const handled = tryGateSpell("Heroes' Feast", CAMPAIGN, cfSetPending, {
    spell,
    metaCtx: {},
    playerStats: { name: 'Divine_Cleric' },
    characters: [],
    isSorcerer: false,
    setPopupHtml: vi.fn(),
  });
  return { handled, pending: cfSetPending.mock.calls[0]?.[1] };
}

describe("gateHeroesFeast — the picker cap rides the disk ('heroes feast' gate)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Divine_Cleric', type: 'player' }, { name: 'Ally 1', type: 'player' }],
    });
  });

  it('the disk rows are the contract: 5e authors automation.maxTargets 13 ("twelve OTHER" + caster), 2024 authors 12', () => {
    // Data-authority pin: the gate falls through LOUDLY to prose 12 on a disk
    // hole, so deleting the byte would leave every gate test green — this is
    // the only guard that the disk actually carries it (owner ruling W12(a)
    // 2026-12-18: 5e "Up to twelve OTHER creatures" = caster + 12 = 13 total;
    // 2024 "Up to twelve creatures" stays 12).
    expect(FEAST.automation.maxTargets).toBe(13);
    expect(FEAST_2024.automation.maxTargets).toBe(12);
  });

  it('opens the picker over the present creatures, cap + range riding the row (byte-flip proves no hardcode)', () => {
    const real = gate({ ...FEAST });

    expect(real.handled).toBe(true);
    expect(real.pending.maxTargets).toBe(13);
    expect(real.pending.range).toBe('30 feet');
    // Caster-inclusive target list (W12(a): the 13 cap counts the caster).
    expect(real.pending.creatureTargets).toEqual(['Divine_Cleric', 'Ally 1']);

    // Flip the static byte — the picker follows the row, never a hardcode 12.
    const flipped = gate({ ...FEAST, automation: { ...FEAST.automation, maxTargets: 7 } });
    expect(flipped.pending.maxTargets).toBe(7);
  });

  it('disk hole (no automation byte) is LOUD and falls to the prose 12', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stripped = { ...FEAST };
    delete stripped.automation;

    const { handled, pending } = gate(stripped);

    expect(handled).toBe(true);
    expect(pending.maxTargets).toBe(12);
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('no numeric maxTargets'));
    spy.mockRestore();
  });

  it('returns false when no creatures are present (cast falls through to the generic path)', () => {
    getCombatSummary.mockReturnValue({ creatures: [] });

    const { handled, pending } = gate({ ...FEAST });

    expect(handled).toBe(false);
    expect(pending).toBeUndefined();
  });
});