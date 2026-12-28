// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// ── QUAD seam map — counterSpellHandler.js ─────────────────────────────
// Subject is LIVE: automation/index.js imports `handle` (l.201) and registers
// it as `reaction_counterspell` in the dispatch table (l.525).
//
// THIS FILE (#1895) — SPELL BREAKER lane (War Magic): refund/spend economy
// plus the CLA-322 reaction-spent round latch.
//   • refund keyed by the ACTUAL cast slot level (upcast-safe): the plain
//     spell.level leg, the isUpcast+upcastLevel leg, and the corrupt
//     (no-spell-metadata) face — which must FAIL LOUD with zero writes
//     (B5-13 no-fallback law, fixpass#1254: the retired `|| 3` tail
//     fabricated a level-3 refund on a corrupt row)
//   • refund log is the lane's own composition — abilityName 'Spell Breaker',
//     full description string, exactly one ledger write per resolution
//     (one-shot listener disarms; duplicate save-result never double-refunds)
//   • no refund on a failed save (counterspell worked), nor when the Spell
//     Breaker gate fails (passive absent / slotRetentionSpells omits
//     Counterspell / different-type passive) — one it.each over the gate
//   • CLA-322 latch lifecycle: refuses a second same-round trigger (returns
//     the paid slot at the refused cast level; nothing for a refused free
//     cast), stamps/re-arms at the round seam — turn-based round counter,
//     never a clock
//   • fixpass#401: the corrupt-bucket validate-first guard (#369/#373 idiom,
//     #399 spec shape) — a non-finite stored latch FAILS CLOSED (loud
//     console.error + defect-naming popup + the slot return; no latch write,
//     no prompt, no logs) where the pre-fix inverted reader FAILED OPEN
// Not re-pinned here (owned elsewhere): save_result shapes, rollback args,
// 'counterspell-save-result' broadcast and promptId guard stay canonical in
// #1893 (handleResults); addEntry rejections and getRuntimeValue
// null/undefined/negative slot guards live in #1894 (rejections); handle()
// validation, spell detection and the prompt popup stay in #1896 (main).
// HANDOFF honoured — the three #1893 Spell Breaker tests removed there are
// superseded by the tests below. No game timers — captured listener awaits
// only.
// ─────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(() => 17),
  createSaveListener: vi.fn(() => ({ promptId: 'sb-prompt-1' })),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
  rollbackSpellEffects: vi.fn(),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so the
// latch-stamp face can pin call args + the double-burn count WITHOUT replacing
// the real latch — the passthrough keeps the real-latch pins (the setRuntimeValue
// re-stamp census + the refusal-path zero-latch-write pins) intact.
vi.mock('../../common/oncePerTurn.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    markOncePerTurn: vi.fn(actual.markOncePerTurn),
  };
});

import { handle } from './counterSpellHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { createSaveListener } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack, rollbackSpellEffects } from '../../common/damageRollback.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';

const campaignName = 'test-campaign';
const LATCH_KEY = '_Counterspell_usedRound';
const SPELL_BREAKER = {
  type: 'spell_breaker',
  name: 'Spell Breaker',
  slotRetentionSpells: ['Counterspell', 'Dispel Magic'],
};

function makePlayerStats(overrides = {}) {
  const { automation, ...rest } = overrides;
  return {
    name: 'TestCaster',
    level: 20,
    proficiency: 6,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    // `automation` REPLACES wholesale (not merged) by design — regression
    // gates pass { passives: [] } to strip Spell Breaker from the base.
    automation: automation ?? { passives: [SPELL_BREAKER] },
    ...rest,
  };
}

function makeAction(overrides = {}) {
  const { automation = {}, spell = {}, ...rest } = overrides;
  return {
    name: 'Counterspell',
    // nested automation/spell overrides MERGE; callers keep untouched fields
    automation: { type: 'reaction_counterspell', saveType: 'CON', ...automation },
    spell: { name: 'Counterspell', level: 3, ...spell },
    ...rest,
  };
}

