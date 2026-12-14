// @maintained-by-ai 2026-12-12
// Regression: bug-eb-join-empty-combatsummary-silent-fail — handleJoinEncounter
// once pre-wrote the `encounter/joined` campaign-log row BEFORE awaiting
// addMonstersToInitiative with no try/catch, so a rejected join died as an
// unhandled promise rejection with zero GM feedback while the durable log
// claimed a join the board never received. Fix: await the join FIRST; on
// failure log nothing, show the error toast, keep the draft; only on success
// clear + navigate.
// 2026-12-14 (fixpass#74 follow-on): the join leg converged onto the
// single-layer logging canon (c5d784d1f) — the builder wrapper's
// 'Failed to join encounter:' console.error is GONE (the failing layer below
// already owns the one app line: [storage:error] on a network drop, the
// 409-refusal line in encounterToInitiative, or getCombatContext's fetch
// line). This file's console pin flipped from to-have-been-called to the
// silence census, mirroring the delete lane's EncounterModal.delete-close.
// This file owns ONLY the failure lane. The success lane (exact joined-payload
// dispatch, qty propagation, selection cleanup, navigation) is owned by
// EncounterBuilder.additional-interactions.test.jsx; the board-write
// { logEntries } ack window by encounterToInitiative.joined-row-ack-window.test.js.
// Mock setup mirrors those siblings.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import { addMonstersToInitiative } from '../../services/encounters/encounterToInitiative.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';

vi.mock('../../hooks/ui/useMonstersData.js', () => ({
  useMonstersData: vi.fn(),
}));

vi.mock('../../hooks/management/useEncounterManagement.js', async () => {
  const React = await import('react');
  return {
    default: vi.fn(() => {
      const [modalOpen, setModalOpen] = React.useState(false);
      const [modalMode, setModalMode] = React.useState('save');
      return {
        modalOpen,
        modalMode,
        encounters: [],
        loading: false,
        openSaveModal: () => { setModalMode('save'); setModalOpen(true); },
        openLoadModal: vi.fn(),
        closeModal: () => setModalOpen(false),
        saveEncounter: vi.fn(async () => {}),
        updateEncounter: vi.fn(async () => {}),
        loadEncounterData: vi.fn(async () => null),
        deleteEncounterAction: vi.fn(async () => {}),
        renameEncounterAction: vi.fn(async () => {}),
      };
    }),
  };
});

vi.mock('../../services/encounters/encounterToInitiative.js', () => ({
  addMonstersToInitiative: vi.fn(async () => {}),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

vi.mock('../../hooks/runtime/useSyncedState.js', async () => {
  const React = await import('react');
  return {
    useSyncedState: (_key, _runtimeKey, initial) => React.useState(initial),
  };
});

vi.mock('./MonsterCardModal.jsx', () => ({ default: () => null }));

const joinMonsters = [
  { index: 'goblin', name: 'Goblin', xp: 50, challenge_rating: 0.25, type: 'humanoid', environments: ['forest'] },
];

function mountBuilder() {
  // Deep-copy so mutations never bleed between tests.
  useMonstersData.mockReturnValue({
    monsters: joinMonsters.map(m => ({ ...m, environments: [...(m.environments || [])] })),
    loading: false,
  });
  const onJoinEncounter = vi.fn();
  const utils = render(
    <EncounterBuilder campaignName={CAMPAIGN} characters={[{ name: 'Thorin', level: 5 }]} onJoinEncounter={onJoinEncounter} />
  );
  return { ...utils, onJoinEncounter };
}

let consoleErrorSpy;

beforeEach(() => {
  addMonstersToInitiative.mockReset().mockResolvedValue(undefined);
  addEntry.mockReset().mockResolvedValue(undefined);
  consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe('EncounterBuilder — Join Encounter failure honesty', () => {
  it('rejected join shows an error toast, logs NO joined row, and never navigates', async () => {
    // The exact live failure shape: store poisoned to `{}` → the service
    // rejected before the fix (TypeError …reading 'some').
    addMonstersToInitiative.mockRejectedValue(
      new TypeError("Cannot read properties of undefined (reading 'some')"));
    const { onJoinEncounter } = mountBuilder();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Goblin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Join Encounter' }));

    // Honest feedback: visible error toast (was a fully silent unhandled
    // rejection). Single-layer logging census (c5d784d1f, mirrors the delete
    // lane's delete-close errSpy census): the failing layer below the builder
    // owns the one app console line — the builder wrapper logs NOTHING on top.
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Failed to join encounter');
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();

    // NO phantom join: the campaign log never hears about it…
    expect(addEntry).not.toHaveBeenCalled();
    // …the app is not told to navigate, and the draft survives for a retry.
    expect(onJoinEncounter).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Select Goblin' })).toBeChecked();
  });
});