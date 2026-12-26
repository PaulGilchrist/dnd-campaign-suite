// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import DragonCompanionModal from './DragonCompanionModal.jsx';

// ── Ownership ──
// This file owns the Dragon Companion confirm modal UI in isolation: verbatim
// header/cast copy; the Skip Concentration round-trip and its duration copy
// both ways; the confirm seam emitting EXACT identity-pinned args (frozen
// action/playerStats + campaignName + noConcentration flag); the applied-result
// view swap (sanitize-wrapped description with hostile-tag stripping, exactly
// one Done, Done closes exactly once); overlay/modal inertness on BOTH sides of
// confirm (overlay-click dismissal was removed app-wide in 15eb96d46 — pinned
// against regression); and the committed-latch contract for a null resolve and
// a same-tick double-press (fixpass#551 B4-FAMILY fleet). The component holds
// all state locally — no runtime-store reads — so no live stores here; the
// handler seam is mocked.
// Deferred to owners: CharActionModals render-site wiring (those files mock
// this component), dragonCompanionHandler.js lane, automation dispatch.
// sanitizeHtml itself is owned by src/services/ui/sanitize.test.js — what this
// file pins is that THIS component's result sink is actually wrapped in it.

// ── Mocked modules ──

vi.mock('../../../services/automation/handlers/class-sorcerer/dragonCompanionHandler.js', () => ({
  confirmDragonCompanion: vi.fn(),
}));

import { confirmDragonCompanion } from '../../../services/automation/handlers/class-sorcerer/dragonCompanionHandler.js';

// ── Fixtures ──
// Frozen so the identity pins prove the component forwards the SAME
// action/playerStats objects from props to the confirm seam, unmutated.
const CAST_HINT = 'Open your spell sheet and cast Summon Dragon normally — no spell slot or material components will be consumed.';

// The base description mirrors the real handler's success popup template
// (confirmDragonCompanion in dragonCompanionHandler.js), with an injected
// hostile segment appended: the base template's <br>/<em> are allowlisted and
// arrive PARSED, while the injected <script>/<img> must be stripped by the
// component's sanitizeHtml wrap. Removing the wrap leaks both elements into
// the DOM — the assertion below is mutant-discriminating (benign markup alone
// would not be: raw <br>/<em> render as elements either way).
const HOSTILE_SEGMENT = '<script>window.__dragonCompanionXss = 1</script><img src="x" onerror="window.__dragonCompanionXss = 2">';

const popupResult = Object.freeze({
  type: 'popup',
  payload: Object.freeze({
    type: 'automation_info',
    name: 'Dragon Companion',
    description: `Dragon Companion: Free cast of Summon Dragon (0 remaining).<br/><br/><em>${CAST_HINT}</em>${HOSTILE_SEGMENT}`,
  }),
});

const ACTION = Object.freeze({
  name: 'Dragon Companion',
  automation: Object.freeze({ spell: 'Summon Dragon', usesMax: 1 }),
});

const PLAYER_STATS = Object.freeze({ name: 'Sorcerer1', level: 1 });

const CONCENTRATION_ON_COPY = 'The dragon companion will require Concentration and last up to 1 hour (normal Summon Dragon duration).';
const CONCENTRATION_OFF_COPY = 'The dragon companion will not require Concentration and will last 1 minute.';

// Fresh onClose per call — no cross-test mock residue, no clearAllMocks.
function makeProps(overrides = {}) {
  return { action: ACTION, playerStats: PLAYER_STATS, campaignName: 'test-campaign', onClose: vi.fn(), ...overrides };
}

function renderModal(overrides) {
  return render(<DragonCompanionModal {...makeProps(overrides)} />);
}

const summonBtn = () => screen.getByRole('button', { name: 'Summon Dragon' });
const skipCheckbox = () => screen.getByRole('checkbox', { name: /Skip Concentration \(duration becomes 1 minute\)/ });

// The cast copy interleaves <strong> children, which split getByText's default
// per-element text — pin the EXACT full line via textContent.
function paragraphWithText(text) {
  return screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === text);
}

// Pinned contracts (formerly flagged defects, adjudicated/closed):
// - No try/catch on handleConfirm: HOLD — confirmDragonCompanion cannot reject
//   on production props and no retry face exists (no setError).
// - Null resolve: `applied && result` falls through to the chooser, but the
//   committed latch holds both faces inert (pinned below).
// - Same-tick double-press: the ref latch fires exactly one dispatch (pinned).
// - Open house-rule violation (component-side, report-only): inline styles on
//   the checkbox wrapper, label, and description paragraph.

// ── Tests ──

