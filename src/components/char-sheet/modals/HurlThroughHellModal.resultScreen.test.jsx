// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * HurlThroughHellModal — result-screen lane (jsx :474-504).
 *
 * Ownership map (siblings — do not duplicate here):
 * - .test.jsx (base) — info-screen ternary arms, Cancel/Done close, confirm transition,
 *   round-latch + uses stamps.
 * - .saveResults.test.jsx — save-resolution side effects (store writes, ledger fields,
 *   popup detail, addExpiration payload).
 * - -branches.test.jsx — branch/fallback matrix, byte-exact ledgers, promptId guard,
 *   listener lifecycle, null interim stage. (Sibling headers cite lane case-counts that
 *   go stale on every trim — this file cites lanes by CONTENT, never counts.)
 * - .save-dismissed.test.jsx — the dismissed-arm copy (:480) and its Done, pinned
 *   stronger there (findByText + zero-harm ledger); never re-pinned here. The
 *   dismissed arm's escape regression (#1957) also lives there.
 * This lane owns ONLY the user-facing fail/success result copy (:482/:484) plus the
 * Done-button contract — the copy closer + Done-click were trimmed out of -branches'
 * save-arm ledger it.each (rec). It ALSO owns the fail/success arms' escaped-render
 * regression (#1957): the result body is JSX text (:497), so markup-laden
 * targetName/saveType render literally — never injected elements.
 *
 * Trim pass 2026-12-26 (audit, 3 cases → 3): re-verified against every sibling —
 * the fail/success result copy is pinned HERE only (branches :751 asserts the fail
 * copy incidentally with fixture-default props, a hardcoded template would pass
 * there), saveResults pins side effects only, save-dismissed owns the dismissed-arm
 * copy + its escape (:480 vs :482 — distinct copy-construction branches). No
 * strengthening gap found: auto-close-on-result would double the onClose count,
 * a hardcoded template is mutant-discriminated by the non-default props, and the
 * escape leg's .sp-body scoping is load-bearing (a global element census would
 * false-positive on the header's <i class="fa-solid fa-dragon"> icon).
 * Trim pass 2026-12-24 (4 cases → 3): the escape it.each's second leg ('succeeded
 * save', targetName '<img src=x>') hit the SAME :497 JSX-text render as the fail
 * leg — escape behavior is arm-independent (the description string is built once at
 * :477-485 and rendered once), and the retained fail leg marks up BOTH interpolation
 * slots (targetName + saveType) vs the dropped leg's one. The success arm's copy
 * stays pinned by the copy it.each above.
 * Trim pass 2026-11-27 (3 cases → 2): the old third arm 'failed save (fiend target)'
 * hit the SAME fail branch with only the target name differing (the result screen
 * never consults combatSummary — no fiend variant exists here; fiend routing is
 * saveResults/branches' ledger face, off-limits per the #1956 handoff). Its
 * interpolation duty now rides the fail leg: targetName 'Orc Warrior' + saveType
 * 'DEX' so a hardcoded-name/-saveType refactor of the :482 template is
 * mutant-discriminating; the success leg keeps fixture defaults. Both legs
 * cross-pin the opposite branch's byte (notCopy), falsifying a branch swap in
 * either direction.
 *
 * Split compliance (#1956 handoff): confirms with hasUse=true only (pact ledger is
 * -branches' exclusive); pins no addEntry rows, popup details or Done payloads — the
 * component calls onClose() with no arguments, so there is no payload to project.
 * window.dispatchEvent is the correct dispatch face here: the component registers its
 * own window listeners at :418-419 (not via the mocked factory); -save-dismissed
 * dispatches the same way.
 * No Date.now freeze: neither pinned outlet (copy, Done click) stamps — the stamping
 * outlets (the Date.now log rows) are verified and owned by -branches. Microtask
 * flushes only (no bare setTimeout, no sleeps — #1956 method); fresh onClose per test.
 * Mock-key audit: all 7 vi.mock modules are imported by the component and every
 * exported key is consumed (savePrompt {createSaveListener, logSaveDismissed},
 * logService {addEntry}, useRuntimeState {getRuntimeValue, setRuntimeValue},
 * applyDamage {applyDamageToTarget}, combatData {getCombatSummary,
 * getCurrentCombatRound}, diceRoller {rollExpression}, expirations {addExpiration}) —
 * no phantoms. Two component imports ride unmocked: useOverlayEntranceFocus (pure DOM
 * focus hook, jsdom-safe) and targetEffectsBucket (its writeTargetEffectsBucket legs
 * through the MOCKED useRuntimeState; the deleteRuntimeKey leg is unreachable on the
 * fail arm's append-to-empty-bucket path — same mock shape as -branches).
 */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import HurlThroughHellModal from './HurlThroughHellModal.jsx';

// ── Mocked modules (services with network/SSE side effects) ──

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn(() => ({ promptId: 'rs-prompt-1' })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => ({ finalDamage: 22 })),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 5),
  getCombatSummary: vi.fn(() => ({ creatures: [{ name: 'Goblin1', type: 'npc' }] })),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 22, rolls: [15, 7] })),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Fixtures ──

function makeProps(overrides = {}) {
  return {
    action: { name: 'Hurl Through Hell' },
    playerStats: { name: 'Throg', level: 15 },
    campaignName: 'test-campaign',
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
  };
}

// Bounded microtask flushes — handleConfirm resolves on the microtask queue only.
const flush = () => act(async () => { await Promise.resolve(); });

// Returns the render result (additive — the copy arms ignore it; the escape lane
// reads container to inspect the result body).
async function resolveSave(props, detail) {
  const renderResult = render(<HurlThroughHellModal {...props} />);
  fireEvent.click(screen.getByRole('button', { name: /Hurl Through Hell/ }));
  await flush();
  await act(async () => {
    window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'rs-prompt-1', ...detail } }));
    await Promise.resolve();
  });
  await flush();
  return renderResult;
}

