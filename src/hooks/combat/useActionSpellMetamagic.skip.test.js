// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Authoritative lane for handleActionMetamagicSkip: clear pending, spend NO
// sorcery points, write NO cast row of its own (one-row law, improve
// attack-spell-double-cast-row, 2026-12-03 — the chooser's duplicate actor row
// was deleted; the commit's single canonical `spell` chronicle row lands via
// executeSpellCast → logGenericSpellCast), and fire the pending action with an
// empty metaCtx. S304: skip IS a commit face — it casts the spell without
// metamagic, so the spell's OWN slot payment rides the queued action's seam
// (prepareSpellCast); "pays nothing" stays true of the METAMAGIC choices only.
// Plus the no-pending no-op.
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
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';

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

// Faithful metaCtx carry — the REAL prepareSpellCast copies its input metaCtx
// (`metaCtx: { ...metaCtx }`, spellPreparationService.js:1633); the S304 seam
// pays through it on every commit face, skip included.
vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn((spell, metaCtx) => Promise.resolve({ modifiedSpell: { ...spell }, metaCtx: { ...metaCtx } })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(() => Promise.resolve(null)),
}));

describe('useActionSpellMetamagic - handleActionMetamagicSkip', () => {
  setupBeforeEach();

  it('clears pending, spends no sorcery points, writes no metamagic row, and casts with an empty metaCtx — the commit face pays the spell\'s own slot through the S304 seam', async () => {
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
    // Skip never pays METAMAGIC: no sorcery points spent, no metamagic audit
    // row — the difference between skip and a paid confirm.
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
    // One-row law: the skip face writes NO `spell` row of its own; the commit's
    // single canonical cast row lands via executeSpellCast → logGenericSpellCast.
    expect(addEntry).not.toHaveBeenCalled();
    // S304: skip IS a commit face — it casts the spell, so the spell's own
    // slot payment rides the seam (the pre-fix hole let this face cast unpaid).
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    expect(executeSpellCast.mock.calls[0][1]).toEqual({});
  });

  it('does nothing when there is no pending action — no payment, no cast, no row', () => {
    const { result } = renderHook(() => useActionSpellMetamagic(makeHookProps()));

    act(() => {
      result.current.handleActionMetamagicSkip();
    });

    expect(result.current.pendingActionMetamagic).toBeNull();
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(executeSpellCast).not.toHaveBeenCalled();
  });
});