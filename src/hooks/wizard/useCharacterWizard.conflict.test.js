// @maintained-by-ai 2026-12-07
// 409 concurrent-save conflict lane for useCharacterWizard (improve 2026-12-07
// "players author their own characters"): the edit save echoes the load-time
// `updatedAt` stamp, and a flagged 409 (error.conflict — the campaignService
// contract pinned in campaignService.test.js; the server guard itself lives in
// server/routes/campaigns-character.concurrent-save.test.js) arms the in-app
// conflict face — wizard + draft FULLY preserved (fail-CLOSED), the server's
// verbatim copy naming the loss of a Reload, and `Reload list` re-adopting
// server truth (refetch roster, adopt the fresh active character, close the
// wizard). Success-path stamp adoption (the response's fresh `updatedAt` flows
// into local state) is pinned here too, plus the console census: the hook adds
// ZERO console.error lines on a conflict leg.
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/campaign/campaignService.js', () => ({
  createCharacter: vi.fn(),
  updateCharacter: vi.fn(),
}));
vi.mock('../../services/rules/features/mageArmorService.js', () => ({
  endMageArmorOnDonning: vi.fn(async () => true),
}));
vi.mock('../../services/automation/handlers/class-other/elfishLineageHandler.js', () => ({
  stampElfishLineageRuntime: vi.fn(),
}));
vi.mock('../../services/automation/handlers/class-other/fiendishLegacyHandler.js', () => ({
  stampFiendishLegacyRuntime: vi.fn(),
  stampFiendishLegacyAbilityRuntime: vi.fn(),
}));

import { useCharacterWizard } from './useCharacterWizard.js';
import * as campaignService from '../../services/campaign/campaignService.js';

const CONFLICT_COPY = 'Character "TestChar" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const originalConsoleError = console.error;

beforeEach(() => {
  vi.clearAllMocks();
  campaignService.createCharacter.mockResolvedValue({ character: {} });
  campaignService.updateCharacter.mockResolvedValue({ updatedAt: 555 });
  global.fetch = vi.fn();
  console.error = vi.fn();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  console.error = originalConsoleError;
  vi.restoreAllMocks();
});

function renderWizard(campaignName = 'TestCampaign') {
  const setCharacters = vi.fn();
  const setActiveCharacter = vi.fn();
  const getActiveCharacter = vi.fn(() => null);
  const { result } = renderHook(() => useCharacterWizard(campaignName));
  act(() => {
    result.current.setCharacterCallbacks({ setCharacters, setActiveCharacter, getActiveCharacter });
  });
  return { result, setCharacters, setActiveCharacter, getActiveCharacter };
}

function conflictError() {
  const error = new Error(CONFLICT_COPY);
  error.conflict = true;
  return error;
}

async function openEditorAndSave(result, originalCharacter, characterData) {
  act(() => {
    result.current.handleEditCharacter(originalCharacter);
  });
  await act(async () => {
    await result.current.handleEditWizardComplete(characterData);
  });
}

