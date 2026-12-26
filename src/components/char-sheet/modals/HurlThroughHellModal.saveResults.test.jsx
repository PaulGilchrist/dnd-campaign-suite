// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * HurlThroughHellModal — save-resolution behavior lane.
 *
 * Owns the three save arms' SIDE EFFECTS as observable behavior (subset
 * assertions, robust to copy tweaks): the store writes (activeConditions +
 * targetEffects with 4-arg campaign pins), the engine call's FULL argument
 * shape (players-only `characters` filter, attackerName, no resistance
 * bypass), the roll-expression wiring, the fiend-vs-non-fiend damage routing
 * (fiend: engine never invoked), the success arm's total inertness, and the
 * EXACT addExpiration payload — never re-pin that payload elsewhere.
 *
 * Sibling lanes (do not restate here): the full addEntry ledger rows and
 * popup detail are pinned BYTE-EXACT per save arm (non-fiend fail / fiend
 * fail / success / negative modifier) in HurlThroughHellModal-branches.test
 * .jsx, together with the engine-result matrix (roll vs finalDamage vs
 * intercept vs null), store read-backs (existing conditions preserved, seeded
 * effects preserved by identity), listener lifecycle and the refusal gates;
 * result-screen copy + Done in .resultScreen.test.jsx; dismissed-arm copy in
 * .save-dismissed.test.jsx; info-screen render, close and the double-press
 * latch in HurlThroughHellModal.test.jsx.
 *
 * Negative assertions run AFTER the handler's terminal setResult has rendered
 * the result screen, so "nothing happened" claims have real teeth.
 *
 * Method (#1956 canon): handleConfirm and handleSaveResult chains are pure
 * microtasks (every awaited service returns an already-resolved promise), so
 * bounded `act(async ...)` flushes replace sleeps — ZERO timers in this file.
 * window.dispatchEvent is the correct dispatch face: the component registers
 * its own window listeners directly, not through the mocked createSaveListener.
 *
 * WRITE-side arity: setRuntimeValue is a plain vi.fn (NOT -branches' live-cells
 * mock, whose write signature swallows campaignName), so the 4-arg CAMPAIGN
 * pins below land directly. writeTargetEffectsBucket rides REAL and writes
 * through the mocked setRuntimeValue; the mock also exposes deleteRuntimeKey
 * (the bucket's drain-to-evict leg) so the module's import surface stays
 * complete. getRuntimeValue is genuinely 2-arg in the store (useRuntimeState),
 * so the source passing campaignName as a third arg is inert, not a defect.
 *
 * 2026-12-26 pass (count HELD at 3 — every test re-verified unique vs all
 * siblings): STRENGTHENED — the roll fixture is now FIXED at total 25 ≠
 * damageTotal prop 22 (the old 22==22 made the engine pin vacuous against a
 * prop-over-roll refactor); the resolution-phase store pins are EXACT
 * single-element arrays (arrayContaining passed double-append/stray-row
 * mutants); the success-arm inertness is an arity-agnostic key census (a
 * write missing the campaign arg no longer slips through). Row byte-exactness
 * stays -branches-owned (cells read-back toStrictEqual); no pin duplicated.
 */
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HurlThroughHellModal from './HurlThroughHellModal.jsx';

// ── Mocked modules ──

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn(() => ({ promptId: 'test-prompt-id-123' })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  // Imported by the REAL writeTargetEffectsBucket (drain-to-evict leg) — the
  // mock surface must stay complete even though these tests never empty the bucket.
  deleteRuntimeKey: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
  // ASYNC contract — the component awaits the engine call, so the mock must
  // resolve. The resolved value is NOT load-bearing here: the engine-result
  // matrix (roll vs finalDamage vs intercept vs null) and the popup faces are
  // byte-pinned in -branches; this lane only asserts the CALL shape.
  applyDamageToTarget: vi.fn(() => Promise.resolve({ finalDamage: 11 })),
}));

vi.mock('../../../services/encounters/combatData.js', () => {
  // Stable object: getCombatSummary hands back the SAME summary every call, so the
  // damage-engine pin asserts against that live fixture rather than expect.any().
  const summary = {
    creatures: [
      { name: 'Goblin1', type: 'npc' },
      { name: 'Orc Warrior', type: 'npc', monsterType: 'fiend' },
      { name: 'Elf Mage', type: 'player' },
    ],
  };
  return {
    getCurrentCombatRound: vi.fn(() => 5),
    getCombatSummary: vi.fn(() => summary),
  };
});

