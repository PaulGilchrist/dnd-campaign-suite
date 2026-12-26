// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * ClairvoyantCombatantModal — CONFIRM seam lane (9 its / 11 runs).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .test.jsx           — info-screen text, note branches (incl. BOTH unusable
 *                         "no uses" faces + Cancel escape), custom action name,
 *                         mount purity (zero service calls, no listener armed)
 * - .edgeCases.jsx      — populated live stores: foreign-entry preservation at arm +
 *                         triple-specific te filtering on success; truthy
 *                         non-array store guards at arm
 * - .expiration.jsx     — armed-clock queue depth/byte shape (rounds=10, anchorless,
 *                         removal trio, until marker) + save success/failure trim seams
 * - .result.jsx         — result-screen UI, Done/overlay clicks, save_result log content
 * - .save-dismissed.jsx — dismissed un-strand, mismatch guard, trailing-dismiss inertness
 * This lane owns ONLY what fires at confirm: the ONE gate face the base lane never
 * renders (pactSlotLevel 0 stays gated), the ONE full-dispatch contract on empty stores
 * (exact campaign targetEffects write + ONE merged player-store write with exact key set
 * per CLA-053/§39 + single createSaveListener mint + single exact ability_use row wired
 * to its promptId + the post-flush confirm latch), the fixpass#551 same-tick
 * double-press ref latch, prop flow-through into every confirm-side outlet, Pact Magic
 * expenditure (exact slot write + ordered log pair + the B5-12 fence-B corrupt-bucket
 * refusal + zero-floor), addEntry rejection resilience, and the save-result listener
 * lifecycle + the fix#145 unmount drain.
 *
 * Why the latch/drain/guard tests exist (fixpass IDs are the stable anchor; line refs
 * intentionally omitted — they drift):
 * - fixpass#551: the ref latch is the ONLY guard in the same-tick window — setStep
 *   ('result') batches the info face away before the first await, so without it every
 *   outlet census reads times(2). The post-flush face (roll affordance gone) is pinned
 *   by the full-dispatch test.
 * - fixpass#456 defect 4 (StepsOfTheFeyTauntModal fix#145 ledger idiom): unmount with
 *   the prompt still pending must drain BOTH window listeners — a late save-result
 *   would otherwise write log + store from a dead closure.
 * - fixpass#859 / B5-12 fence-B twin (mirrors HurlThroughHellModal-branches.test.jsx):
 *   the pact-spend read is pre-validated BEFORE any write AND before the committed
 *   latch — a corrupt cell refuses loudly (info screen intact, Cancel works — the
 *   trapped-user law); an absent cell keeps the rules-true default, floored at 0.
 * - No try/catch around the awaited service legs is DESIGN-EXACT: the te write is
 *   writeTargetEffectsBucket (a sync function over boundary-caught store writers),
 *   createSaveListener is sync, and every addEntry await carries its own call-site
 *   .catch (pinned below). A modal-side catch would be a dead branch.
 *
 * Trim history (2026-12-24): gating it.each 3→1 (the base lane pins BOTH unusable faces
 * with a stronger superset — note copy + button absence + Cancel→onClose +
 * expectZeroServiceCalls; only the slot-level-0 face is unique here); the standalone
 * zero-floor test folded into the Pact it.each as case 3 (same mock shape, same
 * assertions); the double-press census slimmed to once-only counts (exact payloads /
 * key sets are owned by the full-dispatch test); the lifecycle test's
 * duplicate-dispatch-after-detach leg removed (fully implied by the add-count-1 +
 * remove-same-identity pins); the missing deleteRuntimeKey mock key added
 * (targetEffectsBucket.js imports it — every sibling lane provides it) and
 * vi.restoreAllMocks() added to afterEach (house spy-restore rule; the per-test manual
 * mockRestore calls went with it).
 *
 * Audit history (2026-12-26): full re-audit vs all five sibling lanes — no removals
 * (every test here is unique confirm-side coverage; the sibling map above re-verified).
 * Two strengthenings: the full-dispatch latch pin widened from the name-scoped roll
 * button to ANY button (post-flush the component renders null — the stronger census,
 * same idiom as the double-press test); the addEntry-rejection test now pins
 * addEntry count 1 (the no-invented-retry contract the name claims).
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// ── Mocked modules (keys = exactly what the component + the unmocked write seam
// import; the whole import graph is mock-replaced except React-only
// useOverlayEntranceFocus) ──

