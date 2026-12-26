// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';

// ── Minimal mocks for the Sorcerer gate lane ───────────────────────────────────
// This file owns the Sorcerer branch of gateMetamagic (queueSorceryMetamagic in
// useSpellMetamagicGates.js): cantrip auto-leveling, SP/psionic stamping, and
// metaCtx.slotLevel propagation into the pendingMetamagic payload.
//   - useMetamagic.js — SP values read by the sorcerer queue
//   - metamagicRules.js — psionic checks read by the sorcerer queue
//   - materialComponents.js / spellPreparationService.js — inert here (the
//     material-block and slot-payment lanes run BEFORE the sorcerer split;
//     consumed-material coverage lives in the dedicated .gate-material lane)
//   - postCastRiderService.js / logService.js / combatData.js /
//     useRuntimeState.js / useAllySelection.js — module-level imports of
//     useConfirmableFlow / spellGates that must resolve without network I/O
// window.dispatchEvent is native in jsdom and never fires on this gate path.

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
  loadCombatSummary: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));

global.fetch = vi.fn(() =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({}),
    text: () => Promise.resolve(''),
  })
);

// ── Helpers ──────────────────────────────────────────────────────────────────────

function makeSpell(overrides = {}) {
  return {
    name: 'Fireball',
    level: 3,
    casting_time: '1 Action',
    range: '150 ft.',
    ...overrides,
  };
}

function renderSorcererFlow(statsOverrides = {}) {
  const onExecute = vi.fn();
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats: { name: 'TestSorcerer', class: { name: 'Sorcerer' }, level: 5, ...statsOverrides },
      campaignName: 'test-campaign',
      onExecute,
    })
  );
  return { result, onExecute };
}

beforeEach(() => {
  vi.clearAllMocks(); // factory implementations survive clear — null defaults hold
});

// ── Sorcerer gate: cantrip auto-leveling ────────────────────────────────────────
// Non-Sorcerer cantrip behavior is covered in the other-paths lane. The four rows
// are the FULL branch matrix of resolveCantripAutoLevel as queueSorceryMetamagic
// applies it: character-level table / slot-level-table fallback / no damage / no
// applicable level. One shared execution path, asserted as ONE parameterized test
// (the gate.test.js aggregated-table house pattern — per-row `it`s add count, not
// confidence).

const CANTRIP_AUTOLEVEL_CASES = [
  {
    name: 'auto-levels a damage cantrip from damage_at_character_level',
    spell: { name: 'Firebolt', level: 0, damage: { damage_at_character_level: { 5: '1d10', 11: '2d10' } } },
    expectedLevel: 5,
    expectedBaseLevel: 0,
  },
  {
    name: 'falls back to damage_at_slot_level when damage_at_character_level is absent',
    spell: { name: 'Firebolt', level: 0, damage: { damage_at_slot_level: { 1: '1d10', 5: '2d10' } } },
    expectedLevel: 5,
    expectedBaseLevel: 0,
  },
  {
    name: 'queues a no-damage cantrip at its original level — no auto-leveling',
    spell: { name: 'Friends', level: 0 },
    expectedLevel: 0,
    expectedBaseLevel: undefined,
  },
  {
    name: 'does not auto-level when the character level is below all damage levels',
    spell: { name: 'Firebolt', level: 0, damage: { damage_at_character_level: { 5: '1d10', 11: '2d10' } } },
    casterLevel: 4,
    expectedLevel: 0,
    expectedBaseLevel: undefined,
  },
];

describe('useSpellMetamagicFlow — Sorcerer cantrip auto-leveling', () => {
  it.each(CANTRIP_AUTOLEVEL_CASES)('$name', ({ spell, casterLevel = 5, expectedLevel, expectedBaseLevel }) => {
    const { result, onExecute } = renderSorcererFlow({ level: casterLevel });

    act(() => {
      result.current.gateMetamagic(makeSpell(spell));
    });

    // The Sorcerer lane QUEUES the cantrip for the metamagic picker — it never
    // executes it directly (the non-Sorcerer bypass is pinned in other-paths).
    expect(onExecute).not.toHaveBeenCalled();
    expect(result.current.pendingMetamagic).not.toBeNull();
    expect(result.current.pendingMetamagic.spellName).toBe(spell.name);
    expect(result.current.pendingMetamagic.spell.level).toBe(expectedLevel);
    expect(result.current.pendingMetamagic.spell.baseLevel).toBe(expectedBaseLevel);
  });
});

