// @maintained-by-ai 2026-12-10
// Authoritative lane for handleActionMetamagicConfirm: payment (CLA-271 psionic
// checkbox), metamagic/spell logging, metaCtx flag building, and pending
// clearing. S304: the queued lane's slot-payment seam (payQueuedActionSpellCast
// — prepareSpellCast pays, the SP-005 gate refuses unpaid leveled casts) is
// pinned here on the confirm face. Click-lane queuing is covered by the
// castClick/attackClick siblings.
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActionSpellMetamagic } from './useActionSpellMetamagic.js';
import { makeHookProps, makeSpell, setupBeforeEach } from './useActionSpellMetamagic.test-utils.js';
import { spendSorceryPoints, logMetamagicUse } from './useMetamagic.js';
import { addEntry } from '../../services/ui/logService.js';
import { isPsionicSpell, hasPsionicSorcery } from '../../services/rules/spells/metamagicRules.js';
import { executeSpellCast } from '../../services/rules/spells/spellCastService.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../services/rules/spells/spellPreparationService.js';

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
// (`metaCtx: { ...metaCtx }`, spellPreparationService.js:1633), so the
// S304 seam's stamps and the chooser's flags ride into executeSpellCast's
// metaCtx exactly as in production. A dropping mock would hide the seam.
vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn((spell, metaCtx) => Promise.resolve({ modifiedSpell: { ...spell }, metaCtx: { ...metaCtx } })),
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
  return { result, props };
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
    const { result } = await queueSorcererMetamagic();

    await confirmMetamagic(result, {});

    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    expect(lastMetaCtx()).toEqual({});
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
  });

  it('spends sorcery points and logs metamagic use on a paid confirm, and writes NO duplicate spell row', async () => {
    const { result } = await queueSorcererMetamagic(makeSpell(), { psionic: true });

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
    const { result } = await queueSorcererMetamagic(makeSpell(), { psionic: true });

    await confirmMetamagic(result, payload);

    // Fireball is 3rd level, so Psionic Sorcery costs 3 (2 Quickened + 3 psionic).
    expect(spendSorceryPoints).toHaveBeenCalledWith('TestSorcerer', total, 'test-campaign', 10);
    expect(logMetamagicUse).toHaveBeenCalledWith('test-campaign', 'TestSorcerer', 'Fireball', options, total);
    // S304: the confirm handler PAID the psionic SP (landed CLA-271 split), so
    // the queued action's payment seam records the family's already-paid stamp
    // (`_psionicUsed` — the SP-005 gate exempts on it; prepareSpellCast's
    // payment chain then skips the slot) alongside the chooser's carrier flag.
    expect(lastMetaCtx()).toEqual({ psionicSpell: true, _psionicUsed: true });
  });

  it('maps Heightened, Careful, and Distant options onto their metaCtx flags', async () => {
    const { result } = await queueSorcererMetamagic();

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
    const { result } = await queueSorcererMetamagic(makeSpell({ name: 'Magic Missile', level: 1 }));

    // Twinned cost = spell level (min 1) per metamagicRules.js.
    await confirmMetamagic(result, payload);

    expect(lastMetaCtx()).toEqual(expectedCtx);
  });
});

// ── S304 (Class A no-fallback law — #1361 S293 census finding 1): the queued
// lane's slot-payment seam. Pre-fix the sorcerer queued action committed
// executeSpellCast with NO prepareSpellCast seam at all — leveled casts paid
// ZERO slots (chargeSlot is the L5-002 action-economy tap, not a slot payment;
// executeSpellCast never consumes slots). The seam pays through the landed
// family (prepareSpellCast + isFreeCastAuthorized + the SP-005 refusal
// helpers); this block pins the payment vs refusal semantics on the confirm
// face. The attack lane's twin is pinned in attackClick.test.js.
describe('useActionSpellMetamagic - S304 queued-lane slot-payment seam', () => {
  setupBeforeEach();

  it('pays the leveled cast through prepareSpellCast at the queued commit — the cast carries the prepared metaCtx', async () => {
    const { result } = await queueSorcererMetamagic();

    await confirmMetamagic(result, {});

    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    const [preparedSpell, , payOpts] = prepareSpellCast.mock.calls[0];
    // The row's chosen slot level sizes the payment (the validate-first guard
    // above guarantees a numeric level here).
    expect(preparedSpell.level).toBe(3);
    expect(payOpts.freeCastAuthorized).toBe(false);
    // CLA-271: the confirm handler owns this lane's psionic spend — the seam
    // never opts prepareSpellCast into its own SP payment (double-charge).
    expect(payOpts.usePsionicPayment).toBeFalsy();
    expect(executeSpellCast).toHaveBeenCalledTimes(1);
  });

  it('forwards the free-cast authorization to the payment seam — per-feature grants ride FREE_CAST_CHECKS, never lane logic', async () => {
    isFreeCastAuthorized.mockReturnValueOnce(true);
    const { result } = await queueSorcererMetamagic();

    await confirmMetamagic(result, {});

    expect(isFreeCastAuthorized).toHaveBeenCalledWith(
      'TestSorcerer', 'Fireball', 3,
      expect.objectContaining({ name: 'TestSorcerer' }),
      'test-campaign',
    );
    expect(prepareSpellCast.mock.calls[0][2].freeCastAuthorized).toBe(true);
    expect(executeSpellCast).toHaveBeenCalledTimes(1);
  });

  it('CLA-271 psionic face: the seam records the confirm-paid stamp and never re-opts into the SP payment', async () => {
    const { result } = await queueSorcererMetamagic(makeSpell(), { psionic: true });

    await confirmMetamagic(result, { totalCost: 0, options: [], psionicActive: true });

    expect(spendSorceryPoints).toHaveBeenCalledWith('TestSorcerer', 3, 'test-campaign', 10);
    expect(prepareSpellCast.mock.calls[0][2].usePsionicPayment).toBeFalsy();
    // The family's already-paid stamp rides the prepared metaCtx into the cast.
    expect(lastMetaCtx()).toEqual({ psionicSpell: true, _psionicUsed: true });
  });

  it('an UNPAID leveled cast refuses: popup + `<spell>_refused` audit row, ZERO writes, executeSpellCast never runs', async () => {
    prepareSpellCast.mockResolvedValueOnce({ modifiedSpell: {}, metaCtx: { slotConsumed: false } });
    const { result, props } = await queueSorcererMetamagic();

    await confirmMetamagic(result, {});

    expect(executeSpellCast).not.toHaveBeenCalled();
    expect(props.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'automation_info',
      name: 'Fireball',
      automationType: 'unpaid_cast_refused',
    }));
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      characterName: 'TestSorcerer',
      automationType: 'fireball_refused',
      description: expect.stringContaining('No spell slot available at level 3'),
    }));
  });
});