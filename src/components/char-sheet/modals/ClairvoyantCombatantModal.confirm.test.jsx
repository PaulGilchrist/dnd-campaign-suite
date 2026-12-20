// @maintained-by-ai 2026-11-27
/**
 * ClairvoyantCombatantModal — CONFIRM seam lane.
 *
 * Ownership map (siblings, do not duplicate here):
 * - .test.jsx        — info-screen text, custom action name render, Cancel → onClose
 * - .edgeCases.jsx   — targetEffects/activeBuffs preservation + success-save filtering
 * - .expiration.jsx  — armed-clock queue depth/shape (rounds=10, anchorless, trio) + cancel
 * - .result.jsx      — result-screen UI, Done/overlay clicks, save_result log content
 * This lane owns ONLY what fires at confirm: button gating, the ONE full-dispatch
 * contract on empty stores (exact campaign targetEffects write + ONE merged
 * player-store write with exact key set per CLA-053/§39 + single createSaveListener
 * mint + single exact ability_use row wired to its promptId + the confirm-latch:
 * the roll affordance is gone after the click, so no second-commit lane exists),
 * prop flow-through into every confirm-side outlet, Pact Magic expenditure
 * (exact slot decrement + ordered log pair + the B5-12 fence-B corrupt-bucket
 * refusal face + floor), save-result listener lifecycle +
 * the fix#145 unmount drain, and addEntry rejection resilience (only real
 * .catch sites).
 *
 * FLAG resolution (run2#1951 faces — fixpass#456 adjudications):
 * - jsx:239 (run2#1951 era) inline style on the "no uses" note — FIXED at
 *   970a9a7ea (sp-note-danger class); the component carries zero inline styles.
 * - The "no try/catch in handleConfirm" flag (setRuntimeValue jsx:64 /
 *   createSaveListener jsx:99, run2#1951 era) — DESIGN-EXACT per the #449 F3/
 *   #370 precedent: the te write is now writeTargetEffectsBucket (jsx:93/:163),
 *   a SYNC function over boundary-caught store writers (setRuntimeValue/
 *   deleteRuntimeKey .catch every fetch lane — the #434 transport-catch idiom),
 *   so its await cannot reject; createSaveListener (jsx:140) is sync and mints
 *   locally; every addEntry await carries its call-site .catch (pinned below).
 *   A modal-side catch would be a dead branch — "never invent a catch" stands.
 * - The unusable info screen rendered no Cancel (trapped-user defect) — FIXED
 *   fixpass#456: the else-branch now offers Cancel → onClose (the base lane's
 *   pre-staged pin flipped with the fix).
 * - The save listeners (now jsx:263/:265) self-remove on arrival but were never
 *   removed on unmount — FIXED fixpass#456 via the StepsOfTheFeyTauntModal
 *   fix#145 ledger idiom (unmount drain); the drain pin lives in the lifecycle
 *   section below.
 * - B5-12 (fixpass#859 cross-fence finding): the pact-SLOT bucket was read
 *   unguarded at the spend branch (corrupt cell → NaN−1 into the CLA-053
 *   merged write; empty bucket → −1) — FIXED via the fence-B twin guard
 *   (readPactSlotSpend, the HurlThroughHellModal mirror); the refusal + floor
 *   pins live in the Pact section below.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// ── Mocked modules (keys = exactly what the component imports; the whole
// import graph is mock-replaced except React-only useOverlayEntranceFocus) ──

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
  // ── Gating: no valid resource → no confirm affordance, fully inert ──

  it.each([
    { label: 'no uses, no Pact Magic recharge', currentUses: 3, maxUses: 3, pactMagicRecharge: false, pactSlotLevel: 0, pactSlotsAvailable: false },
    { label: 'no uses, recharge on but no slots', currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotLevel: 2, pactSlotsAvailable: false },
    { label: 'no uses, recharge on, slot level 0', currentUses: 3, maxUses: 3, pactMagicRecharge: true, pactSlotLevel: 0, pactSlotsAvailable: true },
  ])('gates confirm when unusable ($label): no button, zero writes', (testCase) => {
    renderModal(testCase);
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

    // Confirm latch AT THE SEAM (post-flush): the step flips to 'result'
    // (renders nothing until the save resolves), so the roll button is gone —
    // a confirm-then-click-AGAIN double dispatch is structurally impossible.
    // (The SAME-TICK axis — both dispatches landing before this flush — is the
    // fixpass#551 ref-latch leg pinned immediately below.)
    expect(screen.queryByRole('button', { name: /Clairvoyant Combatant/ })).not.toBeInTheDocument();
  });

  // ── Same-tick double-press (fixpass#551 B4-FAMILY SELF-APPLY FLEET;
  // ShieldBash #481 / #511 / #519 / #521 idiom, REF-ONLY #548 WildCompanion
  // shape): the seam latch above is POST-FLUSH — both dispatches below land
  // BEFORE React re-renders, so the disappeared affordance cannot stand the
  // second press down. The CLA-053 merged write is near-idempotent on the
  // VALUE axis, but a double-press still re-fires the chain: a SECOND te-row
  // append, a second createSaveListener mint (a second save prompt — the
  // save-lane twist: two prompts double-resolve the save axis), a second
  // merged write, and a duplicate ability_use row. Raw-dispatchEvent shape
  // (#511/#521 mutant-discriminating): the ref latch is the only guard in the
  // window — WITHOUT it every census below reads times(2). No committed face
  // survives to pin: setStep('result') batches the info face away BEFORE the
  // first await (null interim render), so the ref is the whole defense.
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

    // Campaign lane: exactly ONE targetEffects write (no duplicate te-row append).
    expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(runtime.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [exactTargetEffect], CAMPAIGN);

    // Player lane: ONE merged write (§39).
    const [playerName, payload, campaign] = runtime.setRuntimeObject.mock.calls[0];
    expect(playerName).toBe(PLAYER);
    expect(campaign).toBe(CAMPAIGN);
    expect(payload.clairvoyantCombatantUses).toBe(2); // currentUses 1 + 1, stamped once

    // Prompt + log: ONE mint (the save-lane twist — a second prompt would
    // double-resolve the save axis), ONE exact ability_use row.
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(
      CAMPAIGN,
      exactAbilityUseEntry(FEATURE, TARGET, 'Wisdom', 13, createSaveListener.mock.results[0].value.promptId),
    );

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

  // ── Pact Magic expenditure: exact slot decrement + ordered log pair ──

  it.each([
    { label: 'runtime store slot', runtimeSlots: 3, spellAbilities: undefined, expected: 2 },
    { label: 'playerStats.spellAbilities fallback', runtimeSlots: null, spellAbilities: { spell_slots_level_2: 4 }, expected: 3 },
  ])('Pact Magic expenditure ($label): decrements spell_slots_level_2 to $expected, consumes no use, logs pact + ability_use in order', async (t) => {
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
    // key-set pin below proves it), so the old "restore a use" claim was false
    // — flipped with the fix (fixpass#324, #322/PP92 twin), exact log bytes.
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

  // ── fixpass#859 cross-fence finding B5-12 — FENCE-B TWIN (mirrors the
  // HurlThroughHellModal-branches.test.jsx corrupt-cell refusal face :488-515
  // + the no-cell/no-stats floor :463-478): the old unguarded read wrote
  // NaN−1 (corrupt cell) or −1 (empty bucket) into the CLA-053 merged write.
  // readPactSlotSpend pre-validates BEFORE any write AND before the committed
  // latch: the corrupt face refuses with a loud console and the info screen
  // stays intact (Cancel works — the fixpass#456 defect-3 trapped-user law);
  // the absent face keeps the rules-true default, floored at 0. Finiteness,
  // not typeof. ──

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
    consoleSpy.mockRestore();
  });

  it('pact arm with no cell AND no stats floors the decrement at 0 — the negative-count write is closed (fence-B twin floor)', async () => {
    // afterEach default: getRuntimeValue → null everywhere; playerStats has
    // no spellAbilities — the same no-cell/no-stats face as the
    // HurlThroughHell floor test (HurlThroughHellModal-branches.test.jsx:463).
    renderModal({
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
    const payload = runtime.setRuntimeObject.mock.calls[0][1];
    // The old unguarded expression wrote -1 here; Math.max(0, …) inside the
    // helper keeps the counter in its honest domain (>= 0).
    expect(payload.spell_slots_level_2).toBe(0);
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
    expect(addSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
    consoleSpy.mockRestore();
    addSpy.mockRestore();
  });

  // ── save-result listener lifecycle: armed once, promptId-gated, detaches ──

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

    // Duplicate dispatch after detach → inert.
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId, roll: 5, total: 12, success: false },
    }));
    await act(async () => {});
    expect(addEntry.mock.calls.filter(([, e]) => e.type === 'save_result')).toHaveLength(1);

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  // ── fixpass#456 face 4: unmount drain (StepsOfTheFeyTauntModal fix#145
  //    ledger idiom, DivineSparkModal #449 F4 template) — a modal that dies
  //    with the prompt still pending must not leave its listeners live on
  //    window: a late save-result then wrote the log + store from a dead
  //    closure (the filed post-close store-write claim). ──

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

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});
