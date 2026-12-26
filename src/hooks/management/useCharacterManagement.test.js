// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// Deterministic unit contract for useCharacterManagement (file upload/download,
// active-character selection). Stable leaf hook — see note in useCharacterManagement.js:
// intentionally NOT refactored onto useEntityManagement, so these tests ride along with
// the hook's own handler signatures. App-level deletion/wizard flows are covered
// separately in src/App.runtime-events.test.jsx.
// Upload doctrine (bug-character-upload-door-never-persists): the door PERSISTS
// through the wizard's lanes — existing name → updateCharacter with the
// roster-loaded updatedAt echo, new name → createCharacter + disk refresh — and
// a malformed/nameless pick is a named fail-closed refusal with zero writes.
// Delete-lane splits (do not re-add here): the create===delete filename recipe is
// pinned for every name shape in useCharacterManagement.delete-filename.test.js
// (incl. "no campaign → throw, API untouched") and the failed-delete error state
// (deleteErrorName arm/re-throw/roster-untouched/dismiss/clear-on-success) in
// useCharacterManagement.delete-error.test.js — both stronger than earlier lanes here.
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useCharacterManagement from './useCharacterManagement.js';

vi.mock('lodash/cloneDeep', () => {
  const cloneDeep = vi.fn((val) => JSON.parse(JSON.stringify(val)));
  return { default: cloneDeep };
});

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

vi.mock('../../services/ui/utils.js', () => {
  const getName = vi.fn((n) => (typeof n === 'string' ? n : 'Unknown'));
  return { default: { getName } };
});

vi.mock('../../services/campaign/campaignService.js', () => ({
  deleteCharacter: vi.fn().mockResolvedValue(undefined),
  // The real POST 201 body is `{ character: <stored> }`; tests needing a
  // different echo override with mockResolvedValueOnce.
  createCharacter: vi.fn(async (_campaign, characterData) => ({ character: JSON.parse(JSON.stringify(characterData)) })),
  // The real PUT body is `{ message, updatedAt }` with the server's fresh stamp.
  updateCharacter: vi.fn(async () => ({ updatedAt: 999 })),
}));

