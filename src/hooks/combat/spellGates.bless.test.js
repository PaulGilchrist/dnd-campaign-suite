// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells2024 from '../../../public/data/2024/spells.json';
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

// Data authority: BOTH Bless rows carry the upcast_at_slot_level ladder — the
// 5e row in the #21 idiom ("N targets", the structured twin of its
// higher_level "+1 target per slot above 1st" prose), the 2024 row in the
// "up to N targets" idiom; extractMaxTargets parses both identically (RAW
// Bless scales targets, the gateBane twin).
const BLESS = spells5e.find(s => s.name === 'Bless');
const BLESS_2024 = spells2024.find(s => s.name === 'Bless');

function makeCs() {
  return {
    creatures: [
      { name: 'Divine_Cleric', type: 'player' },
      { name: 'Bandit 1', type: 'npc' },
      { name: 'Bandit 2', type: 'npc' },
      { name: 'Bandit 3', type: 'npc' },
    ],
  };
}

function gate(spell) {
  const cfSetPending = vi.fn();
  const handled = tryGateSpell('bless', CAMPAIGN, cfSetPending, {
    spell,
    metaCtx: {},
    playerStats: { name: 'Divine_Cleric' },
    characters: [],
    isSorcerer: false,
    setPopupHtml: vi.fn(),
  });
  return { handled, pending: cfSetPending.mock.calls[0]?.[1] };
}

describe('SP-011 gateBless — upcast-aware target cap (bless twin of gateBane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(makeCs());
  });

  it('opens the picker over every combatant at 30 ft, capped at 3 (RAW "up to three creatures")', () => {
    const { handled, pending } = gate({ ...BLESS });

    expect(handled).toBe(true);
    expect(pending.creatureTargets).toEqual(['Divine_Cleric', 'Bandit 1', 'Bandit 2', 'Bandit 3']);
    expect(pending.maxTargets).toBe(3);
    expect(pending.range).toBe('30 feet');
  });

  it.each([[2, 4], [3, 5], [9, 11]])('lv%d upcast threads the RAW +1/slot ladder (extractMaxTargets)', (lv, cap) => {
    const { handled, pending } = gate({ ...BLESS, isUpcast: true, upcastLevel: lv });

    expect(handled).toBe(true);
    expect(pending.maxTargets).toBe(cap);
  });

  it('2024 disk row lv1 threads the ladder slot-1 arm — base cap 3, no inflation', () => {
    // Mechanism: ladder rung-1 ("up to 3 targets") — the || 3 fallback tail
    // now fires only on corrupt/missing rows (host-audit's ladder-less probe).
    const { handled, pending } = gate({ ...BLESS_2024 });

    expect(handled).toBe(true);
    expect(pending.maxTargets).toBe(3);
  });

  it('returns false when no creatures are in combat (cast falls through to generic path)', () => {
    getCombatSummary.mockReturnValue({ creatures: [] });

    const { handled, pending } = gate({ ...BLESS });

    expect(handled).toBe(false);
    expect(pending).toBeUndefined();
  });
});