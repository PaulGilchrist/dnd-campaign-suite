// @maintained-by-ai 2026-12-10
// LANE WW2 PRE-ITEM P1 (owner dispatch 2026-11-30): gateHeroesFeast's picker
// cap rides the disk like the gateWindWalk precedent — extractMaxTargets first,
// then the row's static automation.maxTargets byte (5e authors 13, 2024
// authors 12 — owner ruling W12(a) 2026-12-18: the 5e prose "Up to twelve
// OTHER creatures" = caster + 12 others = 13 total under the caster-inclusive
// count), with a LOUD fall-through to the prose "Up to twelve" value when the
// disk carries nothing (windWalkHandler.handle disk-hole idiom). Gate lane
// only — the confirm/apply seam lives in heroesFeastHandler.test.js.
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

describe("WW2 P1 gateHeroesFeast — picker cap rides the disk ('heroes feast' gate)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Divine_Cleric', type: 'player' }, { name: 'Ally 1', type: 'player' }],
    });
  });

  it('the disk rows are the contract: 5e authors automation.maxTargets 13 ("twelve OTHER" + caster), 2024 authors 12', () => {
    // Data-authority pin: the gate falls through LOUDLY to prose 12 on a disk
    // hole, so deleting the byte would leave every gate test green — this is
    // the only guard that the disk actually carries it.
    // Owner ruling W12(a) 2026-12-18: the 5e (2014) prose "Up to twelve OTHER
    // creatures can partake" = caster + 12 others = 13 total under the
    // caster-inclusive picker count; the 2024 prose "Up to twelve creatures"
    // is unambiguous and stays 12 total.
    expect(FEAST.automation.maxTargets).toBe(13);
    expect(FEAST_2024.automation.maxTargets).toBe(12);
  });

  it('opens the picker over the present creatures, cap + range riding the row (byte-flip proves no hardcode)', () => {
    const real = gate({ ...FEAST });

    expect(real.handled).toBe(true);
    expect(real.pending.maxTargets).toBe(13);
    expect(real.pending.range).toBe('30 feet');
    expect(real.pending.creatureTargets).toEqual(['Divine_Cleric', 'Ally 1']);

    // Flip the static byte — the picker follows the row, never a hardcode 12.
    const flipped = gate({ ...FEAST, automation: { ...FEAST.automation, maxTargets: 7 } });
    expect(flipped.pending.maxTargets).toBe(7);
  });

  it('a numeric upcast extraction byte wins over the static automation byte', () => {
    // The real rows carry no upcast ladder (the spell does not scale) — this
    // synthetic row pins the resolver order: extractMaxTargets BEFORE the
    // static automation byte.
    const { pending } = gate({
      ...FEAST,
      upcast_at_slot_level: { 6: 'Up to 4 targets' },
      upcastLevel: 6,
    });

    expect(pending.maxTargets).toBe(4);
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