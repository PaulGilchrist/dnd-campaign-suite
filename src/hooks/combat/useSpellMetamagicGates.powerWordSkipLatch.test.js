// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Regression pin (fixpass#567 SecondaryTargetModal skip-lane scan —
// LATCH-GAP FAMILY): the Words-of-Creation / Power Word second-target picker's
// onSkip is a COMMIT face (SP-088/SP-089: both chooser paths still cast the
// spell — slot spend + cast + spell row run INSIDE the await, clear AFTER),
// and the picker's Skip/Escape lane calls it RAW (SecondaryTargetModal.jsx:
// :444/:295 — its dispatched latch tracks the CONFIRM dispatch only; the Skip
// face is never disabled during the skip window). A same-tick second press
// during the spendPowerWordSlot window re-fired the whole commit: DOUBLE slot
// spend + DOUBLE cast + DOUBLE spell rows. The landed guard is a closure-scoped
// claim (set SYNCHRONOUSLY before the first await, released in finally at
// settle — #510-#512 honest unlatch; #519 reject-trace: on reject the picker
// stays mounted with the Skip face still enabled, so the release keeps that
// retry face honest — pinned below on the reject-retry leg; on resolve the
// release lands on the unmounting modal).
// Both cast paths (Power Word Heal / Kill) ride the same
// openPowerWordTargetModal closure — pinned here on the Heal row (the Kill
// twin's slot economy stays in powerWordKillSlots.test.js).
// Mock fidelity: prepareSpellCast stands in for the slot-spend leg 1:1 (the
// deferred-promise hanging-await shape per #553 — React suppresses synthetic
// clicks on disabled re-rendered faces, so the reachable double-press lane is
// the same-tick/deferred-promise window; the skip face is NOT disabled during
// the skip window, so the pin is honest).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { gateMetamagic } from './useSpellMetamagicGates.js';
import { addEntry } from '../../services/ui/logService.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../services/rules/spells/spellPreparationService.js';
import { getMultiTargetSpreadForSpell } from '../../services/rules/spells/postCastRiderService.js';
import { getCreatureTargets } from './useSpellMetamagicHelpers.js';

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {}, slotConsumed: true })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 0),
  getMaxSorceryPoints: vi.fn(() => 0),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('./spellGates.js', () => ({
  tryGateSpell: vi.fn(() => false),
}));

vi.mock('./useSpellMetamagicHelpers.js', () => ({
  getCreatureTargets: vi.fn(() => ['AasimarTest', 'HeroesFeastBard']),
}));

const CAMPAIGN = 'test-campaign';

// Divine Domain Word of Creation unlocks Power Word Heal at cleric 17.
function makeCleric() {
  return {
    name: 'Divine_Cleric',
    class: { name: 'Cleric' },
    level: 17,
    spellAbilities: { spell_slots_level_9: 1 },
  };
}

// Fixture mirrors 2024 spells.json: Power Word Heal, lv9, Action, 60 feet.
function makePowerWordHeal(overrides = {}) {
  return {
    name: 'Power Word Heal',
    level: 9,
    casting_time: 'Action',
    range: '60 feet',
    ...overrides,
  };
}

async function gate(spell) {
  const playerStats = makeCleric();
  const onExecute = vi.fn();
  const setSecondaryTargetModal = vi.fn();
  const cfSetPending = vi.fn();
  await gateMetamagic(spell, {}, {
    hasMaterial: () => true,
    setPopupHtml: vi.fn(),
    isSorcerer: false,
    playerStats,
    campaignName: CAMPAIGN,
    cfSetPending,
    setSecondaryTargetModal,
    characters: [],
    onExecute,
  });
  const modal = setSecondaryTargetModal.mock.calls[0][0].secondaryTargetModal;
  return { onExecute, setSecondaryTargetModal, cfSetPending, modal };
}

function slotLogs() {
  return addEntry.mock.calls.filter(c => c[1].type === 'ability_use');
}

function spellRows() {
  return addEntry.mock.calls.filter(c => c[1].type === 'spell');
}

// A hanging slot-spend promise — the deferred-promise window (#553): the first
// press suspends inside the await, the queued clear has NOT landed, and the
// same-tick second press re-enters the same onSkip closure unless the claim
// stands it down.
function hangingSpend() {
  let resolveSpend;
  const promise = new Promise((r) => { resolveSpend = r; });
  return { promise, resolveSpend };
}