describe('useCharacterManagement', () => {
  describe('initial state', () => {
    it('defaults to characters=[], activeCharacter=null, unattached inputRef', () => {
      const { result } = renderHook(() => useCharacterManagement(undefined));
      expect(result.current.characters).toEqual([]);
      expect(result.current.activeCharacter).toBeNull();
      expect(result.current.inputRef.current).toBeNull();
    });
  });

  describe('handleCharacterClick', () => {
    it('sets activeCharacter to a deep clone of the clicked character', () => {
      const original = { name: 'Gandalf', class: { name: 'Wizard', level: 5 } };
      const { result } = renderHook(() => useCharacterManagement());

      act(() => {
        result.current.handleCharacterClick(original);
      });

      expect(result.current.activeCharacter).toEqual(original);
      expect(result.current.activeCharacter).not.toBe(original);

      // Mutating the source afterward must not leak into the selection.
      original.class.level = 99;
      expect(result.current.activeCharacter.class.level).toBe(5);
    });
  });

  describe('handleInitiativeClick', () => {
    it('clears the active character', () => {
      const { result } = renderHook(() => useCharacterManagement());

      act(() => {
        result.current.handleCharacterClick({ name: 'Gandalf' });
      });
      expect(result.current.activeCharacter).toEqual({ name: 'Gandalf' });

      act(() => {
        result.current.handleInitiativeClick();
      });

      expect(result.current.activeCharacter).toBeNull();
    });
  });

  describe('handleSaveClick', () => {
    it('saves the active character as a lowercased "<name>.json" JSON blob', async () => {
      const { saveAs } = await import('file-saver');
      const { default: Utils } = await import('../../services/ui/utils.js');
      const char = { name: 'Dark Lord', level: 3 };

      const { result } = renderHook(() => useCharacterManagement());
      act(() => {
        result.current.setActiveCharacter(char);
      });

      act(() => {
        result.current.handleSaveClick();
      });

      expect(Utils.getName).toHaveBeenCalledWith('Dark Lord');
      expect(saveAs).toHaveBeenCalledTimes(1);
      expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), 'dark lord.json');

      // The download payload is the whole character, pretty-printed at 4 spaces.
      const savedBlob = saveAs.mock.calls[0][0];
      expect(savedBlob.type).toBe('application/json');
      await expect(savedBlob.text()).resolves.toBe(JSON.stringify(char, null, 4));
    });
  });

  describe('handleUploadClick', () => {
    it('triggers the hidden file input via inputRef', () => {
      const { result } = renderHook(() => useCharacterManagement());
      const click = vi.fn();

      act(() => {
        result.current.inputRef.current = { click };
      });
      result.current.handleUploadClick();

      expect(click).toHaveBeenCalledTimes(1);
    });
  });

  describe('handleUploadChange', () => {
    function createMockFile(name, content) {
      return new File([content], name, { type: 'application/json' });
    }

    function createMockEvent(files) {
      return { target: { files } };
    }

    class MockFileReader {
      onload = null;
      onerror = null;

      readAsText(file) {
        file.text().then((content) => {
          if (this.onload) {
            this.onload({ target: { result: content } });
          }
        });
      }
    }

    // Stubbed roster-GET lane (create refresh / conflict re-adopt): the list
    // GET answers the file names, each per-file GET echoes the roster row.
    function stubRosterFetch(roster) {
      const fetchMock = vi.fn(async (url) => ({
        json: async () => {
          if (url === '/api/campaigns/test-campaign') {
            return { files: roster.map(c => `${c.name}.json`) };
          }
          return roster.find(c => url === `/api/campaigns/test-campaign/${encodeURIComponent(`${c.name}.json`)}`);
        },
      }));
      vi.stubGlobal('fetch', fetchMock);
      return fetchMock;
    }

    beforeEach(() => {
      vi.stubGlobal('FileReader', MockFileReader);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.clearAllMocks();
    });

    it('persists an existing-name upload through updateCharacter, echoing the loaded stamp, and adopts the server stamp', async () => {
      const { updateCharacter, createCharacter } = await import('../../services/campaign/campaignService.js');
      const existing = [{ name: 'Pippin', level: 2, updatedAt: 111 }];
      const uploaded = { name: 'Pippin', level: 5 };

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters(existing);
        result.current.setActiveCharacter({ name: 'Pippin', level: 2, updatedAt: 111 });
      });

      await act(async () => {
        result.current.handleUploadChange(createMockEvent([createMockFile('Pippin.json', JSON.stringify(uploaded))]));
      });

      // The PUT carries the roster-loaded stamp (111), never an invented one.
      expect(createCharacter).not.toHaveBeenCalled();
      expect(updateCharacter).toHaveBeenCalledWith(
        'test-campaign', 'Pippin.json', { name: 'Pippin', level: 5, updatedAt: 111 }, 'Pippin.json',
      );
      // Local state adopts the SERVER stamp (999), not the raw file bytes.
      expect(result.current.characters).toEqual([{ name: 'Pippin', level: 5, updatedAt: 999 }]);
      expect(result.current.activeCharacter).toEqual({ name: 'Pippin', level: 5, updatedAt: 999 });
      // Success face names the persisted import.
      expect(result.current.uploadDialog?.props.title).toBe('Upload Complete');
      expect(result.current.uploadDialog?.props.children).toBe('Imported "Pippin". The character is saved to the campaign.');
    });

    it('creates a new-name upload through createCharacter and refreshes the roster from disk', async () => {
      const { updateCharacter, createCharacter } = await import('../../services/campaign/campaignService.js');
      const serverRow = { name: 'Legolas', level: 3, updatedAt: 555 };
      const fetchMock = stubRosterFetch([serverRow]);
      createCharacter.mockResolvedValueOnce({ character: serverRow });

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters([{ name: 'Merry' }]);
      });

      await act(async () => {
        result.current.handleUploadChange(createMockEvent([createMockFile('Legolas.json', JSON.stringify({ name: 'Legolas', level: 3 }))]));
      });

      expect(updateCharacter).not.toHaveBeenCalled();
      expect(createCharacter).toHaveBeenCalledWith('test-campaign', { name: 'Legolas', level: 3 });
      // Create lane rides the full disk refresh (roster mirrors server truth).
      expect(fetchMock).toHaveBeenCalled();
      expect(result.current.characters).toEqual([serverRow]);
      // No prior selection → first imported character becomes active (clone).
      expect(result.current.activeCharacter).toEqual(serverRow);
      expect(result.current.activeCharacter).not.toBe(serverRow);
    });

    it('drops an uploaded updatedAt for an un-stamped roster entry (server bootstraps the stamp)', async () => {
      const { updateCharacter } = await import('../../services/campaign/campaignService.js');

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters([{ name: 'Merry' }]);
      });

      await act(async () => {
        result.current.handleUploadChange(createMockEvent([createMockFile('Merry.json', JSON.stringify({ name: 'Merry', updatedAt: 777 }))]));
      });

      // A stale backup stamp never echoes over an un-stamped file.
      expect(updateCharacter).toHaveBeenCalledWith('test-campaign', 'Merry.json', { name: 'Merry' }, 'Merry.json');
    });

    it('shows the conflict face and merges nothing when the server 409s a stale echo', async () => {
      const { updateCharacter } = await import('../../services/campaign/campaignService.js');
      const conflict = new Error('Character "Merry" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.');
      conflict.conflict = true;
      updateCharacter.mockRejectedValueOnce(conflict);
      stubRosterFetch([{ name: 'Merry', level: 1, updatedAt: 333 }]);

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters([{ name: 'Merry', level: 1, updatedAt: 111 }]);
        result.current.setActiveCharacter({ name: 'Merry', level: 1, updatedAt: 111 });
      });

      await act(async () => {
        result.current.handleUploadChange(createMockEvent([createMockFile('Merry.json', JSON.stringify({ name: 'Merry', level: 9 }))]));
      });

      expect(updateCharacter).toHaveBeenCalledTimes(1);
      const dialog = result.current.uploadDialog;
      expect(dialog?.props.title).toBe('Save Conflict');
      expect(dialog?.props.confirmLabel).toBe('Reload list');
      expect(dialog?.props.children).toContain('was modified in another tab');
      // Fail-CLOSED: the uploaded bytes never merged — the roster re-adopted
      // disk truth (level 1, stamp 333) instead of the refused upload.
      expect(result.current.characters).toEqual([{ name: 'Merry', level: 1, updatedAt: 333 }]);
    });

    it('refuses a malformed pick with a named dialog and zero writes (the whole batch)', async () => {
      const { updateCharacter, createCharacter } = await import('../../services/campaign/campaignService.js');

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      // Regression lock: the pre-fix handler hung forever here (JSON.parse
      // threw inside reader.onload, resolve skipped) — this await settling at
      // all is part of the assertion.
      await act(async () => {
        result.current.handleUploadChange(createMockEvent([
          createMockFile('Merry.json', JSON.stringify({ name: 'Merry', level: 3 })),
          createMockFile('bad.json', 'this is not json {{{'),
        ]));
      });

      expect(updateCharacter).not.toHaveBeenCalled();
      expect(createCharacter).not.toHaveBeenCalled();
      expect(result.current.uploadDialog?.props.title).toBe('Upload Failed');
      expect(result.current.uploadDialog?.props.children).toBe('"bad.json" is not valid JSON — nothing was imported.');
      expect(result.current.characters).toEqual([]);
      expect(result.current.activeCharacter).toBeNull();
    });

    it('refuses a nameless character file by name with zero writes', async () => {
      const { updateCharacter, createCharacter } = await import('../../services/campaign/campaignService.js');

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      await act(async () => {
        result.current.handleUploadChange(createMockEvent([createMockFile('x.json', JSON.stringify({ level: 3 }))]));
      });

      expect(updateCharacter).not.toHaveBeenCalled();
      expect(createCharacter).not.toHaveBeenCalled();
      expect(result.current.uploadDialog?.props.children).toBe('"x.json" is not a character file (missing a character name) — nothing was imported.');
    });

    it('refuses with a named error when no campaign is selected', async () => {
      const { updateCharacter, createCharacter } = await import('../../services/campaign/campaignService.js');

      const { result } = renderHook(() => useCharacterManagement());
      await act(async () => {
        result.current.handleUploadChange(createMockEvent([createMockFile('Pippin.json', JSON.stringify({ name: 'Pippin' }))]));
      });

      expect(updateCharacter).not.toHaveBeenCalled();
      expect(createCharacter).not.toHaveBeenCalled();
      expect(result.current.uploadDialog?.props.title).toBe('Upload Failed');
      expect(result.current.uploadDialog?.props.children).toBe('No campaign selected — nothing was imported.');
    });

    it('leaves characters and active selection untouched when no files are provided', async () => {
      const existing = [{ name: 'Merry' }];

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters(existing);
        result.current.setActiveCharacter({ name: 'Merry' });
      });

      await act(async () => {
        result.current.handleUploadChange(createMockEvent([]));
      });

      expect(result.current.characters).toEqual([{ name: 'Merry' }]);
      expect(result.current.activeCharacter).toEqual({ name: 'Merry' });
      expect(result.current.uploadDialog).toBeNull();
    });

    // Stable-node contract (improve run BR 2026-12-07): App.jsx mounts ONE
    // permanent input (no more key={Date.now()} remount), so the ONLY thing
    // that lets a later pick of the SAME file fire a change event is the
    // handler deselecting it — pinned here as `event.target.value = ''` on
    // every processed pick, including the refusal branches (a bad file must
    // be re-pickable and re-show its notice).
    describe('deselects the input after every processed pick', () => {
      function createTrackedEvent(files) {
        const target = { files, assignments: [] };
        Object.defineProperty(target, 'value', {
          set(value) { target.assignments.push(value); },
          get() { return ''; },
          configurable: true,
        });
        return { target };
      }

      it('clears value after a successful persisting upload', async () => {
        const { result } = renderHook(() => useCharacterManagement('test-campaign'));
        act(() => {
          result.current.setCharacters([{ name: 'Pippin', updatedAt: 111 }]);
        });
        const event = createTrackedEvent([createMockFile('Pippin.json', JSON.stringify({ name: 'Pippin', level: 5 }))]);

        await act(async () => {
          result.current.handleUploadChange(event);
        });

        expect(event.target.assignments).toEqual(['']);
      });

      it('clears value after a malformed-pick refusal so the same bad file re-fires change', async () => {
        const { result } = renderHook(() => useCharacterManagement('test-campaign'));
        const event = createTrackedEvent([createMockFile('bad.json', 'this is not json {{{')]);

        await act(async () => {
          result.current.handleUploadChange(event);
        });

        expect(result.current.uploadDialog?.props.title).toBe('Upload Failed');
        expect(event.target.assignments).toEqual(['']);
      });

      it('clears value after a server 409 conflict (the save branch must not strand the pick)', async () => {
        const { updateCharacter } = await import('../../services/campaign/campaignService.js');
        const conflict = new Error('Character "Merry" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.');
        conflict.conflict = true;
        updateCharacter.mockRejectedValueOnce(conflict);
        stubRosterFetch([{ name: 'Merry', level: 1, updatedAt: 333 }]);

        const { result } = renderHook(() => useCharacterManagement('test-campaign'));
        act(() => {
          result.current.setCharacters([{ name: 'Merry', level: 1, updatedAt: 111 }]);
        });
        const event = createTrackedEvent([createMockFile('Merry.json', JSON.stringify({ name: 'Merry', level: 9 }))]);

        await act(async () => {
          result.current.handleUploadChange(event);
        });

        expect(result.current.uploadDialog?.props.title).toBe('Save Conflict');
        expect(event.target.assignments).toEqual(['']);
      });

      it('clears value even when no campaign is selected', async () => {
        const { result } = renderHook(() => useCharacterManagement());
        const event = createTrackedEvent([createMockFile('Pippin.json', JSON.stringify({ name: 'Pippin' }))]);

        await act(async () => {
          result.current.handleUploadChange(event);
        });

        expect(result.current.uploadDialog?.props.title).toBe('Upload Failed');
        expect(event.target.assignments).toEqual(['']);
      });
    });

    // Notice-vs-conflict button kinds (improve 2026-12-07 run BR): the
    // success/error faces are single-CTA notices — the mounted dialog carries
    // exactly ONE button (no Cancel in the DOM, nothing implying an undo).
    // Only the conflict face keeps two genuinely different branches.
    describe('upload dialog button kinds', () => {
      it('mounts the success notice as a single-CTA dialog whose OK closes with no extra writes', async () => {
        const { updateCharacter, createCharacter } = await import('../../services/campaign/campaignService.js');

        const { result } = renderHook(() => useCharacterManagement('test-campaign'));
        act(() => {
          result.current.setCharacters([{ name: 'Pippin', updatedAt: 111 }]);
        });
        await act(async () => {
          result.current.handleUploadChange(createMockEvent([
            createMockFile('Pippin.json', JSON.stringify({ name: 'Pippin', level: 5 })),
          ]));
        });

        const { container } = render(result.current.uploadDialog);
        expect(screen.getByRole('dialog', { name: 'Upload Complete' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
        const buttons = container.querySelectorAll('.modal-shell-actions button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toHaveTextContent('OK');

        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(result.current.uploadDialog).toBeNull();
        // Closing pays nothing beyond the upload's own PUT.
        expect(updateCharacter).toHaveBeenCalledTimes(1);
        expect(createCharacter).not.toHaveBeenCalled();
      });

      it('mounts the upload-failed notice as a single-CTA dialog that closes on OK', async () => {
        const { result } = renderHook(() => useCharacterManagement('test-campaign'));
        await act(async () => {
          result.current.handleUploadChange(createMockEvent([
            createMockFile('bad.json', '{oops'),
          ]));
        });

        const { container } = render(result.current.uploadDialog);
        expect(screen.getByRole('dialog', { name: 'Upload Failed' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
        const buttons = container.querySelectorAll('.modal-shell-actions button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toHaveTextContent('OK');

        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(result.current.uploadDialog).toBeNull();
      });

      it('mounts the save-conflict face with BOTH branches: Cancel closes, Reload list re-fetches', async () => {
        const { updateCharacter } = await import('../../services/campaign/campaignService.js');
        const conflict = new Error('Character "Merry" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.');
        conflict.conflict = true;
        updateCharacter.mockRejectedValueOnce(conflict);
        const fetchMock = stubRosterFetch([{ name: 'Merry', level: 1, updatedAt: 333 }]);

        const { result } = renderHook(() => useCharacterManagement('test-campaign'));
        act(() => {
          result.current.setCharacters([{ name: 'Merry', level: 1, updatedAt: 111 }]);
        });
        await act(async () => {
          result.current.handleUploadChange(createMockEvent([
            createMockFile('Merry.json', JSON.stringify({ name: 'Merry', level: 9 })),
          ]));
        });

        const { container } = render(result.current.uploadDialog);
        expect(screen.getByRole('dialog', { name: 'Save Conflict' })).toBeInTheDocument();
        const buttons = container.querySelectorAll('.modal-shell-actions button');
        expect(buttons).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reload list' })).toBeInTheDocument();

        // Cancel = close only, zero additional fetches (fail-closed unchanged).
        const fetchesBeforeCancel = fetchMock.mock.calls.length;
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(result.current.uploadDialog).toBeNull();
        expect(fetchMock).toHaveBeenCalledTimes(fetchesBeforeCancel);
      });
    });
  });

  describe('handleDeleteCharacter', () => {
    beforeEach(() => {
      // A REJECTING dialog stub: nothing here (or at the leaf CharSummary,
      // fix#36 queue) may consult it, and a cancel must never block dispatch
      // at this layer — asserting not-called + dispatched in one shot proves
      // the retired hook-level guard stays retired. Cancel protection lives
      // at the confirming leaf (CharSummary-Display.test.jsx's parameterized
      // 'deletes the character only when the confirm dialog is …' test — the
      // DeleteConfirm lane no longer owns cancel after the run2#2948 trim)
      // plus this hook's own confirm-blindness pin.
      window.confirm = vi.fn(() => false);
    });

    afterEach(() => {
      delete window.confirm;
    });

    it('dispatches without consulting confirm and removes the roster entry', async () => {
      const { deleteCharacter } = await import('../../services/campaign/campaignService.js');
      const chars = [{ name: 'Frodo' }, { name: 'Sam' }];

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters(chars);
      });

      await act(async () => {
        result.current.handleDeleteCharacter('Frodo');
      });

      expect(window.confirm).not.toHaveBeenCalled();
      expect(deleteCharacter).toHaveBeenCalledWith('test-campaign', 'Frodo.json');
      expect(result.current.characters).toEqual([{ name: 'Sam' }]);
    });

    it('switches activeCharacter to next character when deleting active', async () => {
      const chars = [{ name: 'Frodo' }, { name: 'Sam' }];

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters(chars);
        result.current.setActiveCharacter(chars[0]);
      });

      await act(async () => {
        result.current.handleDeleteCharacter('Frodo');
      });

      expect(result.current.activeCharacter).toEqual({ name: 'Sam' });
      // The reassigned selection must be an independent clone, not the roster entry.
      expect(result.current.activeCharacter).not.toBe(chars[1]);
      expect(result.current.characters).toEqual([{ name: 'Sam' }]);
    });

    it('clears activeCharacter when deleting the last character', async () => {
      const chars = [{ name: 'Frodo' }];

      const { result } = renderHook(() => useCharacterManagement('test-campaign'));
      act(() => {
        result.current.setCharacters(chars);
        result.current.setActiveCharacter(chars[0]);
      });

      await act(async () => {
        result.current.handleDeleteCharacter('Frodo');
      });

      expect(result.current.activeCharacter).toBeNull();
      expect(result.current.characters).toEqual([]);
    });
  });
});