// ── Tests ──

describe('HurlThroughHellModal — result screen', () => {
  it.each([
    {
      // Fail arm interpolates targetName + saveType away from the fixture defaults so
      // the :482 template is pinned, not a hardcoded byte (retired fiend-target arm's
      // duty folded in — same branch, single leg).
      arm: 'failed save',
      props: { targetName: 'Orc Warrior', saveType: 'DEX' },
      detail: { roll: 8, total: 10, success: false },
      copy: 'Orc Warrior failed DEX save — hurled through the lower planes.',
      notCopy: 'Orc Warrior succeeded on DEX save — resists the effect and is not hurled through the lower planes.',
    },
    {
      arm: 'succeeded save',
      props: {},
      detail: { roll: 15, total: 17, success: true },
      copy: 'Goblin1 succeeded on WIS save — resists the effect and is not hurled through the lower planes.',
      notCopy: 'Goblin1 failed WIS save — hurled through the lower planes.',
    },
  ])('$arm: exact result copy, Done-only actions, Done closes once', async ({ props: overrides, detail, copy, notCopy }) => {
    const props = makeProps(overrides);
    await resolveSave(props, detail);

    expect(screen.getByText(copy)).toBeInTheDocument();
    expect(screen.queryByText(notCopy)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hurl Through Hell/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  // ── Escaped-render regression (#1957): the result face renders `description`
  // as JSX text (:497) — a markup-laden targetName/saveType (GM-authored-data face)
  // must render LITERALLY, never as injected elements. The old
  // dangerouslySetInnerHTML sink parsed targetName markup as raw HTML; the info
  // screen's JSX-text pattern is the in-file anchor. Mutant-discriminating against
  // a sink regression: under the old sink getByText(full literal copy) fails (text
  // split across injected elements) AND the element census bites independently.
  // One leg only (2026-12-24 trim): escape behavior is arm-independent — same :497
  // render — and this fail leg marks up BOTH interpolation slots. The dismissed
  // arm's escape rides .save-dismissed.test.jsx.
  it('result copy escapes markup in the failed-save arm — literal text, zero element injection', async () => {
    const props = makeProps({ targetName: '<b>Bolgor</b>', saveType: '<i>WIS</i>' });
    const { container } = await resolveSave(props, { roll: 8, total: 10, success: false });

    const body = container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText('<b>Bolgor</b> failed <i>WIS</i> save — hurled through the lower planes.')).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });
});