function armHappyPath(overrides = {}) {
  getCombatContext.mockResolvedValue({
    round: overrides.round ?? 1,
    creatures: [
      { name: 'Gazer 1', type: 'monster', currentHp: 7, maxHp: 7 },
      { name: 'TestCaster' },
    ],
  });
  rollbackSpellEffects.mockResolvedValue({ logDescription: null });
  findLastAttack.mockResolvedValue({
    // fixpass#401: spell-origin stamp fields (storeSpellLastAttack shape —
    // rollType 'spell-save' + the saveDc the store always stamps) — the
    // handler's spellOriginLastAttack probe admits spell-origin events only.
    attackEvent: { attackerName: 'Gazer 1', attackName: '3. Frost Ray', rollType: 'spell-save', saveType: 'Dexterity', saveDc: 15 },
  });
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === LATCH_KEY) return overrides.usedRound ?? null;
    if (key && key.startsWith('spell_slots_level_')) return overrides.slots ?? 2;
    return null;
  });
}

// Run handle() and capture the window 'save-result' listener. Awaiting
// savedCallback drives handleSaveResult end-to-end — no setTimeout flushes,
// no timer races (CLA-322 latch is a round counter, never a clock).
async function armListener(action, playerStats) {
  const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
  const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
  const result = await handle(action, playerStats, campaignName, null);
  const savedCallback = addEventListenerSpy.mock.calls.find(
    call => call[0] === 'save-result'
  )[1];
  return { result, savedCallback, addEventListenerSpy, removeEventListenerSpy };
}

function saveSlotCalls() {
  return setRuntimeValue.mock.calls.filter(
    call => String(call[1]).startsWith('spell_slots_level_')
  );
}

function spellBreakerLogs() {
  return addEntry.mock.calls.filter(call => call[1]?.abilityName === 'Spell Breaker');
}

