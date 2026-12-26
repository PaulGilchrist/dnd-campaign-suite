// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
//
// KB 2026-11-14 improve — HoH result-stage display ignores cs-row condition
// edits. PhysiciansTouchSection previously subscribed the target's
// activeConditions BUCKET only, so conditions contributed by the combat-
// summary creature row (the getTargetConditions merge) never woke a
// re-render: a cs-side cure left a stale `Remove X` button until some other
// render (the commit guard kept the ledger honest, but the display lied).
// The fix adds a combatSummary wake subscription (App.jsx handleChangeKeyEvent
// runs syncCombatSummaryCache BEFORE applyStoreUpdate notifies the store, so
// the wake always lands after the merge's getCombatSummary source is fresh).
// The subscribed key moved with the 2026-12-10 CAMPAIGN_KEYS registration
// (PEP P7): the wake is now useRuntimeValue('campaign', 'combatSummary',
// campaign) — the campaign store's board object — and this rig drives that
// lane.
//
// Echo mechanics mirror HandOfHealingModal.live-conditions-echo.test.jsx:
// real useRuntimeState module, echoes driven through
// setRuntimeObject(..., skipSync=true) — the exact replace + notify path a
// `change-<campaign>-combatSummary` SSE adoption uses. The combatData mock
// plays the module-cache side of that lane: externalCsWrite() updates the
// board getCombatSummary serves and THEN notifies the store, byte-for-byte
// the App.jsx order. Display echoes must never POST (fetch stub counts the
// bucket writes the cure commits themselves make).
//
// 2026-12-13 trim (audit): the retire + add echo legs consolidated into one
// echo (same subscription + recompute path, opposite data directions); the
// "cs row cleared entirely" leg removed — its empty-clear write face is the
// shrink test's, and "bucket options untouched" the consolidated echo's; the
// commit-guard refusal leg removed as redundant with the guard test in
// HandOfHealingModal.live-conditions-echo.test.jsx, which drives the same
// cs-sourced stale-button race. Cleanup fixed: the rig writes the CAMPAIGN
// store's combatSummary key, not a character bucket of that name.

import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HandOfHealingModal from './HandOfHealingModal.jsx';

// ── Mocked modules (everything except the runtime store itself) ──

vi.mock('../../../../services/ui/utils.js', () => ({
  default: { getName: (n) => (n || '').trim() },
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

// ── Re-imports ──

import * as combatData from '../../../../services/encounters/combatData.js';
import * as logService from '../../../../services/ui/logService.js';
import { setRuntimeObject, clearRuntimeState, getRuntimeValue, getStore, notify } from '../../../../hooks/runtime/useRuntimeState.js';

// ── Fixtures ──

const CAMPAIGN = 'test-campaign';
const MONK = 'Disciplined_Monk';
const VICTIM = 'EvasiveFighter';

const fetchMock = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));

// Live-bucket echo (skipSync replace + notify): display-only, never POSTs.
function echoBucket(values) {
  act(() => {
    setRuntimeObject(VICTIM, values, CAMPAIGN, true);
  });
}

// Whole-store combatSummary write as the sheet tab adopts it: the module
// cache (getCombatSummary — the merge's data source) refreshes first, then
// the 'combatSummary' store replace + notify wakes the subscription.
// Memory-only: this is the SSE-adoption lane, it must never POST.
function externalCsWrite(board) {
  combatData.getCombatSummary.mockReturnValue(board);
  act(() => {
    // 'combatSummary' is a registered CAMPAIGN key since 2026-12-10 (PEP P7):
    // the adoption branch is the campaign store's board object + notify, not
    // the retired ghost-bucket replace.
    getStore('campaign').set('combatSummary', { creatures: board.creatures });
    notify('campaign');
  });
}

const victimWrites = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith(`/${encodeURIComponent(VICTIM)}`));

function makeProps(overrides = {}) {
  return {
    healName: 'Hand of Healing',
    formula: '1d12 + 7',
    rolls: [10],
    bonus: 7,
    actualHeal: 17,
    monkName: MONK,
    targetName: VICTIM,
    targetCurrentHp: 96,
    targetMaxHp: 112,
    hasPhysiciansTouch: true,
    campaignName: CAMPAIGN,
    onClose: vi.fn(),
    ...overrides,
  };
}

function renderModal(overrides = {}) {
  return render(<HandOfHealingModal {...makeProps(overrides)} />);
}

const removeBtn = (name) => screen.getByRole('button', { name: new RegExp(`Remove ${name}`) });
const hasRemoveBtn = (name) => !!screen.queryByRole('button', { name: new RegExp(`Remove ${name}$`) });

const csBoard = (conditionKeys) => ({
  creatures: [
    { name: MONK },
    { name: VICTIM, conditions: conditionKeys.map(key => ({ key })) },
  ],
});

// ── Tests ──

