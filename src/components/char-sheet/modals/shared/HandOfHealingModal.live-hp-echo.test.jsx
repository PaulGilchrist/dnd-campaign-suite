// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
//
// HandOfHealingModal picker — BUCKET-side live-HP echo (mid-dwell adoption).
// An external tab refilling a target's runtime bucket (currentHitPoints/
// hitPoints) rewrites the picker row's aria + full-HP cue WITHOUT a reopen —
// the picker rides SecondaryTargetModal's liveHp tier (per-row useRuntimeValue,
// bucket-first resolveLiveTargetHp). This file is the bucket-side twin the
// combatSummary-row-side owner (live-cs-hp-echo.test.jsx) names. The confirm
// leg pins the f3950317c honesty face: a target refilled to full while the
// picker dwells still refuses at confirm through the host commit lane (one
// call, inline note on the re-armed picker, echo retained) with zero writes.
// Refusal-note rendering itself is owned by refusal-note.test.jsx (both commit
// doors) and not restated here beyond the echo-specific routing.
//
// Runs the REAL useRuntimeState module: the echo is driven through
// setRuntimeObject(..., skipSync=true), the exact adopt-and-notify path the
// SSE echo consumer (applyStoreUpdate) uses. Display echoes must never POST.

import { render, screen, fireEvent, act } from '@testing-library/react';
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

import { setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';

// ── Fixtures ──

const CAMPAIGN = 'test-campaign';
const MONK = 'Disciplined_Monk';
const FIGHTER = 'EvasiveFighter';

const fetchMock = vi.fn(() => Promise.reject(new Error('no network in test')));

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

describe('HandOfHealingModal picker - mid-dwell bucket echo adoption (display-only)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
    seedBucket(MONK, { currentHitPoints: 60, hitPoints: 112, activeConditions: [] });
    seedBucket(FIGHTER, { currentHitPoints: 60, hitPoints: 112, activeConditions: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('radio aria-label adopts an external refill mid-dwell — no reopen, no store writes', () => {
    render(<HandOfHealingModal {...makePendingProps(vi.fn())} />);

    expect(screen.getByRole('radio', { name: `Select ${FIGHTER}, 60 of 112 HP` })).toBeInTheDocument();

    // External tab refills the fighter to full while the picker dwells open.
    seedBucket(FIGHTER, { currentHitPoints: 112, hitPoints: 112, activeConditions: [] });

    // Full refill also arms the vacancy-cue aria segment (fullHpCue, owner
    // ruling 2026-12-18 — run2#3216).
    expect(screen.getByRole('radio', { name: `Select ${FIGHTER}, 112 of 112 HP, At full HP` })).toBeInTheDocument();
    // Untouched targets keep their row snapshot (bucket-first, row fallback).
    expect(screen.getByRole('radio', { name: `Select ${MONK}, 60 of 112 HP` })).toBeInTheDocument();
    // Display-only subscription: the echo wake introduced ZERO store writes.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('an echo-refilled-to-full target still refuses at confirm: one commit call with the refilled target, the note rides the re-armed picker, zero writes (f3950317c holds)', async () => {
    const confirmHeal = vi.fn().mockResolvedValue({ refusal: `${FIGHTER} is already at full HP. No focus spent.` });
    render(<HandOfHealingModal {...makePendingProps(confirmHeal)} />);

    seedBucket(FIGHTER, { currentHitPoints: 112, hitPoints: 112, activeConditions: [] });

    fireEvent.click(screen.getByRole('radio', { name: `Select ${FIGHTER}, 112 of 112 HP, At full HP` }));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));

    // The picker never gates locally: the echo-refreshed row routes the refilled
    // target through the host commit lane exactly once (commit-side honesty).
    expect(confirmHeal).toHaveBeenCalledTimes(1);
    expect(confirmHeal).toHaveBeenCalledWith(FIGHTER);

    const note = await screen.findByText(`${FIGHTER} is already at full HP. No focus spent.`);
    expect(note).toHaveClass('healing-restriction-note');
    // Picker stays open for another choice; no result modal.
    expect(screen.getByText('Choose target for Hand of Healing')).toBeInTheDocument();
    expect(screen.queryByText(/HP restored/)).not.toBeInTheDocument();
    // The re-armed picker KEEPS the echo: the refilled row re-renders with its
    // live values and cue — no snap-back to the mount snapshot on refusal.
    expect(screen.getByRole('radio', { name: `Select ${FIGHTER}, 112 of 112 HP, At full HP` })).toBeInTheDocument();
    // Display + refusal path end to end: zero store writes.
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
