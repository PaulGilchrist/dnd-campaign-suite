// LANE WW2 PRE-ITEM P1 (owner dispatch 2026-11-30): gateHeroesFeast's picker
// cap previously HARDCODED 12 (code-over-data). It now rides the disk like the
// gateWindWalk (:413) precedent — extractMaxTargets first, then the row's
// static automation.maxTargets byte (both rulesets author maxTargets: 12),
// with a LOUD fall-through to the prose "Up to twelve other creatures" value
// when the disk carries nothing (windWalkHandler.handle disk-hole idiom).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';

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

  it("the disk row is the contract: automation.maxTargets 12 (prose 'Up to twelve')", () => {
    expect(FEAST.automation.maxTargets).toBe(12);
  });

  it('opens the picker with the DISK byte (12), not a hardcode', () => {
    const { handled, pending } = gate({ ...FEAST });

    expect(handled).toBe(true);
    expect(pending.maxTargets).toBe(12);
    expect(pending.creatureTargets).toEqual(['Divine_Cleric', 'Ally 1']);
  });

  it('disk hole (no automation byte) is LOUD and falls to the prose 12', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stripped = { ...FEAST };
    delete stripped.automation;

    const { pending } = gate(stripped);

    expect(pending.maxTargets).toBe(12);
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('no numeric maxTargets'));
    spy.mockRestore();
  });

  it('a numeric upcast extraction byte wins over the static automation byte', () => {
    const { pending } = gate({
      ...FEAST,
      upcast_at_slot_level: { 6: 'Up to 4 targets' },
      upcastLevel: 6,
    });

    expect(pending.maxTargets).toBe(4);
  });
});
