// NOTE: This hook has a completely different shape (file upload/download, active character
// selection) and is not refactored to useEntityManagement.
import { useCallback, useRef, useState, createElement } from 'react';
import cloneDeep from 'lodash/cloneDeep';
import { saveAs } from 'file-saver';
import * as campaignService from '../../services/campaign/campaignService.js';
import { characterFileName, normalizeCharacterName } from '../../services/campaign/characterFileName.js';
import { normalizeCharacterSpellList } from '../../services/character/spellNameNormalization.js';
import utils from '../../services/ui/utils.js';
import DeleteConfirmModal from '../../components/common/DeleteConfirmModal.jsx';

// Read one picked file to text. A failed read must REJECT (never strand the
// awaiting loop): the pre-fix handler parsed INSIDE reader.onload, so a
// malformed file threw an uncaught SyntaxError there, resolve was skipped,
// and the handler waited forever on a promise that could never settle.
function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (evt) => resolve(evt.target.result);
    reader.onerror = () => reject(reader.error || new Error('the file could not be read'));
    reader.readAsText(file);
  });
}

// Read + parse EVERY picked file (fail-closed pre-flight): returns the parsed
// character list plus a named refusal line per bad file, so one malformed
// pick rejects the whole batch BEFORE any write fires.
async function readAndParseUploads(files) {
  const uploads = [];
  const rejected = [];
  for (const file of files) {
    let parsed;
    try {
      parsed = JSON.parse(await readFileText(file));
    } catch (error) {
      rejected.push(error instanceof SyntaxError
        ? `"${file.name}" is not valid JSON`
        : `"${file.name}" could not be imported (${error.message})`);
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !normalizeCharacterName(parsed.name)) {
      rejected.push(`"${file.name}" is not a character file (missing a character name)`);
      continue;
    }
    uploads.push(parsed);
  }
  return { uploads, rejected };
}

// Pure roster-delete updater factory (re-invocation hazard pin): React may
// re-invoke state updaters (concurrent rendering / StrictMode dev
// double-invoke), so the updater handed to setCharacters MUST compute and
// RETURN the next roster only — zero side effects. The active-character
// reassignment is a sequential setActiveCharacter call OUTSIDE the updater
// (handleDeleteCharacter), never inside it. Exported so the purity pin can
// invoke the exact updater the hook wires in.
export function rosterDeleteUpdater(characterName) {
  return (prev) => prev.filter(char => char.name !== characterName);
}

