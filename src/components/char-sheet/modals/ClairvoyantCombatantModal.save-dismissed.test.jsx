// @maintained-by-ai 2026-12-12
// ClairvoyantCombatantModal — dismiss-softlock regression (save-dismissed
// sweep family, 2026-11-05). handleConfirm parks the modal at
// step==='result' with result===null (renders NOTHING — the cast silently
// never resolves) awaiting save-result; the GM's un-rolled Dismiss never
// dispatches one (dismiss doctrine). The modal now opts into the
// promptId-keyed `save-dismissed` broadcast: it detaches BOTH listeners,
// revokes the pre-granted clairvoyant_combatant buff (same neutral cleanup the
// save-success branch performs), logs a save_dismissed row (NOT a fabricated
// save_result), and renders the dismissed result view with a working Done.
// Harness mirrors ClairvoyantCombatantModal.confirm.test.jsx; unique promptId
// per mint (playbook §66 test doctrine).
//
// This pass (2026-12-12): the dismiss-revoke targetEffects assertion was
// VACUOUS — with a null store the revoke filters to [] and rides the
// drain-to-evict deleteRuntimeKey path, so the old `setRuntimeValue` pin was
// satisfied by the ARM write, not the revoke. It now runs against a LIVE te
// store seeded with a foreign row: arm appends the grant after it, the revoke
// must strip exactly the grant (foreign row survives, bucket stays non-empty
// so the strip is a real setRuntimeValue broadcast — no evict coupling).
// Phantom mock keys getCombatSummary/loadCombatSummary/clearRuntimeState purged
// (component + unmocked graph import none of them; sibling-lane house rule).
//
// Fixpass#31 injection-audit twin of #1957 (2026-12-15): ADDED the dismissed arm's
// escaped-render regression (3 → 4 tests) — the result face renders the description
// as JSX text (the old dangerouslySetInnerHTML sink is gone), so a markup-laden
// targetName must render literally, never as injected elements. The fail/success
// arms' escape coverage rides .result.test.jsx (sibling #1957 lane split).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ClairvoyantCombatantModal from './ClairvoyantCombatantModal.jsx';

let promptCounter = 0;

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(() => ({ promptId: `cla-dismiss-prompt-${++promptCounter}` })),
  logSaveDismissed: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
  KEY: 'pendingExpirations',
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
import { createSaveListener, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';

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

// Leak ledger for the modal's own window listeners (the mocked
// createSaveListener registers none).
function trackSaveLedger() {
  const ledger = { open: 0 };
  const realAdd = window.addEventListener.bind(window);
  const realRemove = window.removeEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
    if (type === 'save-result' || type === 'save-dismissed') ledger.open += 1;
    return realAdd(type, fn, opts);
  });
  vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
    if (type === 'save-result' || type === 'save-dismissed') ledger.open -= 1;
    return realRemove(type, fn, opts);
  });
  return ledger;
}

// The roll button reads the single-source featureName (#636/#654 naming law), so
// the click targets the action's actual name; default props keep the factory name.
async function armPrompt(name = /Clairvoyant Combatant/) {
  fireEvent.click(screen.getByRole('button', { name }));
  await waitFor(() => expect(createSaveListener).toHaveBeenCalled());
  return createSaveListener.mock.results.at(-1).value.promptId;
}

const dispatchDismissed = (promptId) => act(async () => {
  window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId } }));
  await new Promise(r => setTimeout(r, 0));
});