describe('HandOfHealingModal - Physician\'s Touch combatSummary-row echo (+ spent-touch latch on the cs lane)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
    logService.addEntry.mockClear();
    clearRuntimeState(VICTIM);
    // The rig writes the campaign store's combatSummary key (PEP P7), not a
    // character bucket — evict the campaign store so boards never leak.
    clearRuntimeState('campaign');
    combatData.getCombatSummary.mockReturnValue({ creatures: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearRuntimeState(VICTIM);
    clearRuntimeState('campaign');
  });

  it('cs-row echo retires a cured condition and surfaces an added one in a single echo; bucket option untouched, zero writes', async () => {
    // Blinded lives in the bucket; Stunned + Poisoned only on the cs row —
    // the exact merge face the KB rode. ≥2 curables at all times (the
    // shrink-to-one leg is pinned separately below, post 2026-11-14
    // mount-only-auto-cure decision).
    echoBucket({ currentHitPoints: 96, activeConditions: ['blinded'] });
    externalCsWrite(csBoard(['stunned', 'poisoned']));
    renderModal();

    expect(hasRemoveBtn('Blinded')).toBe(true);
    expect(hasRemoveBtn('Stunned')).toBe(true);
    expect(hasRemoveBtn('Poisoned')).toBe(true);
    expect(hasRemoveBtn('Paralyzed')).toBe(false);

    // Foreign whole-store POST mid-dwell: Stunned cured off the cs row,
    // Paralyzed added — both must land in the same echo.
    externalCsWrite(csBoard(['poisoned', 'paralyzed']));

    await waitFor(() => {
      expect(hasRemoveBtn('Stunned')).toBe(false);
    });
    expect(hasRemoveBtn('Paralyzed')).toBe(true);
    expect(hasRemoveBtn('Blinded')).toBe(true);
    expect(hasRemoveBtn('Poisoned')).toBe(true);
    // Display-only: the echo itself must write nothing and log nothing.
    expect(victimWrites()).toHaveLength(0);
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  // CS-ROW twin of the flipped bucket-lane pin in
  // HandOfHealingModal.live-conditions-echo.test.jsx (owner decision
  // 2026-11-14: auto-cure is the MOUNT law only). The echo shows the picker
  // instead of spending the free touch.
  it('cs-row shrink to exactly one curable mid-dwell does NOT auto-cure: single button remains, press cures honestly', async () => {
    // Two curables at mount: Blinded in the bucket, Stunned only on the cs row.
    echoBucket({ currentHitPoints: 96, activeConditions: ['blinded'] });
    externalCsWrite(csBoard(['stunned']));
    renderModal();

    expect(hasRemoveBtn('Blinded')).toBe(true);
    expect(hasRemoveBtn('Stunned')).toBe(true);

    // Foreign cs write clears the cs row — the merge shrinks to exactly one.
    externalCsWrite({ creatures: [{ name: MONK }, { name: VICTIM, conditions: [] }] });

    await waitFor(() => {
      expect(hasRemoveBtn('Stunned')).toBe(false);
    });
    // The survivor stays a choice: one button, no auto-cure, no spend.
    expect(hasRemoveBtn('Blinded')).toBe(true);
    expect(screen.queryByText(/Condition Cleared/)).not.toBeInTheDocument();
    expect(getRuntimeValue(VICTIM, 'activeConditions')).toEqual(['blinded']);
    expect(victimWrites()).toHaveLength(0);
    expect(logService.addEntry).not.toHaveBeenCalled();

    // The surfaced button is still pressable and cures honestly.
    fireEvent.click(removeBtn('Blinded'));
    await waitFor(() => {
      expect(screen.getByText(/Blinded removed from EvasiveFighter \(Physician/)).toBeInTheDocument();
    });
    expect(victimWrites()).toHaveLength(1);
    expect(getRuntimeValue(VICTIM, 'activeConditions')).toEqual([]);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'condition',
      characterName: VICTIM,
      condition: 'Blinded',
      action: 'broken',
      sourceName: `${MONK} (Hand of Healing)`,
    }));
  });

  it('clicked cure on a cs-sourced option latches: merged-minus-cured lands in the bucket, later cs echo brings no second cure', async () => {
    echoBucket({ currentHitPoints: 96, activeConditions: ['blinded'] });
    externalCsWrite(csBoard(['stunned', 'poisoned']));
    renderModal();

    fireEvent.click(removeBtn('Stunned'));

    await waitFor(() => {
      expect(screen.getByText(/Stunned removed from EvasiveFighter \(Physician/)).toBeInTheDocument();
    });
    // Merged minus the cured condition lands in the bucket: one honest write.
    expect(victimWrites()).toHaveLength(1);
    expect(getRuntimeValue(VICTIM, 'activeConditions')).toEqual(['blinded', 'poisoned']);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'condition',
      characterName: VICTIM,
      condition: 'Stunned',
      action: 'broken',
      sourceName: `${MONK} (Hand of Healing)`,
    }));

    // cs echo afterwards (Deafened is curable, so a resurrected picker would
    // surface it): the spent-touch latch holds — panel stays, no second
    // cure, no extra write.
    externalCsWrite(csBoard(['deafened']));

    expect(screen.getByText(/Stunned removed/)).toBeInTheDocument();
    expect(getRuntimeValue(VICTIM, 'activeConditions')).toEqual(['blinded', 'poisoned']);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(victimWrites()).toHaveLength(1);
  });
});