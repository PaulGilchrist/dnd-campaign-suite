// @maintained-by-ai 2026-12-13
/**
 * ClairvoyantCombatantModal — EXPIRATION lane (clock queue depth + round-seam semantics).
 * 5 tests (2026-12-13 pass: the arm-shape it.each [1,7] consolidated to one case — a
 * non-default round (7) alone proves appliedRound snapshots the live round counter, so
 * the round-1 variant added no discriminating confidence; also dropped same-object
 * toBe identity pins in favor of the deep array toEqual assertions beside them).
 *
 * Ownership map (siblings, do not duplicate here):
 * - .test.jsx        — info-screen text (incl. pact-variant copy), custom action name, Cancel → onClose,
 *                      mount purity
 * - .confirm.jsx     — 9 tests (re-verified 2026-11-27): button gating, exact te write + ONE merged write
 *                      on EMPTY stores; there the clock queue presence is pinned only as key-set +
 *                      length-1 — depth/shape deferred TO this lane. Also createSaveListener args,
 *                      ability_use payload, listener lifecycle, Pact Magic, addEntry rejection
 * - .edgeCases.jsx   — 3 runs (1 it + 2-case it.each; 2026-12-13): FULL LIFECYCLE on populated live stores (arm
 *                      preserves foreign entries in all three channels; success strips exactly
 *                      this grant while the unrelated Blessing clock survives) + the TRUTHY
 *                      NON-ARRAY arm-guard faces (activeBuffs jsx:103, queue jsx:74). Queue
 *                      entries sharing this feature's effectKey+source clause are NOT seeded
 *                      there — the trim-filter clauses live here.
 * - .result.jsx      — result-screen UI, Done/overlay clicks, save_result log content
 * This lane owns ONLY the expiration queue: exact armed-entry byte shape (expiryRounds=10 — the 1_minute
 * duration converted to ROUNDS per §5; appliedRound is a snapshot of getCurrentCombatRound, i.e. a round
 * counter matured at initiative seams, never wall-clock — no-timers architecture; anchorless per §38; the
 * ordered removal-effects trio; lane G3 owner ruling D5 2026-11-29 — the armed entry also carries the
 * sweep-class marker INLINE, derived on the same 10-round count via the PURE durationLadder leaf
 * (sweepClassForRounds(10) ⇒ 'combat'); drain seams are asserted by the REAL queue consumer in
 * src/services/rules/effects/parkedSitesG3DrainMatrix.test.js — 'combat' drains AT the newCombat seam,
 * it does not survive it), the clock-queue presence contract of the merged writes (the key rides the
 * arm write and the success-cancel write when the queue is an array; it is never fabricated when it is
 * not), and exact removal behavior: save-success trims ONLY this feature's en.target+effectKey+source
 * AND removal-effect-target (ef.target) queue entries, save-failure leaves the armed clock in place
 * untouched.
 *
 * Defect disposition:
 * - ClairvoyantCombatantModal.jsx queue filter — CLOSED (lane G10, owner ruling 2026-11-30, G3c):
 *   the success-cancel filter previously keyed on en.target + effectKey + source and IGNORED the
 *   removal-effect's own target, over-trimming a cla clock armed against a DIFFERENT target (same
 *   en.target/source). The filter now carries the fourth clause `ef.target === targetName`, matching
 *   the SIBLING te filter and buff filter, which always honored target. The behavior test below was
 *   flipped from over-trim-current-behavior to the fixed contract: foreign-target clocks survive.
 * - Stale "inline style :239" citation dropped 2026-12-13: the component contains ZERO
 *   style= attributes (grep-verified); the flag no longer exists anywhere in the source.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// Unique promptId per mint: the component never removes listeners on unmount
// (family-flagged; no cleanup effect exists), so leaked listeners from earlier
// tests can never hijack anything in this lane.
let promptCounter = 0;

// ── Mocked modules (keys = exactly what the component imports, jsx:2-7;
// phantoms getCombatSummary/loadCombatSummary/clearRuntimeState purged 2026-11-27) ──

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
import { sweepClassForRounds } from '../../../services/rules/effects/durationLadder.js';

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
    // Lane G3 D5 (2026-11-29): marker DERIVED via the canonical leaf — the
    // unmocked durationLadder import here doubles as the derivation
    // round-trip (equal to the literal 'combat' pinned below).
    until: sweepClassForRounds(10),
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
    // conversion (§5), anchorless (§38), numeric appliedRound = the live round.
    // toEqual on the whole array pins all of it.
    expect(payload[KEY]).toEqual([exactArmedEntry(7)]);
    // Literal-class pin (lane G3 D5): the 10-round boundary — exactly
    // 1 minute — must materialize as 'combat' in the armed entry.
    expect(payload[KEY][0].until).toBe('combat');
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

  it('save-failure leaves the armed clock untouched: no second player write, queue depth stays 1, same entry object', async () => {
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