let promptCounter = 0;

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): the component imports the shared dismissal
  // log helper too. Unique promptId per mint — the real createSaveListener mints
  // a utils.guid() per call; since fixpass#456 the component's fix#145 ledger
  // drain also removes its listeners on unmount, so cross-test hijack has no
  // surface either way.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn(() => ({ promptId: `cla-confirm-prompt-${++promptCounter}` })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
  KEY: 'pendingExpirations', // matches disk: turnStartEffects.js const KEY
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  // deleteRuntimeKey is the unmocked writeTargetEffectsBucket's drain-to-evict
  // outlet — the mock must carry the full import surface the real module consumes
  // (family rule: every sibling lane provides it). Never called in this lane (the
  // arm only ever APPENDS te rows); pinned here so a future success-dispatch test
  // cannot trip over an undefined binding.
  deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  setRuntimeObject: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';

// ── Fixtures ──

const PLAYER = 'Paladin1';
const TARGET = 'Goblin1';
const CAMPAIGN = 'test-campaign';
const FEATURE = 'Clairvoyant Combatant';

// Fresh onClose per call (house rule: no shared module-level vi.fn).
function makeProps(overrides = {}) {
  return {
    action: { name: FEATURE },
    playerStats: { name: PLAYER, level: 5 },
    campaignName: CAMPAIGN,
    targetName: TARGET,
    saveType: 'Wisdom',
    saveDc: 13,
    currentUses: 1,
    maxUses: 3,
    pactSlotLevel: 0,
    pactSlotsAvailable: false,
    pactMagicRecharge: false,
    onClose: vi.fn(),
    ...overrides,
  };
}

function renderModal(props = {}) {
  return render(<ClairvoyantCombatantModal {...makeProps(props)} />);
}

// The roll button reads the single-source featureName (#636/#654 naming law), so
// the click targets the action's actual name; default props keep the factory name.
function clickConfirm(name = /Clairvoyant Combatant/) {
  fireEvent.click(screen.getByRole('button', { name }));
}

// Exact shapes the component commits at confirm on default props (write contract).
const exactBuff = {
  name: FEATURE,
  effect: 'clairvoyant_combatant',
  duration: '1_minute',
  target: TARGET,
};
const exactTargetEffect = {
  target: TARGET,
  source: FEATURE,
  effect: 'clairvoyant_combatant',
  duration: '1_minute',
  saveType: 'Wisdom',
  saveDc: 13,
  attackerAdvantage: true,
  defenderDisadvantage: true,
};
const exactAbilityUseEntry = (featureName, targetName, saveType, saveDc, promptId) => ({
  type: 'ability_use',
  characterName: PLAYER,
  abilityName: featureName,
  description: `${featureName} triggered against ${targetName} (via Awakened Mind) — ${targetName} must make ${saveType} save (DC ${saveDc}) or suffer combat disadvantage.`,
  targetName,
  promptId,
  timestamp: expect.any(Number),
});

// House rule: mockReset (not clearAllMocks — it keeps mockResolvedValue/impl),
// then re-arm the default implementations the component needs to function.
afterEach(() => {
  vi.restoreAllMocks();
  createSaveListener.mockReset().mockImplementation(() => ({
    promptId: `cla-confirm-prompt-${++promptCounter}`,
  }));
  addEntry.mockReset().mockResolvedValue(undefined);
  runtime.getRuntimeValue.mockReset().mockReturnValue(null);
  runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
  runtime.setRuntimeObject.mockReset();
});

// ── Confirm lane ──

