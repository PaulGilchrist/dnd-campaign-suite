// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * ClairvoyantCombatantModal — EXPIRATION lane (armed-clock queue: byte shape,
 * round anchor, trim clauses, failure survival, cancel key-omission).
 *
 * Ownership map (siblings — do not duplicate here):
 * - .test.jsx          — info-screen text, custom action name, Cancel → onClose, mount purity
 * - .confirm.jsx       — button gating, empty-store dispatch census (exact te write + ONE
 *                        merged write; the queue there is pinned only as key-set + length-1 —
 *                        depth/shape deferred TO this lane), createSaveListener args,
 *                        ability_use payload, listener lifecycle, Pact Magic, addEntry rejection
 * - .edgeCases.jsx     — FULL LIFECYCLE on populated live stores (arm preserves foreign
 *                        entries in all three channels; success strips exactly this grant
 *                        while the unrelated Blessing clock survives) + the truthy
 *                        non-array ARM-guards. Its queue seed carries no
 *                        remove_target_effect row, so the trim-filter SURVIVAL clauses are
 *                        never exercised there — those live here.
 * - .result.jsx        — result-screen UI, Done/overlay clicks, save_result log content
 * - .save-dismissed.jsx — dismissed un-strand, mismatch guard, trailing-dismiss inertness
 *
 * This lane owns ONLY the expiration queue:
 * - the armed entry's exact byte shape (expiryRounds=10 — the 1_minute duration
 *   converted to ROUNDS per §5; appliedRound is a snapshot of getCurrentCombatRound,
 *   i.e. a round counter matured at initiative seams, never wall-clock — no-timers
 *   architecture; anchorless per §38; the ordered removal-effects trio; and the
 *   sweep-class marker INLINE on the same 10-round count — owner ruling D5
 *   2026-11-29, sweepClassForRounds(10) ⇒ 'combat'; drain seams are asserted by the
 *   REAL queue consumer in src/services/rules/effects/parkedSitesG3DrainMatrix.test.js);
 * - the success-cancel trim filter's clauses (en.target + effectKey + source +
 *   ef.target — foreign-source, foreign-target, other-creature clocks survive);
 * - save-failure leaves the armed clock in place untouched;
 * - the merged-write clock presence contract: the key rides the arm write and the
 *   success-cancel write when the queue is an array; it is never fabricated when
 *   it is not.
 *
 * Unmocked real modules: writeTargetEffectsBucket (canonical te write seam — its
 * store outlets are the mocked useRuntimeState) and useOverlayEntranceFocus
 * (React-only, unmocked family-wide).
 *
 * Defect disposition:
 * - ClairvoyantCombatantModal.jsx queue filter — CLOSED (lane G10, owner ruling
 *   2026-11-30, G3c): the success-cancel filter previously keyed on en.target +
 *   effectKey + source and IGNORED the removal-effect's own target, over-trimming
 *   a cla clock armed against a DIFFERENT target (same en.target/source). The
 *   filter now carries the fourth clause `ef.target === targetName`, matching the
 *   SIBLING te filter and buff filter, which always honored target. The behavior
 *   test below was flipped from over-trim-current-behavior to the fixed contract:
 *   foreign-target clocks survive.
 *
 * Trim history:
 * - 2026-12-13: the arm-shape it.each [1,7] consolidated to one case (a non-default
 *   round alone proves the appliedRound snapshot); same-object toBe identity pins
 *   dropped in favor of the deep array toEqual assertions.
 * - 2026-12-25: the armed-entry fixture's `until` pinned as the LITERAL 'combat'
 *   instead of re-deriving via sweepClassForRounds(10) — a fixture computed by the
 *   same pure function the component calls moves with a ladder bug and proves
 *   nothing; the redundant standalone until assertion folded into the whole-array
 *   toEqual. Stale component line-cites dropped. No additions: every other face is
 *   owned elsewhere (arm-append onto a populated queue + truthy non-array AT ARM
 *   are .edgeCases'; the truthy non-array face AT CANCEL is the same ternary
 *   branch as the null one below — no extra discriminating power). 5 tests stand,
 *   each pinning a distinct seam.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// Unique promptId per mint + captured-listener direct dispatch: since fixpass#456