describe('ClairvoyantCombatantModal — dismissed save prompt', () => {
  // House rule: restore spies, clear call history, then re-arm the two runtime
  // mocks. Test 1 installs a LIVE targetEffects store via mockImplementation;
  // clearAllMocks keeps implementations, so these two resets are what stop it
  // leaking into the guard tests below (which expect the null-store default).
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
  });

  it('a matching save-dismissed un-strands the modal: dismissed result view + working Done, grant revoked from the live te bucket, save_dismissed row, both listeners detached', async () => {
    const ledger = trackSaveLedger();
    const onClose = vi.fn();
    // Live te channel (anti-vacuous): arm appends the grant AFTER a foreign row;
    // the dismiss revoke must strip exactly the grant. The foreign row keeps the
    // post-revoke bucket non-empty, so the strip rides a real setRuntimeValue
    // broadcast (the empty-bucket drain-to-evict path is never exercised here).
    const foreignTe = { target: 'Ogre2', source: 'Hex Curse', effect: 'clairvoyant_combatant' };
    let teStore = [foreignTe];
    runtime.getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects') ? teStore : null);
    runtime.setRuntimeValue.mockImplementation((key, prop, value) => {
      if (key === 'campaign' && prop === 'targetEffects') teStore = value;
      return Promise.resolve();
    });

    render(<ClairvoyantCombatantModal {...makeProps({ onClose })} />);
    const promptId = await armPrompt();
    expect(ledger.open).toBe(2); // ONE save-result + ONE save-dismissed
    expect(teStore).toHaveLength(2); // arm granted after the foreign row
    expect(screen.queryByText(/dismissed/i)).not.toBeInTheDocument();

    await dispatchDismissed(promptId);

    // Refusal view (no fabricated save roll) with a working escape.
    expect(await screen.findByText(`${TARGET}'s save was dismissed — ${FEATURE} has no effect.`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Neutral cleanup: the pre-granted grant is revoked (same path as a save
    // success) — no save_result row is fabricated, only the save_dismissed one.
    expect(logSaveDismissed).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      casterName: PLAYER,
      abilityName: FEATURE,
      targetName: TARGET,
      saveDc: 13,
      saveType: 'Wisdom',
    }));
    expect(addEntry.mock.calls.filter(([, e]) => e.type === 'save_result')).toHaveLength(0);
    // The grant is stripped from the live bucket (foreign row survives) and the
    // active target is cleared.
    expect(teStore).toEqual([foreignTe]);
    expect(runtime.setRuntimeObject).toHaveBeenCalledWith(PLAYER, expect.objectContaining({ clairvoyantCombatantTarget: null }), CAMPAIGN);
    expect(ledger.open).toBe(0); // BOTH listeners detached on arrival
  });

  // Escaped-render regression (fixpass#31 injection-audit twin of #1957): the
  // dismissed arm's copy shares the result face's JSX-text render — a markup-laden
  // targetName (GM-authored-data face) must render LITERALLY, never as injected
  // elements. Mutant-discriminating against a dangerouslySetInnerHTML sink
  // regression: the raw literal copy fails findByText (text split across injected
  // elements) and the element census bites independently.
  it('the dismissed copy escapes markup in targetName — literal text, zero element injection', async () => {
    const { container } = render(<ClairvoyantCombatantModal {...makeProps({ targetName: '<b>Bolgor</b>' })} />);
    const promptId = await armPrompt();

    await dispatchDismissed(promptId);

    const body = container.querySelector('.sp-body');
    expect(await screen.findByText(`<b>Bolgor</b>'s save was dismissed — ${FEATURE} has no effect.`)).toBeInTheDocument();
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });

  // Custom feature name reaches the dismissed result body (#636/#654 naming law):
  // the dismissed copy interpolates the single-source featureName, so a renamed
  // action shows ITS name — never the factory default. Mutant-discriminating:
  // reverting the dismissed copy to the hardcoded literal fails the findByText
  // (it would read "Clairvoyant Combatant" while the custom name is expected).
  it('the dismissed copy shows the custom feature name, not the factory default', async () => {
    render(<ClairvoyantCombatantModal {...makeProps({ action: { name: 'Psychic Sight' } })} />);
    const promptId = await armPrompt('Psychic Sight');

    await dispatchDismissed(promptId);

    expect(await screen.findByText(`${TARGET}'s save was dismissed — Psychic Sight has no effect.`)).toBeInTheDocument();
    expect(screen.queryByText(/Clairvoyant Combatant/)).not.toBeInTheDocument();
  });

  it('a save-dismissed for a DIFFERENT promptId stays inert (mismatch guard)', async () => {
    render(<ClairvoyantCombatantModal {...makeProps()} />);
    await armPrompt();

    await dispatchDismissed('someone-else-prompt');

    expect(logSaveDismissed).not.toHaveBeenCalled();
    expect(screen.queryByText(/dismissed/i)).not.toBeInTheDocument();
    // Only the confirm-time grant write happened — no revoke on a foreign id.
    expect(runtime.setRuntimeObject).toHaveBeenCalledTimes(1);
  });

  it('a normally-resolved save detaches the dismissed companion: a trailing save-dismissed cannot overwrite the outcome', async () => {
    const ledger = trackSaveLedger();
    render(<ClairvoyantCombatantModal {...makeProps()} />);
    const promptId = await armPrompt();

    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, roll: 15, total: 17, success: true } }));
      await new Promise(r => setTimeout(r, 0));
    });
    expect(ledger.open).toBe(0);

    await dispatchDismissed(promptId);

    expect(logSaveDismissed).not.toHaveBeenCalled();
    expect(screen.queryByText(/dismissed/i)).not.toBeInTheDocument();
  });
});
