// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SKIP PAY-STATE GATE — unit lane for createConfirmHandler/createSkipHandler
// (bug-revivify-chooser-skip-rollback-inflates-unspent-slot): gated choosers
// arm UNPAID (spellGates → makePending never spends; the confirm lane pays via
// prepareSpellCast and stamps pending.slotConsumed), so Skip must read the
// ACTUAL paid state instead of assuming pay-at-arm. The old unconditional
// refund credited spell_slots_level_N ABOVE class max (Revivify chooser
// observed live 3→4 on a lv8 cleric, repeatable) + a phantom type:'spell' row.
//  - unpaid pending  → dismiss only: zero addEntry, zero slot rollback, zero
//    free-cast credit (§11 unpaid-lane law, zero-spend dismiss family);
//  - paid pending    → the refund pair: cast row at pending.spellLevel +
//    rollbackSpellSlot at spell.upcastLevel || spellLevel (CLA-086);
//  - corrupt paid pending (NO slot-level face) → refuseCorruptSkipPending
//    refuses the refund pair LOUDLY with zero writes (B5-13 no-fallback,
//    S190/#1215 census belt).
// Ownership map (unit level — do not duplicate the integration lanes):
// gate-armed unpaid skip sweep → useSpellMetamagicFlow.skip.test.js; upcast
// skip REFUND integration → useSpellMetamagicFlow.cla086-upcast-slot.test.js;
// base + upcast paid refund PAIRS, the slotConsumed producer and the cantrip
// no-pay face → this file; double-press guards →
// useConfirmableFlow.double-press.test.js; SP-005 unpaid-confirm refusal →
// useConfirmableFlow.unpaid-confirm.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useConfirmableFlow } from './useConfirmableFlow.js';
import { addEntry } from '../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { incrementFreeCastResource, prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Slot ledger: available = 3 at every level → a refund is observable as
// setRuntimeValue(name, 'spell_slots_level_N', 4, campaign).
vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {}, slotConsumed: true })),
  isFreeCastAuthorized: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

const CAMPAIGN = 'test-campaign';
const playerStats = { name: 'War_Cleric', class: { name: 'Cleric' }, level: 8 };

// The live Revivify chooser pending, exactly as gateRevivify → makePending
// builds it (spellGateHelpers.js): NO paid stamp — confirm pays.
const makeUnpaidPending = (overrides = {}) => ({
  spellName: 'Revivify',
  spell: { name: 'Revivify', level: 3 },
  spellLevel: 3,
  castingTime: '1 action',
  range: 'Touch',
  creatureTargets: ['AasimarTest'],
  ...overrides,
});

const slotWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).includes('spell_slots'));