// the component DRAINS its window listeners on unmount (ledger idiom — pinned in
// the .confirm lane), so leaked-listener hijack has no surface either way; the
// idiom stays as belt-and-braces — every dispatch binds to THIS test's own
// promptId and listener identity, never via window.dispatchEvent.
let promptCounter = 0;

// ── Mocked modules (keys = exactly what the component imports from the mocked
// modules; phantoms getCombatSummary/loadCombatSummary/clearRuntimeState purged
// 2026-11-27) ──

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn(() => ({ promptId: `cla-exp-prompt-${++promptCounter}` })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
  KEY: 'pendingExpirations', // matches disk: barrel re-export of turnStartEffects.js const KEY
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

// Byte-exact armed queue entry (expirationQueue addExpiration shape folded into
// the merged write). expiryRounds=10 is the §5 minutes→rounds conversion — the
// NO-TIMERS architecture: the clock is a round counter matured at initiative
// seams, never a setTimeout/wall-clock deadline, and the entry carries no
// Date.now() stamp. appliedRound snapshots whatever getCurrentCombatRound
// reports at arm time.
function exactArmedEntry(round) {
  return {
    target: PLAYER,
    effects: [
      { type: 'remove_target_effect', effectKey: 'clairvoyant_combatant', source: FEATURE, target: TARGET },
      { type: 'remove_active_buff', buffName: FEATURE },
      { type: 'clear_runtime_value', creatureName: PLAYER, key: 'clairvoyantCombatantTarget' },
    ],
    appliedRound: round,
    expiryRounds: 10,
    expireOnCreatureName: null,
    // Owner ruling D5 (2026-11-29): the 10-round boundary — exactly 1 minute —
    // sweeps at the 'combat' class (sweepClassForRounds(10) ⇒ 'combat'). Pinned
    // as the LITERAL, not re-derived: a fixture computed by the same pure
    // function the component calls would move with a ladder bug and prove
    // nothing; the literal discriminates it.
    until: 'combat',
  };
}

// Trim-filter seeds exercising each clause of the success-cancel filter. The
// filter keeps an entry when en.target ≠ playerName, or no removal-effect row
// matches effectKey+source+ef.target. Foreign SOURCE survives; the
// OTHER-CREATURE clock survives via the en.target clause; the foreign-TARGET
// cla clock survives via the ef.target clause (G3c fix, owner ruling
// 2026-11-30 — previously over-trimmed, flag CLOSED in the header).
const foreignSourceClock = {
  target: PLAYER,
  effects: [
    { type: 'remove_target_effect', effectKey: 'clairvoyant_combatant', source: 'Hex Curse', target: TARGET },
    { type: 'remove_active_buff', buffName: 'Hex Curse' },
  ],
  appliedRound: 3,
  expiryRounds: 10,
  expireOnCreatureName: null,
};
const foreignTargetClock = {
  target: PLAYER,
  effects: [{ type: 'remove_target_effect', effectKey: 'clairvoyant_combatant', source: FEATURE, target: 'Ogre2' }],
  appliedRound: 3,
  expiryRounds: 10,
  expireOnCreatureName: null,
};
const otherCreatureClock = {
  target: 'Ranger2',
  effects: [{ type: 'remove_target_effect', effectKey: 'clairvoyant_combatant', source: FEATURE, target: TARGET }],
  appliedRound: 3,
  expiryRounds: 10,
  expireOnCreatureName: null,
};

// House rule: mockReset (not clearAllMocks — it keeps mockResolvedValue/impl), then re-arm
// the default implementations the component needs to function.
afterEach(() => {
  vi.restoreAllMocks();
  createSaveListener.mockReset().mockImplementation(() => ({
    promptId: `cla-exp-prompt-${++promptCounter}`,
  }));
  getCurrentCombatRound.mockReset().mockReturnValue(1);
  runtime.getRuntimeValue.mockReset().mockReturnValue(null);
  runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
  runtime.setRuntimeObject.mockReset();
});

// Live player stores (anti-vacuous): arm appends, cancel trims — the filter must run
// against what arm actually wrote. Captured listener dispatched directly, never via
// window.dispatchEvent, so leaked listeners from other lanes can't fire into these writes.
function liveStores({ queue = [], buffs = [] } = {}) {
  runtime.getRuntimeValue.mockImplementation((key, prop) => {
    if (key === 'campaign' && prop === 'targetEffects') return [];
    if (key === PLAYER && prop === KEY) return queue;
    if (key === PLAYER && prop === 'activeBuffs') return buffs;
    return null;
  });
  runtime.setRuntimeObject.mockImplementation((player, obj) => {
    if (player !== PLAYER) return;
    if (Array.isArray(obj[KEY])) queue = obj[KEY];
    if (Array.isArray(obj.activeBuffs)) buffs = obj.activeBuffs;
  });
  return {
    get queue() { return queue; },
    get buffs() { return buffs; },
  };
}

async function arm(props = {}) {
  render(<ClairvoyantCombatantModal {...makeProps(props)} />);
  const addSpy = vi.spyOn(window, 'addEventListener');
  fireEvent.click(screen.getByRole('button', { name: /Clairvoyant Combatant/ }));
  await waitFor(() => {
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
  });
  const [, listener] = addSpy.mock.calls.filter(([type]) => type === 'save-result')[0];
  const promptId = createSaveListener.mock.results[0].value.promptId;
  const detail = (success, roll, total) => listener(new CustomEvent('save-result', {
    detail: { promptId, roll, total, success },
  }));
  return {
    dispatchSuccess: () => detail(true, 10, 15),
    dispatchFailure: () => detail(false, 5, 12),
  };
}

// ── Expiration lane ──

describe('ClairvoyantCombatantModal - expiration clock queue', () => {
  // ── Arm: exact queue entry byte shape, anchored to the combat round counter ──

  it('arms exactly ONE queue entry with the exact byte shape, appliedRound anchored to the live round', async () => {
    // Non-default round (7, not the mocked default 1): proves appliedRound is a snapshot of
    // getCurrentCombatRound — a hardcoded or wall-clock value would not equal 7.
    getCurrentCombatRound.mockReturnValue(7);
    await arm();

    // Round anchor: the seam counter, called exactly once with this campaign —
    // a wall-clock timestamp (Date.now()) would not equal the mocked round.
    expect(getCurrentCombatRound).toHaveBeenCalledTimes(1);
    expect(getCurrentCombatRound).toHaveBeenCalledWith(CAMPAIGN);

    const [playerName, payload, campaign] = runtime.setRuntimeObject.mock.calls[0];
    expect(playerName).toBe(PLAYER);
    expect(campaign).toBe(CAMPAIGN);
    // Exact depth AND shape — ordered removal-effects trio, 1_minute→10-round
    // conversion (§5), anchorless (§38), numeric appliedRound = the live round,
    // until:'combat' (the 10-round boundary — exactly 1 minute — lane G3 D5).
    // toEqual on the whole array pins all of it.
    expect(payload[KEY]).toEqual([exactArmedEntry(7)]);
  });

  // ── Save-success: exact removal against the live store ──

  it('save-success trims the armed clock to exactly empty and writes target/buffs null-out in ONE merged write', async () => {
    const stores = liveStores();
    const { dispatchSuccess } = await arm();
    expect(stores.queue).toHaveLength(1); // armed, live

    dispatchSuccess();
    await screen.findByText(/succeeded on Wisdom save/);

    // Exactly two player writes: arm + cancel — no stray queue writes.
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(2);
    const [playerName, cancelPayload, campaign] = runtime.setRuntimeObject.mock.calls[1];
    expect(playerName).toBe(PLAYER);
    expect(campaign).toBe(CAMPAIGN);
    // Exact cancel payload: full key set, every value exact.
    expect(cancelPayload).toEqual({
      clairvoyantCombatantTarget: null,
      activeBuffs: [],
      [KEY]: [],
    });
    // Live store agrees — the entry removed is the one arm actually appended.
    expect(stores.queue).toEqual([]);
    expect(stores.buffs).toEqual([]);
  });

  it('save-success queue trim keys on en.target+effectKey+source+ef.target — foreign-source, foreign-target, and other-creature clocks all survive', async () => {
    // Live queue seeded with three clocks predating this arm. The cancel filter
    // must keep the foreign-SOURCE clock (no matching effectKey+source row), the
    // OTHER-CREATURE clock (en.target ≠ player), and — G3c (lane G10, owner
    // ruling 2026-11-30) — the foreign-TARGET cla clock: the filter consults the
    // removal-effect's own target (ef.target === targetName), so only THIS
    // activation's own-target clock is trimmed. Contrast CLOSED: the te filter
    // and buff filter always honored target (edgeCases lane).
    const stores = liveStores({ queue: [foreignSourceClock, foreignTargetClock, otherCreatureClock] });
    const { dispatchSuccess } = await arm();

    // Arm appended its clock after all three seeds, foreign entries kept in order.
    const armedQueue = runtime.setRuntimeObject.mock.calls[0][1][KEY];
    expect(armedQueue).toHaveLength(4);
    expect(armedQueue.slice(0, 3)).toEqual([foreignSourceClock, foreignTargetClock, otherCreatureClock]);

    dispatchSuccess();
    await screen.findByText(/succeeded on Wisdom save/);

    const cancelQueue = runtime.setRuntimeObject.mock.calls[1][1][KEY];
    // Exactly the three seeds survive, in order — the trimmed entry is the armed
    // own-target clock and nothing else. Clause map: seed[0] survives via the
    // source clause, seed[1] via the ef.target clause (G3c), seed[2] via the
    // en.target clause.
    expect(cancelQueue).toEqual([foreignSourceClock, foreignTargetClock, otherCreatureClock]);
    expect(stores.queue).toEqual([foreignSourceClock, foreignTargetClock, otherCreatureClock]);
  });

  // ── Save-failure: the armed clock survives ──

  it('save-failure leaves the armed clock untouched: no second player write, queue depth stays 1, entry not rewritten', async () => {
    const stores = liveStores();
    const { dispatchFailure } = await arm();
    const armedEntry = stores.queue[0];

    dispatchFailure();
    await screen.findByText(/failed Wisdom save/);

    // Arm was the ONLY player-store write — the clock stays armed for the full
    // 10-round duration; nothing on the failure path may trim the queue.
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(stores.queue).toEqual([armedEntry]); // content unchanged, not rewritten
    expect(stores.buffs).toHaveLength(1); // buff badge also survives
  });

  // ── Merged-write clock presence contract ──

  it('success cancel never fabricates a pendingExpirations key when the stored queue is not an array', async () => {
    // Queue unreadable (null) at cancel time: the §39 merged write must OMIT the key
    // rather than overwrite the server-side queue with a fabricated [].
    const stores = liveStores();
    const { dispatchSuccess } = await arm();
    expect(stores.queue).toHaveLength(1); // arm appended its clock per the append contract

    runtime.getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'campaign' && prop === 'targetEffects') return [];
      if (key === PLAYER && prop === 'activeBuffs') return [];
      return null; // queue gone at cancel time
    });

    dispatchSuccess();
    await screen.findByText(/succeeded on Wisdom save/);

    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(2);
    const cancelPayload = runtime.setRuntimeObject.mock.calls[1][1];
    expect(Object.keys(cancelPayload).sort()).toEqual(['activeBuffs', 'clairvoyantCombatantTarget']);
    expect(cancelPayload).not.toHaveProperty(KEY);
    expect(cancelPayload.clairvoyantCombatantTarget).toBeNull();
    expect(cancelPayload.activeBuffs).toEqual([]);
  });
});
