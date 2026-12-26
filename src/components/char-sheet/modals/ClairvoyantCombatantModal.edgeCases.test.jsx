// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * ClairvoyantCombatantModal — EDGE CASES lane (NON-EMPTY / malformed stores only).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .test.jsx          — info-screen text (incl. pact-variant copy), custom action name,
 *                        Cancel → onClose, mount purity (zero service calls, no listener armed)
 * - .confirm.jsx       — button gating it.each, the EMPTY-store dispatch census (exact te +
 *                        ONE merged write, exact key sets), confirm-latch, createSaveListener
 *                        args, ability_use payload, listener lifecycle (foreign promptId +
 *                        detach), Pact Magic, addEntry rejection
 * - .expiration.jsx    — armed-entry byte shape (rounds=10, anchorless, ordered trio,
 *                        until:'combat'), queue trim CLAUSES (foreign-source / foreign-target /
 *                        other-creature clocks), save-failure clock survival, null-queue-at-cancel
 *                        key omission
 * - .result.jsx        — result-screen UI copy, Done/overlay clicks, save_result log content
 * - .save-dismissed.jsx — dismissed un-strand, mismatch guard, trailing-dismiss inertness
 *
 * This lane owns TWO store-content faces:
 * 1. FULL LIFECYCLE on populated LIVE stores: arm preserves foreign entries in all three
 *    written channels (campaign targetEffects, player activeBuffs, player expiration queue)
 *    with exactly ONE write per channel, then save-success strips EXACTLY this grant —
 *    triple-specific te filter, effect+target buff filter, own-target clock trim — while
 *    foreign neighbors survive (foreign-source/foreign-target te rows, same-effect
 *    foreign-target and foreign-effect buffs, the unrelated Blessing clock). The live-store
 *    mirror makes the success filters anti-vacuous: they run against what arm actually wrote,
 *    not backfilled fixtures. Arm pins the grant clock by minimal marker only
 *    (target/expiryRounds); the byte-shape census lives in .expiration.
 * 2. TRUTHY NON-ARRAY store guards at arm: a junk string in activeBuffs (jsx:103) or the
 *    expiration queue (jsx:74) is REPLACED by this grant alone, never string-spread into
 *    scattered characters. (The NULL-queue-at-cancel face is .expiration's — different seam,
 *    key-omission contract.)
 *
 * Unmocked real modules: writeTargetEffectsBucket (canonical te write seam — its store
 * outlets setRuntimeValue/deleteRuntimeKey are the mocked useRuntimeState; the bucket's own
 * contract lives in targetEffectsBucket.test.js) and sweepClassForRounds (pure durationLadder
 * leaf). useOverlayEntranceFocus is React-only, unmocked family-wide.
 *
 * Defect dispositions (family context; NOT laundered here):
 * - handleConfirm (:66) and handleSaveResult (:187) await write paths with no try/catch —
 *   a rejection there parks the modal rendering null with no retry/close. No test in this
 *   lane pins those outlets; inventing a null-render pin would lock the defect in.
 * - Window listeners (:221-222) are never removed on unmount — mitigation adopted
 *   family-wide: unique promptId per mint + captured-listener direct dispatch, NEVER
 *   window.dispatchEvent, so leaked listeners from any test can never fire into these
 *   assertions. Pinning the leak itself is deferred until the component gains a cleanup effect.
 * - The unusable info screen has no Cancel escape (jsx:257-263) — .test lane owns the honest
 *   absence pin; this lane never renders that screen (all fixtures use usable props).
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// ── Mocked modules (keys = exactly what the component + the unmocked write seam import) ──

// Unique promptId per mint: the component never removes listeners on unmount, so leaked
// listeners from earlier tests can never hijack anything in this lane.
let promptCounter = 0;

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn(() => ({ promptId: `cla-edge-prompt-${++promptCounter}` })),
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
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  setRuntimeObject: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';
import { getCurrentCombatRound } from '../../../services/encounters/combatData.js';
import { KEY } from '../../../services/rules/effects/expirations.js';

// ── Fixtures ──