beforeEach(() => {
  vi.clearAllMocks();
  prepareSpellCast.mockResolvedValue({ modifiedSpell: {}, metaCtx: {}, slotConsumed: true });
  isFreeCastAuthorized.mockReturnValue(false);
  getMultiTargetSpreadForSpell.mockReturnValue(null);
  getCreatureTargets.mockReturnValue(['AasimarTest', 'HeroesFeastBard']);
});

describe('useSpellMetamagicGates - Power Word skip-lane latch (fixpass#567)', () => {
  it('a same-tick double-skip is inert: ONE slot spend, ONE cast, ONE spell row', async () => {
    const { promise, resolveSpend } = hangingSpend();
    prepareSpellCast.mockImplementation(() => promise);
    const { onExecute, setSecondaryTargetModal, modal } = await gate(makePowerWordHeal());

    // Same-tick double-press: both presses run BEFORE the spend resolves — the
    // clear (queued AFTER the await) has not landed, so the second press
    // re-enters the same closure. The claim, set SYNCHRONOUSLY before the
    // first await, is the only guard in this window. Mutant (no claim): the
    // commit fires TWICE — DOUBLE slot spend + DOUBLE cast + DOUBLE spell rows.
    const first = modal.onSkip();
    const second = modal.onSkip();
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);

    // Settle: the single pending spend lands — one cast, one close.
    resolveSpend({ modifiedSpell: {}, metaCtx: {}, slotConsumed: true });
    await Promise.all([first, second]);

    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(expect.objectContaining({ name: 'Power Word Heal' }), {});
    // Open + close only — the blocked press queued no second close.
    expect(setSecondaryTargetModal).toHaveBeenCalledTimes(2);
    expect(setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    expect(spellRows()).toHaveLength(1);
    expect(slotLogs()).toHaveLength(1);
  });

  it('a rejected spend releases the claim — the still-mounted picker retries and skips again (never wedged)', async () => {
    // #519 reject-trace / #510-#512 never-wedge law, pinned on the face the
    // finally release actually guards: the awaited spend can reject (the
    // source's "can reject in principle" leg), the clear sits AFTER the
    // await, so on reject the picker stays mounted with the Skip face still
    // enabled (RAW — the modal disables the Skip face only for the CONFIRM
    // latch). The release is the only thing keeping that retry face honest:
    // a held claim wedges EVERY later press on this closure — the spell could
    // never cast again without reopening the picker. Mutant (no finally
    // release): the retry below is stood down — the spend count stays at 1,
    // onExecute never fires, the picker never closes.
    prepareSpellCast.mockRejectedValueOnce(new Error('slot spend refused'));
    const { onExecute, setSecondaryTargetModal, modal } = await gate(makePowerWordHeal());

    await expect(modal.onSkip()).rejects.toThrow('slot spend refused');

    // The rejected press committed nothing: no cast, no close, no slot spend —
    // the picker is still mounted (open only, never cleared).
    expect(onExecute).not.toHaveBeenCalled();
    expect(slotLogs()).toHaveLength(0);
    // No-false-claim (ADJUDICATION BATCH 2026-12-27 item #10): a rejected spend
    // leaves NO phantom type:'spell' cast row — the cast row is written only
    // after the spend resolves. (Pre-fix the row was written BEFORE the await,
    // so the rejected press claimed a cast that never happened.)
    expect(spellRows()).toHaveLength(0);
    expect(setSecondaryTargetModal).toHaveBeenCalledTimes(1);

    // Same closure, same modal config: the retry re-enters (claim released).
    await modal.onSkip();

    expect(prepareSpellCast).toHaveBeenCalledTimes(2);
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(expect.objectContaining({ name: 'Power Word Heal' }), {});
    expect(setSecondaryTargetModal).toHaveBeenCalledTimes(2);
    expect(setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    expect(slotLogs()).toHaveLength(1);
    // The successful retry casts for real: exactly ONE cast row (the rejected
    // press left zero) — the no-false-claim pair on the same closure.
    expect(spellRows()).toHaveLength(1);
  });
});