// ── Sorcerer gate: pendingMetamagic payload stamping ─────────────────────────────
// The NON-psionic stamp face (psionicCost 0) + the _currentSP read + the
// spellLevel ladder's default/baseLevel faces live here. The PSIONIC-TRUE face
// (isPsionic && hasPsionic ⇒ psionicCost = spellLevel, stamped from the RAW
// level) is pinned end-to-end in useSpellMetamagicFlow.spellConfirm.test.js
// (gate→confirm integration) — not duplicated here.

describe('useSpellMetamagicFlow — Sorcerer pendingMetamagic payload', () => {
  it('stores current SP, psionic flags, and the spell level as default spellLevel', () => {
    const { result, onExecute } = renderSorcererFlow();

    act(() => {
      result.current.gateMetamagic(makeSpell({ name: 'Fireball', level: 3 }));
    });

    expect(onExecute).not.toHaveBeenCalled();
    expect(result.current.pendingMetamagic).not.toBeNull();
    expect(result.current.pendingMetamagic._currentSP).toBe(5);
    expect(result.current.pendingMetamagic.isPsionic).toBe(false);
    expect(result.current.pendingMetamagic.psionicCost).toBe(0);
    expect(result.current.pendingMetamagic.spellLevel).toBe(3);
  });

  it('uses metaCtx.slotLevel over the spell level for spellLevel', () => {
    const { result, onExecute } = renderSorcererFlow();

    act(() => {
      result.current.gateMetamagic(makeSpell({ name: 'Fireball', level: 3 }), { slotLevel: 5 });
    });

    expect(onExecute).not.toHaveBeenCalled();
    expect(result.current.pendingMetamagic).not.toBeNull();
    expect(result.current.pendingMetamagic.spellLevel).toBe(5);
  });
});

// ── Sorcerer gate: corrupt-row slot-level guard (#1080 family — S193/#1218
// bonus pin, closing the pin gap #1215 noted) ──────────────────────────────────
// useSpellMetamagicGates.js queueSorceryMetamagic validate-first guard (the
// #1080 slot-level family): three-face check (metaCtx.slotLevel / baseLevel /
// level — `== null`, a legal level 0 flows through), loud console.error, honest
// refusal BEFORE cfSetPending (no pending, zero writes). The healthy two faces
// are pinned above (level default + metaCtx.slotLevel precedence); this block
// completes the family: the corrupt refusal itself + the third face
// (baseLevel-only sufficiency). Family idiom: the console message is pinned
// (blur/bane/sleep …Service.test.js precedent).

describe('useSpellMetamagicFlow — Sorcerer gate: corrupt-row slot-level guard', () => {
  it('a corrupt row (metaCtx.slotLevel, baseLevel and level all missing) refuses the picker LOUDLY — no pending, no write', () => {
    const { result, onExecute } = renderSorcererFlow();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      act(() => {
        result.current.gateMetamagic({ name: 'Fireball', casting_time: '1 Action' });
      });

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('refusing the sorcery metamagic picker'));
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('slot level is missing'));
      // Refusal-before-cfSetPending: no pending, no cast.
      expect(result.current.pendingMetamagic).toBeNull();
      expect(onExecute).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('the third guarded face suffices: a baseLevel-only row passes the guard — spellLevel resolves to baseLevel', () => {
    const { result, onExecute } = renderSorcererFlow();

    act(() => {
      result.current.gateMetamagic({ name: 'Fireball', baseLevel: 3, casting_time: '1 Action' });
    });

    expect(onExecute).not.toHaveBeenCalled();
    expect(result.current.pendingMetamagic).not.toBeNull();
    expect(result.current.pendingMetamagic.spellLevel).toBe(3);
  });
});