const PLAYER = 'Paladin1';
const TARGET = 'Goblin1';
const CAMPAIGN = 'test-campaign';
const FEATURE = 'Clairvoyant Combatant';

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

// Exact shapes the component commits at arm (write contract mirrors .confirm lane).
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
const exactBuff = {
  name: FEATURE,
  effect: 'clairvoyant_combatant',
  duration: '1_minute',
  target: TARGET,
};

// Foreign neighbors this lane must see survive every write.
const foreignSourceEffect = { target: TARGET, source: 'Aura of Fear', effect: 'clairvoyant_combatant' };
const foreignTargetEffect = { target: 'Ogre2', source: FEATURE, effect: 'clairvoyant_combatant' };
const blessBuff = { name: 'Blessing', effect: 'blessing', target: TARGET };
const staleClaBuffOgre = { name: FEATURE, effect: 'clairvoyant_combatant', duration: '1_minute', target: 'Ogre2' };
const blessClock = {
  target: PLAYER,
  effects: [{ type: 'remove_active_buff', buffName: 'Blessing' }],
  appliedRound: 1,
  expiryRounds: 5,
  expireOnCreatureName: null,
};

// House rule: mockReset (not clearAllMocks — it keeps mockResolvedValue/impl), then re-baseline
// the default implementations the component needs to function.
afterEach(() => {
  vi.restoreAllMocks();
  createSaveListener.mockReset().mockImplementation(() => ({
    promptId: `cla-edge-prompt-${++promptCounter}`,
  }));
  getCurrentCombatRound.mockReset().mockReturnValue(1);
  runtime.getRuntimeValue.mockReset().mockReturnValue(null);
  runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
  runtime.setRuntimeObject.mockReset();
});

// Live-store harness (anti-vacuous): all three written channels readable AND writable —
// arm appends, success trims, and the success filters must run against what arm actually
// wrote, not a backfilled fixture.
function liveStores({ targetEffects = [], activeBuffs = [], pendingExpirations = [] } = {}) {
  const stores = { targetEffects, activeBuffs, pendingExpirations };
  runtime.getRuntimeValue.mockImplementation((key, prop) => {
    if (key === 'campaign' && prop === 'targetEffects') return stores.targetEffects;
    if (key === PLAYER && prop === 'activeBuffs') return stores.activeBuffs;
    if (key === PLAYER && prop === KEY) return stores.pendingExpirations;
    return null;
  });
  runtime.setRuntimeValue.mockImplementation((key, prop, value) => {
    if (key === 'campaign' && prop === 'targetEffects') stores.targetEffects = value;
    return Promise.resolve();
  });
  runtime.setRuntimeObject.mockImplementation((player, obj) => {
    if (player !== PLAYER) return;
    if (Array.isArray(obj.activeBuffs)) stores.activeBuffs = obj.activeBuffs;
    if (Array.isArray(obj[KEY])) stores.pendingExpirations = obj[KEY];
  });
  return stores;
}

