// @maintained-by-ai 2026-12-10
// Authoritative lane for handleActionMetamagicSkip: clear pending, pay nothing,
// write NO cast row of its own (one-row law, improve attack-spell-double-cast-row,
// 2026-12-03 — the chooser's duplicate actor row was deleted; the commit's single
// canonical `spell` chronicle row lands via executeSpellCast → logGenericSpellCast),
// and fire the pending action with an empty metaCtx. Plus the no-pending no-op.
// Queuing, confirm payment, AoE guards, and modal routing are owned by the sibling
// lanes (castClick / confirm / aoeClick / modalRouting / attackClick / base).
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActionSpellMetamagic } from './useActionSpellMetamagic.js';
import {
  makeHookProps,
  makeSpell,
  makeAttack,
  setupBeforeEach,
} from './useActionSpellMetamagic.test-utils.js';
import { spendSorceryPoints, logMetamagicUse } from './useMetamagic.js';
import { addEntry } from '../../services/ui/logService.js';
import { executeSpellCast } from '../../services/rules/spells/spellCastService.js';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(() => Promise.resolve(null)),
}));

describe('useActionSpellMetamagic - handleActionMetamagicSkip', () => {
  setupBeforeEach();

  it('clears pending, pays nothing, logs no row, and casts with an empty metaCtx', async () => {
    const props = makeHookProps({
      playerStats: {
        name: 'TestSorcerer',
        class: { name: 'Sorcerer' },
        level: 5,
        spellAbilities: { spells: [makeSpell()] },
      },
    });
    const { result } = renderHook(() => useActionSpellMetamagic(props));

    await act(async () => {
      await result.current.handleActionSpellDamageClick(makeAttack());
    });
    expect(result.current.pendingActionMetamagic).not.toBeNull();

    await act(async () => {
      result.current.handleActionMetamagicSkip();
    });

    expect(result.current.pendingActionMetamagic).toBeNull();
    // Skip never pays: no sorcery points spent, no metamagic audit row —
    // the difference between skip and a free confirm.
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
    // One-row law: the skip face writes NO `spell` row of its own; the commit's
    // single canonical cast row lands via executeSpellCast → logGenericSpellCast.
    expect(addEntry).not.toHaveBeenCalled();
    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    expect(executeSpellCast.mock.calls[0][1]).toEqual({});
  });

  it('does nothing when there is no pending action', () => {
    const { result } = renderHook(() => useActionSpellMetamagic(makeHookProps()));

    act(() => {
      result.current.handleActionMetamagicSkip();
    });

    expect(result.current.pendingActionMetamagic).toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
    expect(executeSpellCast).not.toHaveBeenCalled();
  });
});