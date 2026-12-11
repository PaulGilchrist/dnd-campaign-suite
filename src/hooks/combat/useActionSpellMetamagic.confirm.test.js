// @maintained-by-ai 2026-12-10
// Authoritative lane for handleActionMetamagicConfirm: payment (CLA-271 psionic
// checkbox), metamagic/spell logging, metaCtx flag building, and pending clearing.
// Click-lane queuing is covered by the castClick/attackClick siblings.
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActionSpellMetamagic } from './useActionSpellMetamagic.js';
import { makeHookProps, makeSpell, setupBeforeEach } from './useActionSpellMetamagic.test-utils.js';
import { spendSorceryPoints, logMetamagicUse } from './useMetamagic.js';
import { addEntry } from '../../services/ui/logService.js';
import { isPsionicSpell, hasPsionicSorcery } from '../../services/rules/spells/metamagicRules.js';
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

// ── Helpers ──────────────────────────────────────────────────────────────────

// Mount as a sorcerer with `spell` known and queue the metamagic prompt for it
// via the damage-click lane. Costs are supplied by the confirm payload, so
// `totalCost` here only needs to match metamagicRules.js values by convention.
async function queueSorcererMetamagic(spell = makeSpell(), { psionic = false } = {}) {
  isPsionicSpell.mockReturnValue(psionic);
  hasPsionicSorcery.mockReturnValue(psionic);
  const props = makeHookProps({
    playerStats: {
      name: 'TestSorcerer',
      class: { name: 'Sorcerer' },
      level: 5,
      spellAbilities: { spells: [spell] },
    },
  });
  const { result } = renderHook(() => useActionSpellMetamagic(props));
  await act(async () => {
    await result.current.handleActionSpellDamageClick({
      name: spell.name,
      spellLevel: spell.level,
      castingTime: spell.casting_time,
    });
  });
  expect(result.current.pendingActionMetamagic).not.toBeNull();
  return result;
}

async function confirmMetamagic(result, payload) {
  await act(async () => {
    result.current.handleActionMetamagicConfirm(payload);
  });
  expect(result.current.pendingActionMetamagic).toBeNull();
}

// metaCtx the pending action handed to executeSpellCast.
function lastMetaCtx() {
  return executeSpellCast.mock.calls.at(-1)[1];
}

describe('useActionSpellMetamagic - handleActionMetamagicConfirm', () => {
  setupBeforeEach();

  it('does nothing when there is no pending action', () => {
    const { result } = renderHook(() => useActionSpellMetamagic(makeHookProps()));

    act(() => {
      result.current.handleActionMetamagicConfirm({ totalCost: 2, options: ['Quickened Spell'] });
    });

    expect(result.current.pendingActionMetamagic).toBeNull();
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(executeSpellCast).not.toHaveBeenCalled();
  });

  it('free confirm spends nothing, logs nothing, and casts with an empty metaCtx', async () => {
    const result = await queueSorcererMetamagic();

    await confirmMetamagic(result, {});

    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    expect(lastMetaCtx()).toEqual({});
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
  });

  it('spends sorcery points and logs metamagic use on a paid confirm, and writes NO duplicate spell row', async () => {
    const result = await queueSorcererMetamagic(makeSpell(), { psionic: true });

    await confirmMetamagic(result, { totalCost: 2, options: ['Quickened Spell'] });

    expect(spendSorceryPoints).toHaveBeenCalledWith('TestSorcerer', 2, 'test-campaign', 10);
    // Psionic cost is added only when its checkbox was selected, so the
    // unselected Psionic Sorcery never appears in the paid options either.
    expect(logMetamagicUse).toHaveBeenCalledWith('test-campaign', 'TestSorcerer', 'Fireball', ['Quickened Spell'], 2);
    // One-row law (improve attack-spell-double-cast-row, 2026-12-03): the
    // chooser's own `type:'spell'` actor row (metamagic options + spCost) is
    // DELETED — those bytes are double-disclosed by the dedicated
    // `metamagic_use` row above, and the commit's single canonical `spell`
    // chronicle row lands via executeSpellCast → logGenericSpellCast.
    expect(addEntry).not.toHaveBeenCalled();
  });

  it.each([
    [
      'alongside Quickened Spell',
      { totalCost: 2, options: ['Quickened Spell'], psionicActive: true },
      5,
      ['Quickened Spell', 'Psionic Sorcery'],
    ],
    [
      'as the only charge (no metamagic option selected)',
      { totalCost: 0, options: [], psionicActive: true },
      3,
      ['Psionic Sorcery'],
    ],
  ])('CLA-271: charges the Psionic Sorcery cost once when the checkbox is selected — %s', async (_label, payload, total, options) => {
    const result = await queueSorcererMetamagic(makeSpell(), { psionic: true });

    await confirmMetamagic(result, payload);

    // Fireball is 3rd level, so Psionic Sorcery costs 3 (2 Quickened + 3 psionic).
    expect(spendSorceryPoints).toHaveBeenCalledWith('TestSorcerer', total, 'test-campaign', 10);
    expect(logMetamagicUse).toHaveBeenCalledWith('test-campaign', 'TestSorcerer', 'Fireball', options, total);
    expect(lastMetaCtx()).toEqual({ psionicSpell: true });
  });

  it('maps Heightened, Careful, and Distant options onto their metaCtx flags', async () => {
    const result = await queueSorcererMetamagic();

    // Costs per metamagicRules.js: Heightened 3 + Careful 1 + Distant 1.
    await confirmMetamagic(result, { totalCost: 5, options: ['Heightened Spell', 'Careful Spell', 'Distant Spell'] });

    expect(spendSorceryPoints).toHaveBeenCalledWith('TestSorcerer', 5, 'test-campaign', 10);
    const metaCtx = lastMetaCtx();
    expect(metaCtx.metamagicHeighten).toBe(true);
    expect(metaCtx.metamagicCareful).toBe(true);
    expect(metaCtx.metamagicDistant).toBe(true);
  });

  it.each([
    ['threads twinTarget into metaCtx', { totalCost: 1, options: ['Twinned Spell'], twinTarget: 'Goblin A' }, { metamagicTwinTarget: 'Goblin A' }],
    ['omits the flag when Twinned Spell has no twinTarget', { totalCost: 1, options: ['Twinned Spell'] }, {}],
  ])('Twinned Spell: %s', async (_label, payload, expectedCtx) => {
    const result = await queueSorcererMetamagic(makeSpell({ name: 'Magic Missile', level: 1 }));

    // Twinned cost = spell level (min 1) per metamagicRules.js.
    await confirmMetamagic(result, payload);

    expect(lastMetaCtx()).toEqual(expectedCtx);
  });
});