// Render with the given store fake, click confirm, wait for the save-result listener to be
// armed (no timers), and hand back a dispatcher bound to THIS test's captured listener +
// promptId — never window.dispatchEvent, so leaked listeners can't fire into assertions.
async function arm() {
  render(<ClairvoyantCombatantModal {...makeProps()} />);
  const addSpy = vi.spyOn(window, 'addEventListener');
  fireEvent.click(screen.getByRole('button', { name: /Clairvoyant Combatant/ }));
  await waitFor(() => {
    expect(addSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
  });
  const [, listener] = addSpy.mock.calls.filter(([type]) => type === 'save-result')[0];
  const promptId = createSaveListener.mock.results[0].value.promptId;
  return {
    dispatchSuccess: () => listener(new CustomEvent('save-result', {
      detail: { promptId, roll: 10, total: 15, success: true },
    })),
  };
}

// ── Edge cases ──

describe('ClairvoyantCombatantModal - edge cases', () => {
  it('populated live stores: arm preserves foreign entries and appends the grant once per channel; save-success strips exactly this grant while foreign neighbors survive', async () => {
    const stores = liveStores({
      targetEffects: [foreignSourceEffect, foreignTargetEffect],
      activeBuffs: [staleClaBuffOgre, blessBuff],
      pendingExpirations: [blessClock],
    });

    const { dispatchSuccess } = await arm();

    // ── Arm: exactly ONE write per channel; foreign rows preserved ahead of this grant.
    // (The listener-attach gate already proves the arm writes committed — no extra waitFor.)
    expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(runtime.setRuntimeValue.mock.calls[0]).toEqual([
      'campaign',
      'targetEffects',
      [foreignSourceEffect, foreignTargetEffect, exactTargetEffect],
      CAMPAIGN,
    ]);
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    const [playerName, armPayload, campaign] = runtime.setRuntimeObject.mock.calls[0];
    expect(playerName).toBe(PLAYER);
    expect(campaign).toBe(CAMPAIGN);
    expect(armPayload.activeBuffs).toEqual([staleClaBuffOgre, blessBuff, exactBuff]);
    const armedQueue = armPayload[KEY];
    expect(armedQueue).toHaveLength(2);
    expect(armedQueue[0]).toEqual(blessClock); // unrelated clock kept in place...
    // ...cla clock appended after it (minimal marker only — byte-shape census lives in .expiration).
    expect(armedQueue[1]).toEqual(expect.objectContaining({ target: PLAYER, expiryRounds: 10 }));
    // Live stores mirror the arm writes — the success filters run against these.
    expect(stores.targetEffects).toHaveLength(3);
    expect(stores.activeBuffs).toHaveLength(3);

    // ── Save-success: strip EXACTLY this grant from all three channels ──
    dispatchSuccess();
    await screen.findByText(/Goblin1 succeeded on Wisdom save/);

    // te: exactly arm + success writes, no strays; the success trims ONLY the exact
    // target+source+effect triple — foreign-source and foreign-target survive.
    expect(runtime.setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(runtime.setRuntimeValue.mock.calls[1]).toEqual([
      'campaign',
      'targetEffects',
      [foreignSourceEffect, foreignTargetEffect],
      CAMPAIGN,
    ]);
    expect(stores.targetEffects).toEqual([foreignSourceEffect, foreignTargetEffect]);

    // buffs + queue + target ride the second merged write: this run's buff (effect+target
    // match) removed; same-effect foreign-target and foreign-effect buffs survive; Blessing's
    // clock rides untouched; the active target is cleared.
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(2);
    const successPayload = runtime.setRuntimeObject.mock.calls[1][1];
    expect(successPayload.clairvoyantCombatantTarget).toBe(null);
    expect(successPayload.activeBuffs).toEqual([staleClaBuffOgre, blessBuff]);
    expect(successPayload[KEY]).toEqual([blessClock]);
    expect(stores.activeBuffs).toEqual([staleClaBuffOgre, blessBuff]);
    expect(stores.pendingExpirations).toEqual([blessClock]);
  });

  // Truthy non-array guard faces (jsx:74 queue / jsx:103 buffs). Without the guards,
  // [...'CORRUPT', grant] would scatter one store entry per character. The malformed
  // channel is REPLACED by this grant alone; the live store ends up holding the array.
  it.each([
    { label: 'activeBuffs', prop: 'activeBuffs', expected: [exactBuff] },
    { label: 'pendingExpirations', prop: KEY, expected: [expect.objectContaining({ target: PLAYER, expiryRounds: 10 })] },
  ])('truthy non-array $prop store is replaced by this grant alone — never string-spread', async ({ prop, expected }) => {
    let store = 'CORRUPT';
    runtime.getRuntimeValue.mockImplementation((key, name) => {
      if (key === PLAYER && name === prop) return store;
      return null; // other channels absent — arm fabricates from them per the append contract
    });
    runtime.setRuntimeObject.mockImplementation((player, obj) => {
      if (player === PLAYER && Array.isArray(obj[prop])) store = obj[prop];
    });

    await arm();

    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(runtime.setRuntimeObject.mock.calls[0][1][prop]).toEqual(expected);
    expect(store).toEqual(expected); // array, not characters — the guard replaced the junk
  });
});
