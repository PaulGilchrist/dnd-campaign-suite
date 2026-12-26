// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-075: gateMagicMissile must arm the Distribute pending at the EFFECTIVE slot
// level (upcastLevel wins over the disk row's level — SpellDetailPopup onCast
// carries the chosen level on spell.upcastLevel while spell.level stays 1), with
// the dart total derived from the canonical disk damage_at_slot_level rows
// (deriveMagicMissileDarts), the auto-hit contract from the real spells.json row
// (per-dart 1d4+1 Force, no save armed), and the Charter Class A corrupt-row
// refusal (no upcastLevel AND no level ⇒ loud console.error, no pending, zero
// writes). This file pins the tryGateSpell pending payload contract + the
// effective-level wiring + the corrupt-row refusal + the empty-combat
// fallthrough. Owned elsewhere: the 1–9 dart matrix on both ruleset disks +
// loud data-hole throws (spellDamageUtils.magicMissileDarts.test.js), gate
// registration / producer keys (spellGates.host-audit.test.js), hook-level gate
// wiring (useSpellMetamagicFlow.gate.test.js — no Magic Missile leg post-trim;
// registration is pinned by host-audit and the gate payload by this lane), slot
// payment on confirm (useSpellMetamagicFlow.sp075-magicMissile-upcast.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

import { tryGateSpell } from './spellGates.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';

const CAMPAIGN = 'test-campaign';
const MM = spells5e.find(s => s.name === 'Magic Missile');
const CREATURE_NAMES = ['DivinationWizard', 'Goblin A', 'Goblin B'];

function gate(spell) {
  const cfSetPending = vi.fn();
  const handled = tryGateSpell('Magic Missile', CAMPAIGN, cfSetPending, { spell });
  return {
    handled,
    cfSetPending,
    pending: cfSetPending.mock.calls.find(c => c[0] === 'magicMissile')?.[1],
  };
}

describe('SP-075 gateMagicMissile — effective-slot dart total + pending payload contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'DivinationWizard', type: 'player' },
        { name: 'Goblin A', type: 'monster' },
        { name: 'Goblin B', type: 'monster' },
      ],
    });
  });

  it('plain disk row (no upcastLevel — the level fallback): exact pending payload contract, 3 darts of 1d4+1, every cs creature offered, spell threaded, no save armed', () => {
    const spell = { ...MM };
    const { handled, pending } = gate(spell);

    expect(handled).toBe(true);
    // Exact payload shape — pins the auto-hit contract by ABSENCE (no save DC
    // field) and rejects extra fields. Disk damage_at_slot_level['1'] is the
    // AGGREGATE '3d4 + 3' (2026-12-06 data fix); the pending arms the per-dart
    // decomposition the Distribute popup renders ("Each missile deals").
    expect(pending).toEqual({
      spell,
      totalMissiles: 3,
      missileDamage: '1d4 + 1',
      creatureTargets: CREATURE_NAMES,
    });
    // Threading contract: the confirm lane pays the slot off pending.spell —
    // the SAME row rides the pending (structural toEqual alone cannot prove it).
    expect(pending.spell).toBe(spell);
  });

  it('upcastLevel wins over spell.level (CLA-312 — the SP-075 regression): a 2nd-level slot cast arms 4 darts, not the row level\'s 3', () => {
    const spell = { ...MM, isUpcast: true, upcastLevel: 2 };
    const { handled, pending } = gate(spell);

    expect(handled).toBe(true);
    expect(pending.totalMissiles).toBe(4);
  });

  it('no combat targets: gate declines with no pending and zero writes (generic-path fallthrough)', () => {
    getCombatSummary.mockReturnValue({ creatures: [] });

    const { handled, cfSetPending, pending } = gate({ ...MM });

    expect(handled).toBe(false);
    expect(cfSetPending).not.toHaveBeenCalled();
    expect(pending).toBeUndefined();
  });

  it('corrupt row — neither upcastLevel nor level: loud refusal BEFORE derivation, no pending, zero writes (Charter Class A no-fallback)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { handled, cfSetPending, pending } = gate({ name: 'Magic Missile' });

      expect(handled).toBe(false);
      expect(cfSetPending).not.toHaveBeenCalled();
      expect(pending).toBeUndefined();
      // Loud, not silent: the retired `|| 1` tail fabricated the level-1 dart
      // tier onto corrupt cast rows; the validate-first guard must name the defect.
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('slot level is missing'));
    } finally {
      errorSpy.mockRestore();
    }
  });
});