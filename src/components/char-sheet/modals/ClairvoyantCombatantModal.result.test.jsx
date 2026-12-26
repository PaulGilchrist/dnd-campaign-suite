// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * ClairvoyantCombatantModal — RESULT lane (result-view rendering/UI + save_result log content).
 *
 * Ownership map (siblings, do not duplicate here; counts verified against each
 * sibling's current file 2026-12-25):
 * - .test.jsx          — 8 runs: info-screen copy, note branches (incl. BOTH unusable
 *                        "no uses" faces + Cancel escape), custom/fallback feature name,
 *                        mount purity (zero service calls, no listener armed)
 * - .confirm.jsx       — 9 its / 11 runs: button gating, exact te write + ONE merged write
 *                        on EMPTY stores, createSaveListener args, ability_use payload,
 *                        listener lifecycle (foreign promptId ignore + detach on same
 *                        identity + unmount drain), Pact Magic, addEntry rejection
 * - .edgeCases.jsx     — 3 runs: FULL LIFECYCLE on populated live stores (arm preserves
 *                        foreign entries in all three channels; save-success strips exactly
 *                        this grant) + truthy non-array arm-guards
 * - .expiration.jsx    — 5 tests: armed-clock byte shape (rounds=10, anchorless, ordered
 *                        trio, until:'combat'), cancel-to-empty restored-list filtering,
 *                        foreign-source/foreign-target/other-creature trim clauses,
 *                        save-failure clock survival, null-queue-at-cancel key omission
 * - .save-dismissed.jsx — 4 tests: dismissed un-strand (dismissed result view + working
 *                        Done + save_dismissed row + grant revoke), promptId mismatch
 *                        guard, trailing-dismiss inertness, and the dismissed arm's
 *                        custom-name + escaped-render regressions consolidated onto ONE
 *                        copy line (#4713 pass); never save_result content
 * This lane owns ONLY the result screen: exact full-line result copy per branch, the exact
 * save_result log payload (confirm lane pins lifecycle COUNT only, never content), the
 * close contract — overlay/modal clicks inert, Done closes exactly once, result action set
 * is Done alone (Cancel absence pinned via query) — plus the fail/success arms'
 * escaped-render regression (fixpass#31 injection-audit twin of #1957): the result body is
 * JSX text, so markup-laden targetName/saveType render literally — never injected elements.
 * The dismissed arm's escape rides .save-dismissed.jsx (sibling #1957 split — its header
 * delegates the fail/success arms' escape coverage HERE; that claim holds, this lane
 * keeps it).
 *
 * Unmocked real modules (family convention): writeTargetEffectsBucket (canonical te write
 * seam — its store outlets setRuntimeValue/deleteRuntimeKey are the mocked useRuntimeState),
 * sweepClassForRounds (pure durationLadder leaf; queue shape is .expiration's anyway), and
 * useOverlayEntranceFocus (React-only, unmocked family-wide). Component imports jsx:2-9.
 *
 * Leak mitigation (family doctrine, honestly re-justified 2026-12-25): the component arms
 * window listeners at :342/:344 and DOES drain them on unmount (fixpass#456 ledger effect
 * :49-53 — older sibling headers' "never removed on unmount" claim is stale). This lane
 * keeps the family belt-and-braces idiom anyway: a unique promptId per test and dispatch
 * through the CAPTURED listener directly — NEVER window.dispatchEvent — so no leaked or
 * cross-test listener can ever fire into these assertions.
 *
 * Trim history:
 * - 2026-11-27 pass: copy/log it.each 4→2 (result copy and log description are pure prop
 *   templates; distinct-prop cases strictly subsume the default-prop ones, which additionally
 *   pin prop flow), close-contract it.each 2→1 (result DOM is branch-invariant — only the
 *   description template differs), foreign-promptId gating + success-branch store writes
 *   deferred to siblings, phantom mock keys purged.
 * - 2026-12-13 pass: stale sibling counts/citations corrected against vitest ground truth.
 *   STRENGTHENED: the copy/log test name claims "one exact save_result log" but only pinned
 *   the LAST call — a duplicate save_result row would have passed; now filter-counts
 *   save_result === 1 as well. REMOVED: cosmetic sp-roll-btn class pin on Done (role + name
 *   + sole-button + closes-once is the behavior; the CSS class is styling, not contract).
 * - 2026-12-15 pass (fixpass#31 injection-audit twin of #1957): ADDED the fail/success
 *   arms' escaped-render regression it.each (the result body is now JSX text, so
 *   markup-laden targetName/saveType render literally with zero injected elements; the old
 *   dangerouslySetInnerHTML sink is gone, source comment pins why). arm() now also returns
 *   the render result (additive — the copy/close arms ignore it).
 * - 2026-12-25 pass: escaped-render it.each 2→1 — the result body is ONE JSX sink (:426)
 *   shared by every arm, so both arms discriminated the identical sink regression and the
 *   removed success-arm <img> case added no structural coverage; the surviving fail arm
 *   carries markup-laden targetName+saveType with the independent element census. Header
 *   corrected against current source: the "listeners never removed on unmount" leak claim
 *   was FALSE (fixpass#456 added the drain), sibling counts refreshed (base 9→8 runs;
 *   confirm 11 runs; save-dismissed 4 tests per the #4713 fold), and all stale line cites
 *   refreshed (result copy :409-413, log descriptions :300/:316, listeners :342/:344,
 *   exhausted branch :379-396, result DOM :404-433, sink :426).
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

// Unique promptId per mint: family belt-and-braces idiom — the component drains its
// listeners on unmount (fixpass#456), and a unique id + captured-listener dispatch
// means no cross-test listener can ever fire into this lane regardless.
let promptCounter = 0;

// ── Mocked modules (service/store seams only; the component's full import list
// is jsx:2-9 — the unmocked real modules are listed in the header) ──

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): the component imports the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn(() => ({ promptId: `cla-result-prompt-${++promptCounter}` })),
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

// Exact result-screen copy the component renders per branch (component :411/:413; the
// dismissed arm's :409 copy rides .save-dismissed.jsx). featureName interpolates the
// single-source name (#636/#654 naming law): a custom action name renders on every
// face, never the factory default.
function screenCopy({ targetName = TARGET, saveType = 'Wisdom' } = {}, success, featureName = FEATURE) {
  return success
    ? `${targetName} succeeded on ${saveType} save — ${featureName} has no effect.`
    : `${targetName} failed ${saveType} save — ${featureName} active. ${targetName} has Disadvantage on attacks against you, you have Advantage on attacks against ${targetName}.`;
}

// Exact save_result log payload the component commits per branch (descriptions :300/:316).
// featureName interpolates the single-source name (#636/#654 naming law).
function exactSaveResult({ targetName = TARGET, saveType = 'Wisdom', saveDc = 13 } = {}, success, roll, total, featureName = FEATURE) {
  return {
    type: 'save_result',
    characterName: PLAYER,
    targetName,
    saveDc,
    saveType,
    success,
    saveRoll: roll,
    saveTotal: total,
    description: success
      ? `${targetName} succeeded on ${saveType} save (rolled ${roll} + ${total - roll} = ${total} vs DC ${saveDc}) — ${featureName} has no effect.`
      : `${targetName} failed ${saveType} save (rolled ${roll} + ${total - roll} = ${total} vs DC ${saveDc}) — ${featureName} active. ${targetName} has Disadvantage on attacks against you, you have Advantage on attacks against ${targetName}.`,
    timestamp: expect.any(Number),
  };
}

// House rule: mockReset (not clearAllMocks — it keeps mockResolvedValue/impl), then re-arm
// the default implementations the component needs to function.
afterEach(() => {
  vi.restoreAllMocks();
  createSaveListener.mockReset().mockImplementation(() => ({
    promptId: `cla-result-prompt-${++promptCounter}`,
  }));
  addEntry.mockReset().mockResolvedValue(undefined);
  runtime.getRuntimeValue.mockReset().mockReturnValue(null);
  runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
  runtime.setRuntimeObject.mockReset();
});

// Render, click confirm, wait for the listener to be armed (no timers), and hand back a
// dispatcher bound to THIS test's captured listener + promptId — never window.dispatchEvent.
// Also returns the render result (additive — the copy/close-contract arms ignore it; the
// escaped-render lane reads container to inspect the result body).
async function arm(props = {}) {
  const onClose = props.onClose || vi.fn();
  const merged = makeProps({ ...props, onClose });
  // The roll button reads the single-source featureName (#636/#654), so the
  // click targets the action's actual name — custom or default.
  const featureName = merged.action.name || FEATURE;
  const renderResult = render(<ClairvoyantCombatantModal {...merged} />);
  const addSpy = vi.spyOn(window, 'addEventListener');
  fireEvent.click(screen.getByRole('button', { name: featureName }));
  await waitFor(() => {
    expect(addSpy).toHaveBeenCalledWith('save-result', expect.any(Function));
  });
  const [, listener] = addSpy.mock.calls.filter(([type]) => type === 'save-result')[0];
  const promptId = createSaveListener.mock.results[0].value.promptId;
  return {
    renderResult,
    onClose,
    resolveSave: async (success, roll, total) => {
      await act(async () => {
        listener(new CustomEvent('save-result', {
          detail: { promptId, roll, total, success },
        }));
      });
    },
  };
}

// ── Result lane ──

describe('ClairvoyantCombatantModal - result screen', () => {
  // ── Result screen: exact copy + exact save_result log per branch.
  //    Both branches ride DISTINCT handler-voice props AND a custom feature name
  //    (#636/#654 naming law) — result copy and log description are pure prop
  //    templates, so the custom-name cases are the discriminators (a hardcoded
  //    face would log/show the factory default on either arm). The default-prop
  //    rendering stays witnessed by the close-contract + escaped-render tests below. ──

  it.each([
    {
      label: 'failed save, custom feature name + distinct target/save props',
      success: false,
      roll: 3,
      total: 17,
      props: { targetName: 'Yagra', saveType: 'Constitution', saveDc: 18, action: { name: 'Spectral Sight' } },
    },
    {
      label: 'successful save, custom feature name + distinct target/save props',
      success: true,
      roll: 12,
      total: 20,
      props: { targetName: 'Bogil', saveType: 'Strength', saveDc: 12, action: { name: 'Psychic Sight' } },
    },
  ])('resolves to the result screen on $label: exact full-line copy, header, and one exact save_result log', async (t) => {
    const { resolveSave } = await arm(t.props);
    const ctx = t.props;
    // The single-source feature name both cases drive every face off (#636/#654
    // naming law): each case carries a custom name, so a hardcoded face would
    // log/show the factory default instead of the action's claimed name.
    const featureName = ctx.action?.name || FEATURE;

    await resolveSave(t.success, t.roll, t.total);

    // Exact full-line result copy in the result body — rendered nowhere else.
    const copy = screenCopy(ctx, t.success, featureName);
    expect(screen.getByText(copy)).toBeInTheDocument();
    expect(document.querySelectorAll('.sp-body')).toHaveLength(1);
    expect(document.querySelector('.sp-body').textContent).toBe(copy);
    // Result header keeps the live action name (distinct-name case pins props flow).
    expect(screen.getByText(featureName)).toBeInTheDocument();
    expect(screen.queryByText(screenCopy(ctx, !t.success, featureName))).not.toBeInTheDocument();

    // save_result content owned here: EXACTLY ONE save_result row per resolution
    // (a duplicate row would pass a last-call-only pin), with the exact payload on
    // the last log call. The first call is the confirm-lane ability_use entry;
    // arm-side count/lifecycle is pinned in .confirm.jsx.
    expect(addEntry.mock.calls.filter(([, e]) => e.type === 'save_result')).toHaveLength(1);
    expect(addEntry).toHaveBeenLastCalledWith(CAMPAIGN, exactSaveResult(ctx, t.success, t.roll, t.total, featureName));
  });

  // ── Escaped-render regression (fixpass#31 injection-audit twin of #1957): the result
  //    face renders `description` as JSX text — ONE sink (:426) shared by EVERY arm, so a
  //    single markup-laden arm discriminates any sink regression; the removed success-arm
  //    <img> case rode the identical path. Markup-laden targetName/saveType (GM-
  //    authored-data face) must render LITERALLY, never as injected elements; the info
  //    screen's JSX escape pattern (:356-358) is the in-file anchor. Mutant-
  //    discriminating: under a sink regression getByText(full literal copy) fails (text
  //    split across injected elements) AND the element census bites independently. The
  //    dismissed arm's escape rides .save-dismissed.jsx (sibling #1957 split). ──

  it('result copy escapes markup in the failed-save arm — literal text, zero element injection', async () => {
    const { renderResult, resolveSave } = await arm({ targetName: '<b>Bolgor</b>', saveType: '<i>WIS</i>' });
    await resolveSave(false, 8, 10);

    const body = renderResult.container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(
      '<b>Bolgor</b> failed <i>WIS</i> save — Clairvoyant Combatant active. ' +
      '<b>Bolgor</b> has Disadvantage on attacks against you, you have Advantage on attacks against <b>Bolgor</b>.'
    )).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });

  // ── Close contract: overlay + modal clicks inert, Done closes exactly once.
  //    The result DOM (:404-433) is branch-invariant — only the description template differs
  //    and is pinned above — so one branch (default props) exercises the whole contract. ──

  it('result screen (failed save → resolved): overlay and modal clicks inert, Done is the only action and closes exactly once', async () => {
    const { onClose, resolveSave } = await arm();
    await resolveSave(false, 5, 10);

    const body = screen.getByText(screenCopy({}, false));

    // Inert: clicks on the overlay and bubbling from the modal never close the modal.
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));
    fireEvent.click(body);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(screenCopy({}, false))).toBeInTheDocument();

    // Done: exact accessible name, sole button in the action bar, closes exactly once.
    // Cancel absence pinned via query — fixpass#456 gave the info screen's exhausted
    // branch (:379-396) a Cancel escape, but that screen is gone once the save resolves;
    // here Cancel must never appear on the resolved screen.
    const done = screen.getByRole('button', { name: 'Done' });
    expect(screen.getAllByRole('button')).toEqual([done]);
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});