describe('useConfirmableFlow — skip pay-state gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('UNPAID pending (Revivify chooser face): skip dismisses with ZERO writes and clears pending', () => {
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    act(() => result.current.setPending('revivify', makeUnpaidPending()));
    expect(result.current.hasPending).toBe(true);

    act(() => result.current.createSkipHandler('revivify', (pending) => pending.creatureTargets)());

    // Pending dismissed, UI back to normal…
    expect(result.current.getPending('revivify')).toBeNull();
    expect(result.current.hasPending).toBe(false);
    // …with nothing left to pay back: no phantom cast row, no slot refund,
    // no free-cast resource credit — a byte-empty write census (the gate
    // early-returns on !pending.slotConsumed before any write channel, so
    // every spy below is exhaustive).
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(slotWrites()).toHaveLength(0);
    expect(incrementFreeCastResource).not.toHaveBeenCalled();
  });

  it('PAID pending: skip keeps the base-level refund pair byte-identical', () => {
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    // A genuinely paid pending — pending.slotConsumed is stamped by the
    // confirm-lane pay seam (pinned below) or an arm-time payer.
    act(() => result.current.setPending('cureWounds', makeUnpaidPending({
      spellName: 'Cure Wounds',
      spell: { name: 'Cure Wounds', level: 1 },
      spellLevel: 1,
      slotConsumed: true,
    })));

    act(() => result.current.createSkipHandler('cureWounds', (pending) => pending.creatureTargets)());

    expect(result.current.getPending('cureWounds')).toBeNull();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'spell',
      characterName: 'War_Cleric',
      targetName: 'AasimarTest',
      targets: ['AasimarTest'],
      spellName: 'Cure Wounds',
      spellLevel: 1,
      castingTime: '1 action',
      timestamp: expect.any(Number),
    });
    // Available 3 → refund 4 at the paid level, and nothing else written.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('War_Cleric', 'spell_slots_level_1', 4, CAMPAIGN);
  });

  it('PAID upcast pending: CLA-086 refund at the level actually consumed (upcast, not base)', () => {
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    act(() => result.current.setPending('cureWounds', makeUnpaidPending({
      spellName: 'Cure Wounds',
      spell: { name: 'Cure Wounds', level: 1, upcastLevel: 3 },
      spellLevel: 1,
      slotConsumed: true,
    })));

    act(() => result.current.createSkipHandler('cureWounds', (pending) => pending.creatureTargets)());

    // lv3 read back and refunded at lv3 (mock ledger 3 → 4); lv1 stays dark.
    expect(getRuntimeValue).toHaveBeenCalledWith('War_Cleric', 'spell_slots_level_3');
    expect(setRuntimeValue).toHaveBeenCalledWith('War_Cleric', 'spell_slots_level_3', 4, CAMPAIGN);
    expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'spell_slots_level_1')).toHaveLength(0);
    // The skip cast row still stamps the BASE pending.spellLevel.
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      spellName: 'Cure Wounds',
      spellLevel: 1,
    }));
  });

  it.each([
    {
      face: 'leveled pending pays at the seam and stamps slotConsumed (the skip gate flag has a real producer)',
      type: 'revivify',
      pending: () => makeUnpaidPending(),
      paid: true,
    },
    {
      face: 'cantrip pending pays nothing and stamps nothing (paid lane stays honest)',
      type: 'light',
      pending: () => makeUnpaidPending({
        spellName: 'Light',
        spell: { name: 'Light', level: 0 },
        spellLevel: 0,
      }),
      paid: false,
    },
  ])('confirm pay seam — $face', async ({ type, pending, paid }) => {
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    let seen = null;
    const confirm = result.current.createConfirmHandler(type, (p) => { seen = p; });
    act(() => result.current.setPending(type, pending()));
    await act(async () => { await confirm({ targetName: 'AasimarTest' }); });

    expect(seen).not.toBeNull();
    if (paid) {
      expect(prepareSpellCast).toHaveBeenCalledTimes(1);
      expect(seen.slotConsumed).toBe(true);
    } else {
      expect(prepareSpellCast).not.toHaveBeenCalled();
      expect(seen.slotConsumed).toBeUndefined();
    }
  });

  it('CORRUPT paid pending (no slot-level face): skip refuses the refund pair LOUDLY — zero writes (S190/#1215 census belt)', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
    // A shape NO production arm site can build (makePending validates
    // spell.level; the multiTarget/metamagic arms stamp numbers) — the belt
    // pin: should one ever reach the paid leg, the cast row + rollback refuse
    // instead of laundering a level-0 refund. The guard reads the paid leg's
    // OWN faces (spell.upcastLevel + spellLevel), NOT spell.level.
    act(() => result.current.setPending('cureWounds', {
      spellName: 'Cure Wounds',
      spell: { name: 'Cure Wounds', level: 1 },
      spellLevel: null,
      castingTime: '1 action',
      creatureTargets: ['AasimarTest'],
      slotConsumed: true,
    }));

    act(() => result.current.createSkipHandler('cureWounds', (pending) => pending.creatureTargets)());

    // Dismissed (the skip's clearPending ran) with nothing paid back: no
    // phantom cast row, no slot refund, no free-cast credit — and the refusal
    // is loud (B5-13 honest refusal, zero writes).
    expect(result.current.getPending('cureWounds')).toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(slotWrites()).toHaveLength(0);
    expect(incrementFreeCastResource).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('refusing the skip refund'));
    consoleSpy.mockRestore();
  });
});