vi.mock('../../../services/dice/diceRoller.js', () => ({
  // Rolled total FIXED at 25 ≠ damageTotal prop 22: the engine's damage pin
  // below is therefore mutant-discriminating — a prop-over-roll refactor
  // (22) fails it. (The full roll-vs-prop precedence matrix is -branches';
  // this fixture at least makes THIS lane's claim true, not vacuous.)
  rollExpression: vi.fn(() => ({ total: 25, rolls: [13, 12] })),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Re-import mocked modules (logService stays mock-only: its ledger rows are
// pinned byte-exact in -branches, so this lane asserts no addEntry calls) ──

import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as applyDamage from '../../../services/rules/combat/applyDamage.js';
import * as diceRoller from '../../../services/dice/diceRoller.js';
import * as expirations from '../../../services/rules/effects/expirations.js';

// ── Fixtures & helpers ──

const CAMPAIGN = 'test-campaign';
const PROMPT_ID = 'test-prompt-id-123';
const makeProps = (overrides = {}) => ({
  action: { name: 'Hurl Through Hell' },
  playerStats: { name: 'Throg', level: 15 },
  campaignName: CAMPAIGN,
  targetName: 'Goblin1',
  saveType: 'WIS',
  saveDc: 16,
  damageType: 'Psychic',
  damageExpression: '4d10',
  damageTotal: 22,
  currentUses: 0,
  maxUses: 3,
  pactMagicRecharge: false,
  pactSlotLevel: 0,
  pactSlotsAvailable: 0,
  onClose: vi.fn(),
  ...overrides,
});

// Bounded microtask flushes — every chain here is microtask-only (no timers).
// The pre-dispatch flush lets handleConfirm finish (writes, ability_use ledger,
// save-listener registration); the post flush drains handleSaveResult to its
// terminal removeEventListener + setResult.
const flush = () => act(async () => { await Promise.resolve(); });

const dispatchSaveResult = async (detail) => {
  await flush();
  await act(async () => {
    window.dispatchEvent(new CustomEvent('save-result', { detail }));
    await Promise.resolve();
  });
  await flush();
};

const dispatchFail = () => dispatchSaveResult({ promptId: PROMPT_ID, roll: 8, total: 10, success: false });
const dispatchSuccess = () => dispatchSaveResult({ promptId: PROMPT_ID, roll: 15, total: 17, success: true });

async function confirmThenResolve(props, dispatch) {
  render(<HurlThroughHellModal {...makeProps(props)} />);
  fireEvent.click(screen.getByRole('button', { name: /Hurl Through Hell/ }));
  await dispatch();
  // The terminal setResult rendered the result screen inside the flush above —
  // this loose terminal-state signal (copy itself owned by .resultScreen.test.jsx)
  // makes the mock assertions below terminal, not racy.
  expect(screen.getByText(/(failed|succeeded).*save/)).toBeInTheDocument();
}

beforeEach(() => {
  vi.clearAllMocks(); // keeps factory implementations — nothing needs re-arming
});

afterEach(() => {
  cleanup();
});

// ── Tests ──

describe('HurlThroughHellModal save resolution', () => {
  it('failed save (non-fiend): incapacitates with campaign-arg writes, rolls 4d10 through the engine (players-only characters), queues the exact return expiration', async () => {
    await confirmThenResolve({}, dispatchFail);

    expect(diceRoller.rollExpression).toHaveBeenCalledWith('4d10');
    // Exact-array pins: getRuntimeValue returns null here, so the bucket legs
    // are deterministic (empty seed → single append). arrayContaining would
    // pass a double-append or a stray second row.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Goblin1',
      'activeConditions',
      ['incapacitated'],
      CAMPAIGN
    );
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [
        expect.objectContaining({
          target: 'Goblin1',
          source: 'Hurl Through Hell',
          effect: 'incapacitated',
          condition: 'incapacitated',
          duration: 'until_end_of_next_turn',
          saveType: 'WIS',
          saveDc: 16,
          teleport: true,
          returnToSpace: true,
        }),
      ],
      CAMPAIGN
    );
    // Rolled damage flows through the engine against the live combat summary
    // (stable fixture — a swapped/rebuilt roster fails the pin) with the FULL
    // option shape: ONLY players in `characters`, no resistance bypass, the
    // caster named as attacker. The damage argument is the ROLLED total (25)
    // — deliberately ≠ the damageTotal prop (22), so a prop-over-roll refactor
    // fails this pin. (-branches pins the engine-result matrix and the ledger
    // rows — NOT this call shape.)
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
      combatData.getCombatSummary(CAMPAIGN),
      'Goblin1',
      25,
      ['Psychic'],
      { campaignName: CAMPAIGN, characters: [{ name: 'Elf Mage', type: 'player' }], ignoreResistance: false, attackerName: 'Throg' }
    );
    // Owned pin: the return-to-space teleport expires at the end of the
    // caster's next turn (2 rounds) with this exact full-shape payload.
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Throg',
      targetName: 'Goblin1',
      effects: [{ type: 'hurl_through_hell_return', target: 'Goblin1', source: 'Hurl Through Hell' }],
      campaignName: CAMPAIGN,
      rounds: 2,
    });
  });

  it('failed save (fiend): still incapacitated and scheduled to return with the fiend target interpolated — but the engine is never invoked', async () => {
    // 'Orc Warrior' is the monsterType:'fiend' creature in the combat summary fixture.
    await confirmThenResolve({ targetName: 'Orc Warrior' }, dispatchFail);

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Orc Warrior',
      'activeConditions',
      ['incapacitated'],
      CAMPAIGN
    );
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [
        expect.objectContaining({ target: 'Orc Warrior', effect: 'incapacitated', teleport: true, returnToSpace: true }),
      ],
      CAMPAIGN
    );
    // Fiend arm must still queue the return — target interpolated into BOTH the
    // top-level name and the effect entry (this lane owns the payload).
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Throg',
      targetName: 'Orc Warrior',
      effects: [{ type: 'hurl_through_hell_return', target: 'Orc Warrior', source: 'Hurl Through Hell' }],
      campaignName: CAMPAIGN,
      rounds: 2,
    });

    // The routing essence: a fiend takes NO damage — the engine is never invoked.
    // (-branches pins the fiend ledger rows/popup byte-exact, NOT this negative.)
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
  });

  it('successful save: fully inert — no condition/effect writes, no engine call, no expiration', async () => {
    await confirmThenResolve({}, dispatchSuccess);

    // Arity-AGNOSTIC key census: a resolution-phase write missing the campaign
    // arg (or carrying any other arity) still lands here — the exact-4-arg
    // not.toHaveBeenCalledWith form would wave it through.
    const wroteKey = (name, key) =>
      runtimeState.setRuntimeValue.mock.calls.some(([n, k]) => n === name && k === key);
    expect(wroteKey('Goblin1', 'activeConditions')).toBe(false);
    expect(wroteKey('campaign', 'targetEffects')).toBe(false);
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });
});