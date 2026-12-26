// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Campaign-switch seam contract for useCharacterWizard (2026-11-20 reattach bug):
 * the wizard open-flags live on the never-unmounted App, so leaving and
 * re-entering a campaign resurrected a stale session — and the edit wizard,
 * bound to the LIVE activeCharacter, silently re-seeded from the new campaign
 * load (first roster entry). Pins the edit-session lifecycle:
 *  - the captured seed tracks the session (set on open — never from the live
 *    active character, rebound on re-edit, dropped on cancel);
 *  - closeWizards() closes BOTH lanes and drops the captured seed (the seam
 *    App.jsx handleCampaignSelect / back-to-Campaigns invoke);
 *  - a FAILED save keeps the session (flag + seed) bound for retry; the
 *    successful retry closes the session and drops the seed.
 * Owned ELSEWHERE (not restated here): the Save Failed dialog face + fetch-level
 * service wiring (useCharacterWizard.test.js); the 409 conflict face
 * (useCharacterWizard.conflict.test.js); the level-change toll
 * (useCharacterWizard.level-confirm.test.js); the donning seam
 * (useCharacterWizard.donning.test.js).
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useCharacterWizard } from './useCharacterWizard.js';

const originalConsoleError = console.error;

beforeEach(() => {
  global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  console.error = vi.fn();
});

afterEach(() => {
  console.error = originalConsoleError;
});

function createWrapper(campaignName) {
  return () => useCharacterWizard(campaignName);
}

describe('useCharacterWizard - campaign-switch seam (wizard reset + captured edit seed)', () => {
  it('the captured edit seed tracks the session: set on open, rebound on re-edit, dropped on cancel; opening never writes the active-character lane', () => {
    const setActiveCharacter = vi.fn();
    const { result } = renderHook(createWrapper('test-campaign'));
    act(() => {
      result.current.setCharacterCallbacks({ setCharacters: vi.fn(), setActiveCharacter });
    });

    expect(result.current.editingCharacter).toBeNull();
    expect(result.current.showEditCharacterWizard).toBe(false);

    act(() => {
      result.current.handleEditCharacter({ name: 'War_Cleric' });
    });
    expect(result.current.showEditCharacterWizard).toBe(true);
    expect(result.current.editingCharacter).toMatchObject({ name: 'War_Cleric' });

    // Re-editing a DIFFERENT character rebinds the seed (no stale binding).
    act(() => {
      result.current.handleEditCharacter({ name: 'AasimarTest' });
    });
    expect(result.current.editingCharacter).toMatchObject({ name: 'AasimarTest' });

    // A closed session leaves no re-seedable binding.
    act(() => {
      result.current.handleEditWizardCancel();
    });
    expect(result.current.showEditCharacterWizard).toBe(false);
    expect(result.current.editingCharacter).toBeNull();

    // The seed comes ONLY from the clicked character (the reattach bug's root
    // cause): opening the edit lane never touches the live active character.
    expect(setActiveCharacter).not.toHaveBeenCalled();
  });

  it('closeWizards() closes create + edit lanes and drops the captured seed', () => {
    const { result } = renderHook(createWrapper('test-campaign'));

    act(() => {
      result.current.handleAddCharacter();
    });
    act(() => {
      result.current.handleEditCharacter({ name: 'War_Cleric' });
    });
    expect(result.current.showCharacterWizard).toBe(true);
    expect(result.current.showEditCharacterWizard).toBe(true);

    act(() => {
      result.current.closeWizards();
    });

    expect(result.current.showCharacterWizard).toBe(false);
    expect(result.current.showEditCharacterWizard).toBe(false);
    expect(result.current.editingCharacter).toBeNull();
  });

  it('a failed edit save keeps the session bound for retry; the successful retry closes the session and drops the seed', async () => {
    const { result } = renderHook(createWrapper('test-campaign'));
    // Bodyless 404 — the service falls back to its statusText message (the
    // service-side error contract is owned by campaignService.test.js).
    global.fetch = vi.fn(async () => ({ ok: false, status: 404, statusText: 'Not Found' }));

    act(() => {
      result.current.setCharacterCallbacks({ setCharacters: vi.fn(), setActiveCharacter: vi.fn() });
    });
    act(() => {
      result.current.handleEditCharacter({ name: 'War_Cleric', level: 8 });
    });

    // FAILED save: the session stays bound to its target (fail-CLOSED, retryable).
    await act(async () => {
      await result.current.handleEditWizardComplete({ name: 'War_Cleric', level: 8 });
    });
    expect(result.current.showEditCharacterWizard).toBe(true);
    expect(result.current.editingCharacter).toMatchObject({ name: 'War_Cleric' });

    // Dismiss the armed Save Failed face (the real UI's only path to a retry;
    // the dialog's copy is pinned in useCharacterWizard.test.js), then retry
    // against a healthy server.
    act(() => {
      result.current.wizardDialog.props.onConfirm();
    });
    global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    await act(async () => {
      await result.current.handleEditWizardComplete({ name: 'War_Cleric', level: 8 });
    });

    expect(result.current.showEditCharacterWizard).toBe(false);
    expect(result.current.editingCharacter).toBeNull();
  });
});