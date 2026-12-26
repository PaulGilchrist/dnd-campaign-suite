// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// LC 2026-11-14 improve — HoH PICKER-stage combatSummary HP echo. The chooser
// used to be a mount snapshot: mid-dwell writes to combatSummary.creatures
// (the board lanes) never refreshed the target radios' `N of M HP` text or
// aria-label, and the stale cs-row max fed the honest commit-time full-HP
// gate into refusing a legitimate heal. The fix subscribes
// HandOfHealingPickerStage to the campaign store's 'combatSummary' board
// object (PEP P7, 2026-12-10 — useRuntimeValue('campaign', 'combatSummary'))
// and re-anchors each row's HP pair on the LIVE board via resolveLiveTargetHp:
// the bucket (currentHitPoints) stays canonical for `N`, the live cs row
// supplies the fallbacks (max). Wake order mirrors App.jsx handleChangeKeyEvent
// (syncCombatSummaryCache → applyStoreUpdate). Display echoes must never POST.
//
// 2026-12-25 trim (audit): 3 tests → 1 consolidated echo test. The row-source
// refresh face and the bucket-canonical precedence face are two rows of ONE
// cs write, now asserted in a single echo. The mid-dwell cs-damage-then-commit
// leg removed as redundant: its faces live elsewhere — aria refresh on a cs
// write (the consolidated test), picker→commit→result swap (cla159.test.jsx),
// the gate's live-cache adoption incl. "echo damages a mount-full row so the
// heal lands" (healingHandler.handOfHealing.live-cs-hp-echo.test.js), refusal
// rendering (refusal-note.test.jsx), and the bucket-side echo twins
// (live-hp-echo.test.jsx).

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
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
import { setRuntimeObject, clearRuntimeState, getStore, notify } from '../../../../hooks/runtime/useRuntimeState.js';

// ── Fixtures ──

const CAMPAIGN = 'test-campaign';
const MONK = 'Disciplined_Monk';
const FIGHTER = 'EvasiveFighter';

const fetchMock = vi.fn(() => Promise.reject(new Error('no network in test')));

// Whole-store combatSummary write as the sheet tab adopts it: the module cache
// refreshes first, then the campaign store's board object + notify wakes the
// picker subscription ('combatSummary' is a registered CAMPAIGN key since
// 2026-12-10 — the adoption branch is applyStoreUpdate's campaign lane).
// Memory-only echo lane — it must never POST.
function externalCsWrite(board) {
  combatData.getCombatSummary.mockReturnValue(board);
  act(() => {
    getStore('campaign').set('combatSummary', { creatures: board.creatures });
    notify('campaign');
  });
}

function seedBucket(name, values) {
  act(() => {
    setRuntimeObject(name, values, CAMPAIGN, true); // skipSync — echo path, never POSTs
  });
}

function makePendingProps(confirmHeal) {
  return {
    healName: 'Hand of Healing',
    monkName: MONK,
    campaignName: CAMPAIGN,
    pending: true,
    creatureTargets: [
      { name: MONK, type: 'player', currentHp: 60, maxHp: 112 },
      { name: FIGHTER, type: 'player', currentHp: 60, maxHp: 112 },
    ],
    confirmHeal,
    onClose: vi.fn(),
  };
}

// ARIA-IS-NOT-TEXT law (playbook §2): aria-label values never enter getByText
// matching — probe them via getByRole name resolution / getAttribute.
const ariaOf = (name) =>
  screen.getByRole('radio', { name: new RegExp(`^Select ${name}`) }).getAttribute('aria-label');
const hpTextOf = (name) => {
  const radio = screen.getByRole('radio', { name: new RegExp(`^Select ${name}`) });
  return radio.closest('label').querySelector('.secondary-target-hp')?.textContent;
};

// ── Tests ──

describe('HandOfHealingModal picker - mid-dwell combatSummary HP echo (display-only, no reopen)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
    combatData.getCombatSummary.mockReturnValue({
      creatures: [
        { name: MONK, type: 'player', currentHp: 60, maxHp: 112 },
        { name: FIGHTER, type: 'player', currentHp: 60, maxHp: 112 },
      ],
    });
    // MONK carries a THIN bucket (currentHitPoints only) → bucket wins for `N`,
    // the mount row supplies `M`. FIGHTER carries NO bucket → the cs row is its
    // HP source (row-sourced creatures: monsters, never-loaded chars — the face
    // that went stale).
    seedBucket(MONK, { currentHitPoints: 90, activeConditions: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearRuntimeState(MONK);
    clearRuntimeState(FIGHTER);
    // The rig writes the CAMPAIGN store's combatSummary key (PEP P7) — evict
    // that store so boards never leak between tests.
    clearRuntimeState('campaign');
  });

  it('one cs board write re-anchors both row faces in a single echo: bucket stays canonical for `N`, row-sourced rows take current AND max, visible text follows — zero writes', () => {
    render(<HandOfHealingModal {...makePendingProps(vi.fn())} />);

    // Mount faces: bucket-first for MONK (90 of 112), row-sourced for FIGHTER.
    expect(ariaOf(MONK)).toBe(`Select ${MONK}, 90 of 112 HP`);
    expect(ariaOf(FIGHTER)).toBe(`Select ${FIGHTER}, 60 of 112 HP`);
    expect(hpTextOf(FIGHTER)).toBe('60/112 HP (54%)');

    // External board write: lower current AND raise max on both rows (the
    // stale-M face).
    externalCsWrite({
      creatures: [
        { name: MONK, type: 'player', currentHp: 30, maxHp: 140 },
        { name: FIGHTER, type: 'player', currentHp: 20, maxHp: 140 },
      ],
    });

    // FIGHTER (no bucket): the live row supplies BOTH faces.
    expect(ariaOf(FIGHTER)).toBe(`Select ${FIGHTER}, 20 of 140 HP`);
    expect(hpTextOf(FIGHTER)).toBe('20/140 HP (14%)');
    // MONK (bucket): bucket current stays canonical (90, not the row's 30 — the
    // row-first trap); the live row supplies only the new max.
    expect(ariaOf(MONK)).toBe(`Select ${MONK}, 90 of 140 HP`);

    // Display-only echo: the subscription introduced ZERO store writes.
    expect(fetchMock).not.toHaveBeenCalled();
  });
});