function useCharacterManagement(campaignName) {
  const [characters, setCharacters] = useState([]);
  const [activeCharacter, setActiveCharacter] = useState(null);
  // Ephemeral UI error state (display-flag category, NOT game state — see the
  // server-first doctrine): name of the character whose last DELETE failed, so
  // the roster can surface the failure inline (the alert alone is transient and
  // the name-filtered delete-SSE mirror cannot see a failed delete). Cleared on
  // the next successful delete or explicit dismiss.
  const [deleteErrorName, setDeleteErrorName] = useState(null);
  const inputRef = useRef(null);

  // Upload-door feedback face (display-only, never game state): the sheet
  // lane's in-app dialog family (Item 7 native-dialog retirement, mirrors the
  // useCharacterWizard wizardDialog toll) — kind 'error' (named parse/save
  // refusals), 'conflict' (server 409 concurrent-edit guard, offers the
  // planner-family "Reload list" recovery) or 'success' (the import actually
  // persisted). Null when idle.
  const [uploadNotice, setUploadNotice] = useState(null);
  const closeUploadNotice = useCallback(() => setUploadNotice(null), []);

  // Roster refetch straight from disk truth (mirrors useCharacterWizard's
  // refetchCharacters — shared by the create-lane refresh, the post-refusal
  // re-adoption, and the conflict "Reload list" recovery).
  const refetchCharacters = useCallback(async () => {
    const encodedCampaign = encodeURIComponent(campaignName);
    const characterFiles = await fetch(`/api/campaigns/${encodedCampaign}`).then(res => res.json()).then(data => data.files);
    return Promise.all(
      characterFiles.map(file => fetch(`/api/campaigns/${encodedCampaign}/${encodeURIComponent(file)}`).then(res => res.json()))
    );
  }, [campaignName]);

  // "Reload list" on the conflict face (wizard pattern): re-adopt server truth
  // for the roster and the open sheet — the dialog named that loss up front.
  // Cancel closes the dialog only; the never-merged upload simply never lands.
  const handleUploadConflictReload = useCallback(() => {
    setUploadNotice(null);
    refetchCharacters().then((newCharacters) => {
      setCharacters(newCharacters);
      setActiveCharacter(prev => {
        if (!prev) return prev;
        const fresh = newCharacters.find(char => char.name === prev.name);
        return fresh ? cloneDeep(fresh) : prev;
      });
    }).catch((error) => {
      console.error('Error reloading character roster:', error);
      setUploadNotice({ kind: 'error', message: error.message });
    });
  }, [refetchCharacters]);

  const uploadDialog = uploadNotice
    ? uploadNotice.kind === 'conflict'
      ? createElement(DeleteConfirmModal, {
          titleId: 'upload-save-conflict-title',
          title: 'Save Conflict',
          confirmLabel: 'Reload list',
          onCancel: closeUploadNotice,
          onConfirm: handleUploadConflictReload,
        }, `${uploadNotice.message} Reloading re-adopts the saved character and discards the uploaded copy of it.`)
      : uploadNotice.kind === 'success'
        ? createElement(DeleteConfirmModal, {
            titleId: 'upload-complete-title',
            title: 'Upload Complete',
            confirmLabel: 'OK',
            // Single-CTA notice (improve run BR): the import already landed —
            // a Cancel here would imply an undo that does not exist.
            // hideCancel drops it from the DOM; onCancel still answers
            // Escape / backdrop close.
            hideCancel: true,
            onCancel: closeUploadNotice,
            onConfirm: closeUploadNotice,
          }, uploadNotice.message)
        : createElement(DeleteConfirmModal, {
            titleId: 'upload-failed-title',
            title: 'Upload Failed',
            confirmLabel: 'OK',
            // Single-CTA notice: the refusal already happened, nothing to undo.
            hideCancel: true,
            onCancel: closeUploadNotice,
            onConfirm: closeUploadNotice,
          }, uploadNotice.message)
    : null;

  const handleCharacterClick = (character) => {
    setActiveCharacter(cloneDeep(character));
  };

  const handleInitiativeClick = () => {
    setActiveCharacter(null);
  };

  // Thin wrapper around the import body (improve run BR 2026-12-07): the
  // hidden input is ONE stable DOM node (the App render no longer remounts it
  // with key={Date.now()}), so the change handler must fully deselect it
  // after every pick — otherwise re-picking the SAME file fires no change
  // event at all (value unchanged). The `finally` covers EVERY exit: the
  // success face, each fail-closed refusal, and the save/conflict branch, so
  // a bad file can be re-picked and re-surfaces its named notice.
  const handleUploadChange = async (event) => {
    try {
      await processUpload(event);
    } finally {
      event.target.value = '';
    }
  };

  const processUpload = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;
    if (!campaignName) {
      setUploadNotice({ kind: 'error', message: 'No campaign selected — nothing was imported.' });
      return;
    }

    // Read + parse every file BEFORE writing any (fail-closed): a bad pick is
    // refused with a named, visible copy — the pre-fix legs fired zero
    // requests and showed zero feedback.
    const { uploads, rejected } = await readAndParseUploads(files);
    if (rejected.length > 0) {
      setUploadNotice({ kind: 'error', message: `${rejected.join('; ')} — nothing was imported.` });
      return;
    }

    // Persist every parsed character through the same origin-neutral routes
    // the wizard save rides (owner ruling 2026-12-07: Upload is a player
    // daily lane — the sheet must only ever adopt bytes that survived to
    // disk). Local-state-only adoption here used to fake a successful import
    // that died silently on reload.
    const saved = [];
    let created = false;
    try {
      for (const character of uploads) {
        // Mirror the server's display-name normalization (wizard law): the
        // PUT URL, the stored name, and local state all agree on one spelling.
        // PP23/#25 boundary hygiene rides the same seam: entered spell names
        // normalize to canonical spellings against the character's own ruleset
        // master list (unknown/homebrew names pass through byte-identical).
        const payload = await normalizeCharacterSpellList({ ...character, name: normalizeCharacterName(character.name) });
        const existing = characters.find(char => char.name === payload.name);
        if (existing) {
          // Concurrent-save echo (campaigns-character.js PUT guard, 4956e44b6):
          // send the stamp THIS client loaded with its roster entry — never
          // the uploaded file's (possibly stale backup) stamp — so the server
          // can refuse a blind overwrite of an edit made elsewhere. An
          // un-stamped roster entry simply carries no echo (the server
          // accepts and bootstraps the stamp on that first guarded write).
          if (typeof existing.updatedAt === 'number') payload.updatedAt = existing.updatedAt;
          else delete payload.updatedAt;
          const fileName = characterFileName(payload.name);
          const result = await campaignService.updateCharacter(campaignName, fileName, payload, fileName);
          // Adopt the server's fresh stamp (the accepted PUT re-stamped the
          // file) so the next save from this tab never pays a false conflict.
          saved.push({ ...payload, updatedAt: result.updatedAt });
        } else {
          // New-name import: create lane. Any stamp riding the uploaded bytes
          // belongs to a different file — the server bootstraps its own.
          delete payload.updatedAt;
          const result = await campaignService.createCharacter(campaignName, payload);
          saved.push(result.character);
          created = true;
        }
      }
    } catch (error) {
      // The campaignService leg owns the ONE console line per failed save
      // (conflict warn / error) — this layer owns the user-visible face only.
      // A 409 conflict (error.conflict) shows the Reload list recovery,
      // fail-CLOSED: nothing from the refused file was ever merged locally.
      if (error.conflict) {
        setUploadNotice({ kind: 'conflict', message: error.message });
      } else {
        setUploadNotice({ kind: 'error', message: error.message });
      }
      // Files persisted before the refusal (batch of several) must still
      // mirror honestly — re-adopt disk truth for the roster.
      refetchCharacters().then(setCharacters).catch((refreshError) => {
        console.error('Error refreshing character roster after upload:', refreshError);
      });
      return;
    }

    // Adopt from the SERVER responses (the accepted PUT/POST bodies), never
    // the raw file bytes — merge-by-name in place, new names appended, then
    // the active-selection rules the door has always had.
    const savedFor = (list) => list.map(char => {
      const uploaded = saved.find(uc => uc.name === char.name);
      return uploaded || char;
    });
    setCharacters((prevCharacters) => {
      const updatedCharacters = savedFor(prevCharacters);
      const existingNames = new Set(updatedCharacters.map(char => char.name));
      const newCharacters = saved.filter(char => !existingNames.has(char.name));
      updatedCharacters.push(...cloneDeep(newCharacters));
      return updatedCharacters;
    });
    setActiveCharacter((prevActiveCharacter) => {
      if (prevActiveCharacter) {
        const updatedActive = saved.find(uc => uc.name === prevActiveCharacter.name);
        return updatedActive ? cloneDeep(updatedActive) : prevActiveCharacter;
      }
      if (saved.length > 0) {
        return cloneDeep(saved[0]);
      }
      return prevActiveCharacter;
    });
    if (created) {
      // Create lane: full disk refresh (wizard create pattern) so the roster
      // mirrors exactly what the server stored.
      try {
        setCharacters(await refetchCharacters());
      } catch (refreshError) {
        // The create DID persist; the merge above already carries the server's
        // 201 body — a failed refresh GET only costs the full re-listing.
        console.error('Error refreshing character roster after upload:', refreshError);
      }
    }
    const names = saved.map(char => `"${char.name}"`).join(', ');
    setUploadNotice({
      kind: 'success',
      message: `Imported ${names}. ${saved.length === 1 ? 'The character is' : 'The characters are'} saved to the campaign.`,
    });
  };

  const handleSaveClick = async () => {
    let fileName = `${utils.getName(activeCharacter.name)}.json`;
    fileName = fileName.toLowerCase();
    const json = JSON.stringify(activeCharacter, null, 4);
    const blob = new Blob([json], { type: 'application/json' });
    saveAs(blob, fileName);
  };

  const handleUploadClick = () => {
    inputRef.current.click();
  };

  // Fix#36-queue: no confirm here — the leaf CharSummary owns the single
  // delete prompt (:626, generic house message). This is a straight
  // dispatcher mirroring the App.jsx :598 wrapper above it; confirming at
  // both layers stacked two dialogs per click. House pattern: leaf
  // components confirm at the click point (Notes, Factions, Sessions,
  // Quests, Settlements, NPCs, PartyInventory, CharSummary). Sole production
  // caller is that wrapper, always reached through the confirming leaf.
  const handleDeleteCharacter = async (characterName) => {
    // Any DELETE failure (404-mocked or otherwise) records the character name
    // for the sidebar's inline roster error, then RE-THROWS so the App.jsx
    // wrapper keeps owning the user-visible alert (service still owns the
    // single console.error + "Failed to delete character: " prefix).
    try {
      if (!campaignName) throw new Error('No campaign selected');

      await campaignService.deleteCharacter(campaignName, characterFileName(characterName));

      // Pure functional updater (React may re-invoke it — concurrent rendering
      // / StrictMode): it computes and RETURNS the next roster only. The
      // active-character reassignment is a sequential setter call OUTSIDE the
      // updater — never inside it (purity pinned by the re-invocation hazard
      // pin in useCharacterManagement.test.js). The switch decision reads the
      // same render's roster/active pair the old nested call saw.
      const withoutDeleted = rosterDeleteUpdater(characterName);
      setCharacters(withoutDeleted);
      if (activeCharacter && activeCharacter.name === characterName) {
        const remaining = withoutDeleted(characters);
        setActiveCharacter(remaining.length > 0 ? cloneDeep(remaining[0]) : null);
      }
      setDeleteErrorName(null);
    } catch (error) {
      setDeleteErrorName(characterName);
      throw error;
    }
  };

  const dismissDeleteError = () => setDeleteErrorName(null);

  return {
    characters,
    activeCharacter,
    deleteErrorName,
    dismissDeleteError,
    uploadDialog,
    handleCharacterClick,
    handleInitiativeClick,
    handleUploadChange,
    handleSaveClick,
    handleUploadClick,
    handleDeleteCharacter,
    setCharacters,
    setActiveCharacter,
    inputRef,
  };
}

export default useCharacterManagement;