describe('ClairvoyantCombatantModal - confirm seam', () => {
  // ── Gating: the ONE gate face the base lane never renders. The base lane pins
  // BOTH "no uses" faces with a stronger superset (exact note copy + roll-button
  // absence + sole Cancel + Cancel→onClose + expectZeroServiceCalls); this lane
  // keeps only the slot-level-0 face — recharge on + slots available but
  // pactSlotLevel 0 — which discriminates the pactSlotLevel > 0 clause of the
  // needsPactSlot gate (the base lane's cases never reach it). ──

  it('gates confirm when unusable (recharge on, slots available, slot level 0): no button, zero writes', () => {
    renderModal({ currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotLevel: 0, pactSlotsAvailable: true });
    expect(screen.queryByRole('button', { name: /Clairvoyant Combatant/ })).not.toBeInTheDocument();
    expect(runtime.setRuntimeObject).not.toHaveBeenCalled();
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
  });

  // ── Full dispatch contract on empty stores: ONE click, every outlet exactly
  //    once, exact payloads, and the latch that makes a second commit impossible ──

  it('confirm dispatches the exact full contract once and removes the roll affordance (no double-commit lane)', async () => {
    renderModal();
    clickConfirm();

    // The merged player write is the last synchronous step of the dispatch
    // continuation — everything before it (te write) and after it
    // (createSaveListener, addEntry call) has already run when it lands.
    await waitFor(() => {
      expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    });

    // Campaign lane: exactly ONE targetEffects write, exact payload + campaign arg.
    expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(runtime.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [exactTargetEffect], CAMPAIGN);

    // Player lane: ALL keys ride the ONE merged write (§39) — exact key set,
    // no orphan per-key writes. Clock queue byte shape owned by .expiration lane;
    // only its presence on this write is pinned here.
    const [playerName, payload, campaign] = runtime.setRuntimeObject.mock.calls[0];
    expect(playerName).toBe(PLAYER);
    expect(campaign).toBe(CAMPAIGN);
    expect(Object.keys(payload).sort()).toEqual(
      ['activeBuffs', 'clairvoyantCombatantTarget', 'clairvoyantCombatantUses', 'pendingExpirations'],
    );
    expect(payload.clairvoyantCombatantUses).toBe(2); // currentUses 1 + 1
    expect(payload.clairvoyantCombatantTarget).toBe(TARGET);
    expect(payload.activeBuffs).toEqual([exactBuff]);
    expect(payload.pendingExpirations).toHaveLength(1);

    // Prompt + log: single mint, single exact ability_use row wired to ITS promptId.
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, {
      targetName: TARGET,
      saveType: 'Wisdom',
      saveDc: 13,
    });
    expect(addEntry).toHaveBeenCalledTimes(1); // hasUse path logs exactly once
    expect(addEntry).toHaveBeenCalledWith(
      CAMPAIGN,
      exactAbilityUseEntry(FEATURE, TARGET, 'Wisdom', 13, createSaveListener.mock.results[0].value.promptId),
    );

    // Confirm latch AT THE SEAM (post-flush): the step flips to 'result' with
    // result===null, so the modal renders NOTHING — any-button census (the
    // double-press test's idiom): a confirm-then-click-AGAIN double dispatch is
    // structurally impossible, and no stray affordance may appear either.
    // (The SAME-TICK axis — both dispatches landing before this flush — is the
    // fixpass#551 ref-latch leg pinned immediately below.)
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // ── Same-tick double-press (fixpass#551 B4-FAMILY SELF-APPLY FLEET; the ref
  // latch is the ONLY guard in this window): both dispatches land BEFORE React
  // re-renders, so the disappeared affordance cannot stand the second press
  // down. Raw-dispatchEvent shape (#511/#521 mutant-discriminating): WITHOUT the
  // ref latch every census below reads times(2) — a second te-row append, a
  // second save-prompt mint (two prompts double-resolve the save axis), a second
  // merged write, and a duplicate ability_use row. Exact payloads/key sets are
  // owned by the full-dispatch test; this census pins the once-only counts + the
  // null interim render (nothing left to re-click). ──
  it('same-tick double-press dispatches the full contract exactly once — one te write, one merged write, one prompt mint, one trigger row', async () => {
    renderModal();

    await act(async () => {
      const btn = screen.getByRole('button', { name: /Clairvoyant Combatant/ });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    await waitFor(() => {
      expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    });

    expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(1);

    // Null interim render: the step flipped to 'result' with result===null —
    // nothing left to re-click (the ref is the whole defense).
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // ── Props flow through every confirm-side outlet (anti fixture-echo;
  //    custom feature name varies simultaneously — source/abilityName/description
  //    must all follow action.name, not the default) ──

  it('flows custom target/save/feature-name props through te write, save prompt, log, and merged write', async () => {
    const targetName = 'Orc Chieftain';
    const featureName = 'Spectral Sight';
    renderModal({ targetName, saveType: 'Charisma', saveDc: 17, action: { name: featureName } });
    clickConfirm(featureName);

    await waitFor(() => {
      expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    });
    expect(runtime.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{
      target: targetName,
      source: featureName,
      effect: 'clairvoyant_combatant',
      duration: '1_minute',
      saveType: 'Charisma',
      saveDc: 17,
      attackerAdvantage: true,
      defenderDisadvantage: true,
    }], CAMPAIGN);
    expect(createSaveListener).toHaveBeenCalledWith(CAMPAIGN, {
      targetName,
      saveType: 'Charisma',
      saveDc: 17,
    });
    expect(addEntry).toHaveBeenCalledWith(
      CAMPAIGN,
      exactAbilityUseEntry(featureName, targetName, 'Charisma', 17, createSaveListener.mock.results[0].value.promptId),
    );
    const payload = runtime.setRuntimeObject.mock.calls[0][1];
    expect(payload.clairvoyantCombatantTarget).toBe(targetName);
    expect(payload.activeBuffs[0].name).toBe(featureName);
  });

  // ── Pact Magic expenditure: exact slot write + ordered log pair. Case 3 is
  // the fence-B floor face: no stored cell AND no playerStats fallback keeps the
  // rules-true default (0) — Math.max(0, …) inside readPactSlotSpend closes the
  // negative-count write (the old unguarded expression wrote -1). ──

  it.each([
    { label: 'runtime store slot', runtimeSlots: 3, spellAbilities: undefined, expected: 2 },
    { label: 'playerStats.spellAbilities fallback', runtimeSlots: null, spellAbilities: { spell_slots_level_2: 4 }, expected: 3 },
    { label: 'no cell AND no stats — floored at 0', runtimeSlots: null, spellAbilities: undefined, expected: 0 },
  ])('Pact Magic spend ($label): merged write carries spell_slots_level_2 = $expected, no use consumed, pact + ability_use rows logged in order', async (t) => {
    runtime.getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'campaign' && prop === 'targetEffects') return [];
      if (key === PLAYER && prop === 'spell_slots_level_2') return t.runtimeSlots;
      return null;
    });
    renderModal({
      playerStats: { name: PLAYER, level: 5, ...(t.spellAbilities ? { spellAbilities: t.spellAbilities } : {}) },
      currentUses: 3,
      maxUses: 3,
      pactMagicRecharge: true,
      pactSlotLevel: 2,
      pactSlotsAvailable: true,
    });
    clickConfirm();

    await waitFor(() => {
      expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    });
    const [playerName, payload, campaign] = runtime.setRuntimeObject.mock.calls[0];
    expect(playerName).toBe(PLAYER);
    expect(campaign).toBe(CAMPAIGN);
    // Exact key set: slot key rides the merged write, uses are NOT incremented.
    expect(Object.keys(payload).sort()).toEqual(
      ['activeBuffs', 'clairvoyantCombatantTarget', 'pendingExpirations', 'spell_slots_level_2'],
    );
    expect(payload.spell_slots_level_2).toBe(t.expected);
    expect(payload.activeBuffs).toEqual([exactBuff]);

    // Exactly two log entries, in order: pact expenditure first, prompt log
    // last. The spend row names the slot as the activation cost ("to use", the
    // healingHandler spend idiom): the pact arm never writes the uses key (the
    // key-set pin above proves it), so no use is ever restored (fixpass#324 —
    // the old "restore a use" claim was false; exact log bytes).
    const pactEntry = {
      type: 'ability_use',
      characterName: PLAYER,
      abilityName: FEATURE,
      description: `${PLAYER} expended a Pact Magic spell slot (level 2) to use ${FEATURE}.`,
      timestamp: expect.any(Number),
    };
    expect(addEntry.mock.calls).toEqual([
      [CAMPAIGN, pactEntry],
      [CAMPAIGN, exactAbilityUseEntry(FEATURE, TARGET, 'Wisdom', 13, createSaveListener.mock.results[0].value.promptId)],
    ]);
  });

  // ── B5-12 fence-B twin (mirrors the HurlThroughHellModal-branches.test.jsx
  // corrupt-cell refusal + no-cell floor faces): readPactSlotSpend pre-validates
  // BEFORE any write AND before the committed latch — a corrupt slot cell
  // ('abc' → NaN) used to ride the CLA-053 merged write into the slot pool.
  // Finiteness, not typeof; the guard refuses loudly and leaves the corrupt
  // bucket in place (never repairs it). ──

  it('pact arm with a corrupt slot cell refuses before any spend — loud console, info screen intact, zero writes/prompts/rows, bucket never repaired', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    runtime.getRuntimeValue.mockImplementation((key, prop) => {
      if (key === PLAYER && prop === 'spell_slots_level_2') return 'abc';
      return null;
    });
    renderModal({
      currentUses: 3,
      maxUses: 3,
      pactMagicRecharge: true,
      pactSlotLevel: 2,
      pactSlotsAvailable: true,
    });

    clickConfirm();
    await act(async () => {});

    expect(consoleSpy).toHaveBeenCalledWith(
      '[clairvoyantCombatant] Refusing pact slot spend — stored spell_slots_level_2 is not a finite number:',
      PLAYER,
      'abc',
    );
    // The gate actually read the bucket (and refused) — not skipped it.
    expect(runtime.getRuntimeValue).toHaveBeenCalledWith(PLAYER, 'spell_slots_level_2', CAMPAIGN);
    // Info screen intact (Cancel works) — nothing spent, no prompt, no rows.
    expect(screen.getByRole('button', { name: /Clairvoyant Combatant/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // Zero outlets: the NaN never rides the merged write; the corrupt bucket
    // is never repaired (the guard idiom leaves it in place — the mock keeps
    // serving 'abc' because no write path ran).
    expect(runtime.setRuntimeObject).not.toHaveBeenCalled();
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  // ── addEntry rejection: only real .catch site (component logs, flow completes) ──

  it('survives an addEntry rejection: console.error logs it, te + merged writes still land, listener still attaches', async () => {
    const err = new Error('log service down');
    addEntry.mockRejectedValueOnce(err);
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const addSpy = vi.spyOn(window, 'addEventListener');
    renderModal();
    clickConfirm();

    await waitFor(() => {
      expect(consoleSpy).toHaveBeenCalledWith('[clairvoyantCombatant] Error:', err);
    });
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1); // te write once, no invented retry
    expect(addEntry).toHaveBeenCalledTimes(1); // the rejected trigger row is NOT retried, nothing else logged
    expect(addSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
  });

  // ── save-result listener lifecycle: armed once, promptId-gated, detaches ──
  // (The detached listener is inert by construction — add-count-1 +
  // removeEventListener on the SAME identity fully determine it; no extra
  // duplicate-dispatch leg needed.)

  it('arms the save-result listener once, ignores foreign promptIds, resolves once, detaches on same identity', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    renderModal();
    clickConfirm();

    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
    });
    expect(addSpy.mock.calls.filter(([type]) => type === 'save-result')).toHaveLength(1);
    const saveListener = addSpy.mock.calls.find(([type]) => type === 'save-result')[1];
    const promptId = createSaveListener.mock.results[0].value.promptId;

    // Foreign promptId → ignored: listener stays armed, no save_result log.
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: 'someone-elses-prompt', roll: 5, total: 12, success: false },
    }));
    await act(async () => {});
    expect(addEntry.mock.calls.filter(([, e]) => e.type === 'save_result')).toHaveLength(0);
    expect(removeSpy).not.toHaveBeenCalled();

    // Own promptId, failed save → exactly one save_result log, listener detached
    // on the SAME function identity (save_result content owned by .result lane).
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId, roll: 5, total: 12, success: false },
    }));
    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith('save-result', saveListener);
    });
    expect(addEntry.mock.calls.filter(([, e]) => e.type === 'save_result')).toHaveLength(1);
  });

  // ── fixpass#456 face 4: unmount drain (StepsOfTheFeyTauntModal fix#145
  //    ledger idiom) — a modal that dies with the prompt still pending must not
  //    leave its listeners live on window: a late save-result then wrote the log
  //    + store from a dead closure (the filed post-close store-write claim). ──

  it('drains both save listeners on unmount while the prompt is pending: a late save-result is inert (no log, no post-close store write)', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderModal();
    clickConfirm();

    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
    });
    const saveListener = addSpy.mock.calls.find(([type]) => type === 'save-result')[1];
    const dismissedListener = addSpy.mock.calls.find(([type]) => type === 'save-dismissed')[1];
    const promptId = createSaveListener.mock.results[0].value.promptId;

    unmount();

    // The drain removes BOTH armed listeners — the ledger was spliced on
    // arrival only when a handler fired; here both are still pending.
    expect(removeSpy).toHaveBeenCalledWith('save-result', saveListener);
    expect(removeSpy).toHaveBeenCalledWith('save-dismissed', dismissedListener);

    // A late dispatch for the pending prompt is inert: no save_result log,
    // and the confirm write above is the ONLY store write (a leaked listener
    // would have run clearClairvoyantGrant → a second setRuntimeObject).
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId, roll: 5, total: 12, success: false },
    }));
    await act(async () => {});
    expect(addEntry.mock.calls.filter(([, e]) => e.type === 'save_result')).toHaveLength(0);
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
  });
});