describe('counterSpellHandler — Spell Breaker refund + latch (CLA-322)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createSaveListener.mockImplementation(() => ({ promptId: 'sb-prompt-1' }));
  });

  it('refunds at the actual cast slot level and logs Spell Breaker when the save succeeds', async () => {
    armHappyPath({ slots: 2 });

    const action = makeAction({ spell: { level: 5 } });
    const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
      await armListener(action, makePlayerStats());

    await savedCallback({ detail: { promptId: 'sb-prompt-1', success: true } });

    // Upcast-safe refund: the level-5 charge is returned, not a level-3
    // charge (the plain spell.level leg; the isUpcast leg is pinned below).
    expect(setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'spell_slots_level_5', 3, campaignName);
    // Spend economy: exactly one ledger write per resolution
    expect(saveSlotCalls()).toHaveLength(1);

    // Refund log is this lane's own composition — full string, house rule:
    // every automation logs, naming Spell Breaker.
    const logs = spellBreakerLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0][0]).toBe(campaignName);
    expect(logs[0][1]).toEqual({
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Spell Breaker',
      description: `Spell Breaker: Counterspell failed to counter '3. Frost Ray' — spell slot level 5 refunded.`,
    });

    // One-shot listener disarmed after resolving; a duplicate save-result
    // dispatch must never double-refund the slot.
    expect(removeEventListenerSpy).toHaveBeenCalledWith('save-result', savedCallback);
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: 'sb-prompt-1', success: true },
    }));
    expect(saveSlotCalls()).toHaveLength(1);
    expect(spellBreakerLogs()).toHaveLength(1);

    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  // castLevel derivation (refund call site): (isUpcast && upcastLevel) ||
  // spell.level — the B5-13 guard (resolveCastSlotLevel, fixpass#1254) retired
  // the `|| 3` tail. The healthy upcast branch is pinned here; the corrupt
  // (no-spell-metadata) face is pinned as a refusal below.
  it('keys the refund to the upcast slot when isUpcast + upcastLevel beat base level', async () => {
    armHappyPath({ slots: 0 });

    const action = makeAction({ spell: { level: 3, isUpcast: true, upcastLevel: 7 } });
    const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
      await armListener(action, makePlayerStats());
    await savedCallback({ detail: { promptId: 'sb-prompt-1', success: true } });

    expect(setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'spell_slots_level_7', 1, campaignName);
    expect(saveSlotCalls()).toHaveLength(1);
    expect(spellBreakerLogs()).toHaveLength(1);
    expect(spellBreakerLogs()[0][1].description).toBe(
      `Spell Breaker: Counterspell failed to counter '3. Frost Ray' — spell slot level 7 refunded.`);

    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  // The DELETE face MIGRATED (B5-13, fixpass#1254): the pre-fix it.each row
  // pinned the `|| 3` launder (a no-spell-metadata action refunded a
  // fabricated level-3 slot + log). The guard now REFUSES the corrupt level —
  // no refund, no log row, loud console.error (the #1218 honest-refusal shape —
  // zero writes). Falsifier: reverting the guard re-adds the level-3 refund →
  // the zero-write + console-error assertions fail.
  it('refuses a corrupt cast level loudly — no fabricated level-3 Spell Breaker refund (B5-13, fixpass#1254)', async () => {
    armHappyPath({ slots: 0 });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const action = makeAction();
    delete action.spell;
    const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
      await armListener(action, makePlayerStats());
    await savedCallback({ detail: { promptId: 'sb-prompt-1', success: true } });

    // Zero writes: no slot refund, no Spell Breaker log row.
    expect(saveSlotCalls()).toHaveLength(0);
    expect(spellBreakerLogs()).toHaveLength(0);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      '[counterSpellHandler] Refusing the slot return — the cast spell authors no valid slot level (B5-13):',
      undefined);

    // The success branch still completed — one-shot listener disarmed itself.
    expect(removeEventListenerSpy).toHaveBeenCalledWith('save-result', savedCallback);

    consoleErrorSpy.mockRestore();
    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  it('does not refund when the attacker fails the save (counterspell succeeded)', async () => {
    armHappyPath();

    const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
      await armListener(makeAction(), makePlayerStats());
    await savedCallback({ detail: { promptId: 'sb-prompt-1', success: false } });

    // Failed save = counterspell worked = the spent slot stays spent
    expect(saveSlotCalls()).toHaveLength(0);
    expect(spellBreakerLogs()).toHaveLength(0);
    expect(setRuntimeValue).not.toHaveBeenCalledWith(
      'TestCaster', expect.stringMatching(/^spell_slots_level_\d+$/), expect.any(Number), campaignName);

    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  // Gate matches TWO ways: passive type AND slotRetentionSpells membership —
  // all three faces hit the same `return` in refundSpellBreakerSlot, pinned
  // as one parameterized gate (consolidated from the standalone
  // "no Spell Breaker passive" test + the two-row retention it.each).
  it.each([
    ['no spell_breaker passive at all (5e regression gate)', []],
    ['spell_breaker that omits Counterspell from slotRetentionSpells',
      [{ type: 'spell_breaker', name: 'Spell Breaker', slotRetentionSpells: ['Dispel Magic'] }]],
    ['a same-retention passive of a different type',
      [{ type: 'war_magic', name: 'War Magic', slotRetentionSpells: ['Counterspell'] }]],
  ])('does not refund when the Spell Breaker gate fails: %s', async (_label, passives) => {
    armHappyPath();

    const { savedCallback, addEventListenerSpy, removeEventListenerSpy } =
      await armListener(makeAction(), makePlayerStats({ automation: { passives } }));
    await savedCallback({ detail: { promptId: 'sb-prompt-1', success: true } });

    expect(saveSlotCalls()).toHaveLength(0);
    expect(spellBreakerLogs()).toHaveLength(0);

    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  // The refusal pays the lane's slot-return canon at the REFUSED CAST level —
  // base level 3 and the upcast level are the same refusal path with the same
  // B5-13 level derivation, pinned as one parameterized test.
  it.each([
    ['base', { usedRound: { round: 1, activeCreature: 'TestCaster' }, slots: 2 },
      makeAction(), 3, 3],
    ['upcast', { usedRound: { round: 2, activeCreature: 'TestCaster' }, round: 2, slots: 1 },
      makeAction({ spell: { level: 3, isUpcast: true, upcastLevel: 7 } }), 7, 2],
  ])('refuses a second trigger in the same round and returns the %s-level slot',
    async (_label, overrides, action, expectedLevel, expectedRefund) => {
      armHappyPath(overrides);

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        `Counterspell — Reaction already used this round. Spell slot level ${expectedLevel} returned.`);
      // Refusal is side-effect-free apart from the slot return: no save
      // prompt, no logs, and the latch stamp stays put.
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCaster', `spell_slots_level_${expectedLevel}`, expectedRefund, campaignName);
      expect(getRuntimeValue).toHaveBeenCalledWith('TestCaster', LATCH_KEY, campaignName);
      // Latch-refusal face (family doctrine): the same-round refusal returns
      // before the markOncePerTurn burn — zero burns.
      expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
    });

  it('does not return a slot for a refused free cast', async () => {
    armHappyPath({ usedRound: { round: 1, activeCreature: 'TestCaster' } });

    const action = makeAction({ spell: { freeCastAuthorized: true } });
    const result = await handle(action, makePlayerStats(), campaignName, null);

    // Refused, but nothing was paid — the ledger must stay untouched
    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Reaction already used this round');
    expect(saveSlotCalls()).toHaveLength(0);
    expect(setRuntimeValue).not.toHaveBeenCalledWith(
      'TestCaster', LATCH_KEY, expect.anything(), campaignName);
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    // Latch-refusal face (family doctrine): the refused free cast never burns.
    expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
  });

  // Latch stamp lifecycle (consolidated from the standalone "fresh round"
  // stamp + "re-arms when the round advances" tests — both are the same
  // non-refusal path): a spent stamp from an EARLIER round must not block the
  // current round; the latch re-stamps to the current round and the save
  // prompt arms. The null-stamp leg is covered implicitly by every happy-path
  // test above (a broken null leg throws on .round).
  it('stamps the reaction-spent latch at the round seam — re-arms when the round advances (turn-based, never a clock)', async () => {
    armHappyPath({ usedRound: { round: 3, activeCreature: 'TestCaster' }, round: 4 });
    const playerStats = makePlayerStats();

    const { result, savedCallback, addEventListenerSpy, removeEventListenerSpy } =
      await armListener(makeAction(), playerStats);

    expect(result.type).toBe('popup');
    // Round 3 spent does not refuse round 4: latch re-stamped to current,
    // new CON save prompt armed, no slot writes on a fresh trigger.
    expect(setRuntimeValue).toHaveBeenCalledWith('TestCaster', LATCH_KEY, { round: 4, activeCreature: 'TestCaster' }, campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalledWith(
      'TestCaster', LATCH_KEY, expect.objectContaining({ round: 3 }), campaignName);
    // Latch-count pin (double-burn face — family doctrine, #478 shape): the
    // commit burns the latch EXACTLY once with the handler's feature name.
    expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith('Counterspell', LATCH_KEY, playerStats, campaignName);
    expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalled();
    expect(saveSlotCalls()).toHaveLength(0);

    // Unresolved save — de-arm so the listener can't fire into the next test
    window.removeEventListener('save-result', savedCallback);
    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  // fixpass#401: corrupt-store FAIL-OPEN LATCH family (#369/#373 validate-first
  // idiom, landed unanimously 4/4 in the reactionDamage family at #399 — this
  // test mirrors that spec shape): the lane's INVERTED `usedRound !==
  // currentRound` reader FAILS OPEN on a corrupt bucket — same-round re-use
  // admitted. The guard FAILS CLOSED: loud console.error + defect-naming
  // popup; the refusal still pays the lane's slot-return canon (the cast path
  // prepaid the slot and the reaction was not used — ledger-neutral), and the
  // latch key is NEVER written. Pruned from a 4-row it.each ('abc'/{}/NaN/
  // Infinity): EVERY non-record bucket resolves usedRound to the same
  // non-finite value — any bucket lacking a finite `.round` hits the identical
  // `!Number.isFinite` guard leg — so one representative row pins it closed.
  // Pre-fix: the corrupt bucket returned null (not spent) and the press
  // FIRED — the exact fail-open this test pins closed.
  it('corrupt round latch refuses loudly, returns the slot, never writes the latch', async () => {
    armHappyPath({ usedRound: 'abc' });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'Counterspell could not be used — its stored round latch is invalid. Spell slot level 3 returned.');
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[counterSpellHandler] Refusing Counterspell — stored round latch is not a finite number:',
        'TestCaster', LATCH_KEY);
      // The lane's refusal canon: exactly one ledger write — the slot return
      // (armHappyPath stubs the slot at 2, so the refund lands on 3) — and
      // NO latch write, no prompt, no logs.
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestCaster', 'spell_slots_level_3', 3, campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalledWith(
        'TestCaster', LATCH_KEY, expect.anything(), campaignName);
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      // Latch-refusal face (family doctrine): the corrupt-latch refusal never
      // burns — the latch key is never written (pinned above) and never marked.
      expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});