describe('DragonCompanionModal', () => {
  beforeEach(() => {
    confirmDragonCompanion.mockResolvedValue(popupResult);
  });

  afterEach(() => {
    // Per-mock reset (no resetAllMocks): the handler seam clears its
    // resolved-value config between tests; onClose is fresh per makeProps.
    confirmDragonCompanion.mockReset();
  });

  // ── Initial render ──

  it('renders the dragon header, exact cast copy, unchecked Skip Concentration, and exactly Summon Dragon + Cancel', () => {
    const { container } = renderModal();
    expect(document.querySelector('.sp-overlay')).toBeInTheDocument();
    expect(screen.getByText('Dragon Companion')).toBeInTheDocument();
    expect(container.querySelector('.sp-header i.fa-dragon')).toBeInTheDocument();
    expect(paragraphWithText('Cast Summon Dragon without material components or spell slot.')).toBeInTheDocument();
    expect(skipCheckbox()).not.toBeChecked();
    expect(screen.getByText(CONCENTRATION_ON_COPY)).toBeInTheDocument();
    expect(screen.queryByText(CONCENTRATION_OFF_COPY)).not.toBeInTheDocument();
    expect(summonBtn()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    // Exactly two buttons — both accounted for above, so no Done exists.
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('swaps duration copy both ways across a full Skip Concentration round-trip', () => {
    renderModal();
    const checkbox = skipCheckbox();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(screen.getByText(CONCENTRATION_OFF_COPY)).toBeInTheDocument();
    expect(screen.queryByText(CONCENTRATION_ON_COPY)).not.toBeInTheDocument();

    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText(CONCENTRATION_ON_COPY)).toBeInTheDocument();
    expect(screen.queryByText(CONCENTRATION_OFF_COPY)).not.toBeInTheDocument();
  });

  // ── Confirm seam ──

  it.each([
    { label: 'concentration kept', skip: false, noConcentration: false },
    { label: 'skip concentration checked', skip: true, noConcentration: true },
  ])('calls confirmDragonCompanion once with the identity-pinned props and noConcentration=$noConcentration when $label', async ({ skip, noConcentration }) => {
    renderModal();
    if (skip) {
      fireEvent.click(skipCheckbox());
    }

    await act(async () => {
      fireEvent.click(summonBtn());
    });

    expect(confirmDragonCompanion).toHaveBeenCalledTimes(1);
    const [sentAction, sentStats, sentCampaign, sentFlag] = confirmDragonCompanion.mock.calls[0];
    // Identity pins: the exact frozen objects from props, never a reconstructed copy.
    expect(sentAction).toBe(ACTION);
    expect(sentStats).toBe(PLAYER_STATS);
    expect(sentCampaign).toBe('test-campaign');
    expect(sentFlag).toBe(noConcentration);
  });

  // ── Result view ──

  it('replaces all controls with Done after confirm, renders the sanitized description (hostile tags stripped), and closes exactly once', async () => {
    const onClose = vi.fn();
    const { container } = renderModal({ onClose });

    await act(async () => {
      fireEvent.click(summonBtn());
    });

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.queryByRole('button', { name: 'Summon Dragon' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);

    // sanitizeHtml wrap: the allowlisted <em> hint arrives PARSED and the
    // injected hostile <script>/<img> are stripped; raw tags must not leak
    // as text either. Removing the wrap fails the element-absence pins.
    expect(container.querySelector('.sp-body em')).toHaveTextContent(CAST_HINT);
    expect(container.querySelector('.sp-body script')).toBeNull();
    expect(container.querySelector('.sp-body img')).toBeNull();
    expect(screen.queryByText(/<\/?(script|img|br|em)/i)).not.toBeInTheDocument();

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('never dismisses on overlay or modal-container clicks — before and after confirm', async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    // Pre-confirm: outside clicks leave the chooser intact, cast nothing.
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmDragonCompanion).not.toHaveBeenCalled();
    expect(summonBtn()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

    // Post-confirm: the result view is equally inert; confirm never re-fires.
    await act(async () => {
      fireEvent.click(summonBtn());
    });
    const done = await screen.findByRole('button', { name: 'Done' });
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));

    expect(onClose).not.toHaveBeenCalled();
    expect(done).toBeInTheDocument();
    expect(confirmDragonCompanion).toHaveBeenCalledTimes(1);
  });

  it('casts nothing and closes exactly once when Cancel is clicked', () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmDragonCompanion).not.toHaveBeenCalled();
  });

  // ── Committed-latch pins (fixpass#551 B4-FAMILY SELF-APPLY FLEET) ──

  it('keeps the chooser behind the committed latch when the handler resolves null', async () => {
    confirmDragonCompanion.mockResolvedValueOnce(null);
    const onClose = vi.fn();
    renderModal({ onClose });

    await act(async () => {
      fireEvent.click(summonBtn());
    });

    // `applied && result` falls through on the null resolve, but the held
    // latch keeps BOTH footer faces inert + the committed-note up: no result
    // view, no re-arm. A bare `if (applied)` refactor would crash here on
    // result.payload — this pin also guards the guard.
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(summonBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmDragonCompanion).toHaveBeenCalledTimes(1);
  });

  // Raw-dispatchEvent shape (#511/#521 mutant-discriminating): jsdom fires
  // onClick on programmatically disabled buttons, so the ref latch is the only
  // guard in the window — WITHOUT it the second press re-fired
  // confirmDragonCompanion (a second counter decrement with ≥2 casts, or a
  // FALSE 'No free casts remaining' refusal over the successful cast). The
  // hanging first settle holds the await window open so the committed face is
  // observable mid-window; the post-flush re-click proves the held latch
  // survives.
  it('same-tick double-press casts ONCE — the second press stands down on the latch', async () => {
    let resolveConfirm;
    confirmDragonCompanion.mockReturnValueOnce(new Promise(r => { resolveConfirm = r; }));
    const onClose = vi.fn();
    renderModal({ onClose });

    act(() => {
      summonBtn().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      summonBtn().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE dispatch for the whole window.
    expect(confirmDragonCompanion).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window.
    expect(summonBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(summonBtn());
    expect(confirmDragonCompanion).toHaveBeenCalledTimes(1);

    // The wait ends: the cast completes EXACTLY ONCE — result view, no close.
    await act(async () => {
      resolveConfirm(popupResult);
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(confirmDragonCompanion).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});