describe('useCharacterWizard — concurrent-save echo and 409 conflict face', () => {
  it('edit save echoes the load-time updatedAt stamp to the service', async () => {
    const { result } = renderWizard();

    await openEditorAndSave(result, { name: 'TestChar', updatedAt: 111 }, { name: 'TestChar' });

    expect(campaignService.updateCharacter).toHaveBeenCalledWith(
      'TestCampaign',
      'TestChar.json',
      { name: 'TestChar', updatedAt: 111 },
      'TestChar.json',
    );
  });

  it('an un-stamped load carries no echo key at all (bootstrap file)', async () => {
    const { result } = renderWizard();

    await openEditorAndSave(result, { name: 'TestChar' }, { name: 'TestChar' });

    expect(campaignService.updateCharacter.mock.calls[0][2]).not.toHaveProperty('updatedAt');
  });

  it('success adopts the server fresh stamp into the active character and roster', async () => {
    const existingCharacters = [{ name: 'TestChar', updatedAt: 111 }];
    const { result, setActiveCharacter, setCharacters } = renderWizard();
    setCharacters.mockImplementation((updater) => updater(existingCharacters));
    campaignService.updateCharacter.mockResolvedValue({ updatedAt: 999 });

    await openEditorAndSave(result, { name: 'TestChar', updatedAt: 111 }, { name: 'TestChar', level: 3 });

    expect(setActiveCharacter).toHaveBeenCalledWith({ name: 'TestChar', level: 3, updatedAt: 999 });
    expect(setCharacters.mock.calls[0][0](existingCharacters)).toEqual([
      { name: 'TestChar', level: 3, updatedAt: 999 },
    ]);
  });

  it('a flagged 409 arms the conflict face: wizard + draft preserved, server copy verbatim, Reload list offered, zero red lines', async () => {
    const { result, setActiveCharacter, setCharacters } = renderWizard();
    campaignService.updateCharacter.mockRejectedValueOnce(conflictError());

    await openEditorAndSave(result, { name: 'TestChar', updatedAt: 111 }, { name: 'TestChar', level: 4 });

    // Fail-CLOSED: editor stays open on the draft, no local adoption.
    expect(result.current.showEditCharacterWizard).toBe(true);
    expect(result.current.editingCharacter).toEqual({ name: 'TestChar', updatedAt: 111 });
    expect(setCharacters).not.toHaveBeenCalled();
    expect(setActiveCharacter).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();

    const dialog = result.current.wizardDialog;
    expect(dialog, 'expected the conflict dialog to be armed').not.toBeNull();
    expect(dialog.props.title).toBe('Save Conflict');
    expect(dialog.props.confirmLabel).toBe('Reload list');
    // The server copy verbatim + the named discard (useReloadGuard precedent).
    expect(dialog.props.children).toContain(CONFLICT_COPY);
    expect(dialog.props.children).toMatch(/discards your unsaved edits/);

    // Console census: the hook adds no red line (the service owns the ONE warn).
    expect(console.error).not.toHaveBeenCalled();
  });

  it('Cancel on the conflict face keeps the wizard and draft fully inert (zero network)', async () => {
    const { result } = renderWizard();
    campaignService.updateCharacter.mockRejectedValueOnce(conflictError());
    await openEditorAndSave(result, { name: 'TestChar', updatedAt: 111 }, { name: 'TestChar', level: 4 });

    act(() => {
      result.current.wizardDialog.props.onCancel();
    });

    expect(result.current.wizardDialog).toBeNull();
    expect(result.current.showEditCharacterWizard).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('Reload list re-adopts server truth: refetches the roster, adopts the fresh active character, closes the wizard', async () => {
    const { result, setActiveCharacter, setCharacters, getActiveCharacter } = renderWizard();
    getActiveCharacter.mockReturnValue({ name: 'TestChar', updatedAt: 111 });
    campaignService.updateCharacter.mockRejectedValueOnce(conflictError());
    const freshChar = { name: 'TestChar', level: 9, updatedAt: 777 };
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ files: ['TestChar.json'] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => freshChar });

    await openEditorAndSave(result, { name: 'TestChar', updatedAt: 111 }, { name: 'TestChar', level: 4 });
    act(() => {
      result.current.wizardDialog.props.onConfirm();
    });
    await act(async () => {});

    expect(global.fetch).toHaveBeenCalledWith('/api/campaigns/TestCampaign');
    expect(global.fetch).toHaveBeenCalledWith('/api/campaigns/TestCampaign/TestChar.json');
    expect(setCharacters).toHaveBeenCalledWith([freshChar]);
    expect(setActiveCharacter).toHaveBeenCalledWith(freshChar);
    expect(result.current.showEditCharacterWizard).toBe(false);
    expect(result.current.editingCharacter).toBeNull();
    expect(console.error).not.toHaveBeenCalled();
  });

  it('a non-conflict save failure keeps the plain Save Failed face (one console.error)', async () => {
    const { result } = renderWizard();
    campaignService.updateCharacter.mockRejectedValueOnce(new Error('Failed to update character: Not Found'));

    await openEditorAndSave(result, { name: 'TestChar' }, { name: 'TestChar' });

    expect(console.error).toHaveBeenCalledWith('Error updating character:', expect.any(Error));
    const dialog = result.current.wizardDialog;
    expect(dialog.props.title).toBe('Save Failed');
    expect(dialog.props.children).toBe('Failed to update character: Not Found');
  });
});
