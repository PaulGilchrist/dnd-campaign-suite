import { useState, useRef, useCallback, useEffect, createElement } from 'react';
import cloneDeep from 'lodash/cloneDeep';
import * as campaignService from '../../services/campaign/campaignService.js';
import { characterFileName, normalizeCharacterName } from '../../services/campaign/characterFileName.js';
import { normalizeCharacterSpellList } from '../../services/character/spellNameNormalization.js';
import { stampElfishLineageRuntime } from '../../services/automation/handlers/class-other/elfishLineageHandler.js';
import { stampFiendishLegacyRuntime, stampFiendishLegacyAbilityRuntime } from '../../services/automation/handlers/class-other/fiendishLegacyHandler.js';
import { endMageArmorOnDonning } from '../../services/rules/features/mageArmorService.js';
import DeleteConfirmModal from '../../components/common/DeleteConfirmModal.jsx';

// CLA-118/CLA-139: the wizard persists race.subrace only — stamp the runtime
// lineage/legacy keys in one merged write so nothing keeps granting the old choice.
function stampLineageRuntime(originalCharacter, characterData, campaignName) {
  const originalSubraceName = originalCharacter?.race?.subrace?.name;
  const newSubraceName = characterData.race?.subrace?.name;
  if (!newSubraceName || newSubraceName === originalSubraceName) return;
  if (characterData.race?.name === 'Elf') {
    stampElfishLineageRuntime(characterData.name, newSubraceName, campaignName);
  }
  if (characterData.race?.name === 'Tiefling') {
    stampFiendishLegacyRuntime(characterData.name, newSubraceName, campaignName);
  }
}

// B1 — 2024 PHB Fiendish Legacy: "choose the ability when you select the
// legacy." The wizard's ability-choice step (WizardStepSubrace) collected the
// player's book choice into formData.fiendishLegacyAbility; stamp it into the
// runtime key the sheet-chooser modal lane writes (confirmFiendishLegacy) —
// the engine's single canonical channel (spellCalc2024's fiendish-legacy lane
// reads it). 2024-only: the 2014 Tiefling's Infernal Legacy fixes Charisma
// with NO choice (S3's RACE_SPELLCASTING_ABILITIES carrier on the 5e side).
// The handler validates membership (no-fallback law) — this seam never
// fabricates. Idempotent: re-stamping the same choice is a no-op merge, so a
// legacy change keeps the chosen ability (the merged-write semantics the
// handler documents).
function stampFiendishLegacyAbility(characterData, campaignName) {
  if (characterData.rules !== '2024') return;
  if (characterData.race?.name !== 'Tiefling') return;
  if (!characterData.race?.subrace?.name) return;
  if (!characterData.fiendishLegacyAbility) return;
  stampFiendishLegacyAbilityRuntime(characterData.name, characterData.fiendishLegacyAbility, campaignName);
}

export function useCharacterWizard(campaignName) {
  const [showCharacterWizard, setShowCharacterWizard] = useState(false);
  const [showEditCharacterWizard, setShowEditCharacterWizard] = useState(false);
  // Captured edit-session seed: set ONLY by handleEditCharacter and cleared when the
  // session closes. The edit wizard renders from this instead of the live
  // activeCharacter, so a remount (campaign re-select, view churn) can never silently
  // re-target a different character (2026-11-20 reattach bug).
  const [editingCharacter, setEditingCharacter] = useState(null);
  const callbacksRef = useRef({ setCharacters: null, setActiveCharacter: null, getActiveCharacter: null });
  const originalCharacterRef = useRef(null);

  // Item 7 (native-dialog retirement, wizard save lane): the level-change
  // confirm and the save-failure alert ride IN-APP dialog state — an
  // unhandled native window.confirm/alert blocks every automated driver
  // call (the Item 7 e2e wedge law). Mirrors the useReloadGuard toll shape:
  // the pending verdict lives in a ref so settle answers the EXACT promise
  // that armed it; the host mounts `wizardDialog` as a sibling overlay.
  // Cancel/Escape/backdrop on the level toll = abort the save, wizard and
  // draft stay (zero writes). The error face dismisses either way — the
  // failed save already wrote nothing and the wizard stays open for a retry.
  const [pendingAsk, setPendingAsk] = useState(null);
  const askResolveRef = useRef(null);
  const settleAsk = useCallback((proceed) => {
    const resolve = askResolveRef.current;
    askResolveRef.current = null;
    setPendingAsk(null);
    if (resolve) resolve(proceed);
  }, []);
  const askLevelChange = useCallback((message) => {
    settleAsk(false); // re-entrant ask answers the PREVIOUS toll KEEP
    return new Promise((resolve) => {
      askResolveRef.current = resolve;
      setPendingAsk({ kind: 'level-change', message });
    });
  }, [settleAsk]);
  const showWizardError = useCallback((message) => {
    settleAsk(false);
    setPendingAsk({ kind: 'error', message });
  }, [settleAsk]);
  // 409 concurrent-edit conflict face: like the error face the wizard and
  // draft stay fully preserved (fail-CLOSED), but the confirm button offers
  // the planner-family "Reload list" recovery (re-adopt server truth) and
  // the copy names that loss up front (useReloadGuard toll precedent).
  const showWizardConflict = useCallback((message) => {
    settleAsk(false);
    setPendingAsk({ kind: 'conflict', message });
  }, [settleAsk]);
  // Never strand a pending toll on unmount (campaign switch mid-dialog): the
  // caller's proceed-branch is answered KEEP (useReloadGuard law).
  useEffect(() => () => {
    const resolve = askResolveRef.current;
    askResolveRef.current = null;
    if (resolve) resolve(false);
  }, []);
  // Roster refetch straight from disk truth (shared by the create-lane
  // refresh and the conflict "Reload list" recovery).
  const refetchCharacters = useCallback(async () => {
    const encodedCampaign = encodeURIComponent(campaignName);
    const characterFiles = await fetch(`/api/campaigns/${encodedCampaign}`).then(res => res.json()).then(data => data.files);
    return Promise.all(
      characterFiles.map(file => fetch(`/api/campaigns/${encodedCampaign}/${encodeURIComponent(file)}`).then(res => res.json()))
    );
  }, [campaignName]);
  // "Reload list" on the conflict face (npcs/settlements/factions pattern):
  // re-adopt server truth for the roster and the open sheet, close the
  // wizard, and drop the losing draft — the dialog named that discard up
  // front. Cancel instead leaves the wizard and draft fully preserved.
  const handleWizardConflictReload = useCallback(() => {
    settleAsk(false);
    refetchCharacters().then((newCharacters) => {
      const { setCharacters, setActiveCharacter, getActiveCharacter } = callbacksRef.current;
      setCharacters(newCharacters);
      const editedName = originalCharacterRef.current?.name;
      const active = getActiveCharacter?.();
      if (editedName && active && active.name === editedName) {
        const fresh = newCharacters.find((char) => char.name === editedName);
        if (fresh) setActiveCharacter(cloneDeep(fresh));
      }
      setShowEditCharacterWizard(false);
      setEditingCharacter(null);
    }).catch((error) => {
      console.error('Error reloading character roster:', error);
      showWizardError(error.message);
    });
  }, [refetchCharacters, settleAsk, showWizardError]);
  const wizardDialog = pendingAsk
    ? pendingAsk.kind === 'level-change'
      ? createElement(DeleteConfirmModal, {
          titleId: 'wizard-level-change-title',
          title: 'Change Level?',
          confirmLabel: 'Change Level',
          onCancel: () => settleAsk(false),
          onConfirm: () => settleAsk(true),
        }, pendingAsk.message)
      : pendingAsk.kind === 'conflict'
        ? createElement(DeleteConfirmModal, {
            titleId: 'wizard-save-conflict-title',
            title: 'Save Conflict',
            confirmLabel: 'Reload list',
            onCancel: () => settleAsk(false),
            onConfirm: handleWizardConflictReload,
          }, `${pendingAsk.message} Reloading re-adopts the saved character and discards your unsaved edits.`)
        : createElement(DeleteConfirmModal, {
            titleId: 'wizard-save-error-title',
            title: 'Save Failed',
            confirmLabel: 'OK',
            onCancel: () => settleAsk(false),
            onConfirm: () => settleAsk(false),
          }, pendingAsk.message)
    : null;

  const setCharacterCallbacks = useCallback(({ setCharacters, setActiveCharacter, getActiveCharacter }) => {
    callbacksRef.current = { setCharacters, setActiveCharacter, getActiveCharacter };
  }, []);

  const handleAddCharacter = useCallback(() => {
    setShowCharacterWizard(true);
  }, []);

  const handleWizardCancel = useCallback(() => {
    setShowCharacterWizard(false);
  }, []);

  const handleWizardComplete = useCallback(async (characterData) => {
    try {
      if (!campaignName) throw new Error('No campaign selected');
      // Normalize the display name client-side too (server mirror) so the
      // local roster/sidebar shows exactly what the server stores — no
      // leading/trailing spaces, collapsed internal runs. PP23/#25 boundary
      // hygiene rides the same seam: entered spell names normalize against the
      // character's own ruleset master list — the picker stores canonical
      // names, so this is a byte-identical no-op on the create lane.
      const payload = await normalizeCharacterSpellList({ ...characterData, name: normalizeCharacterName(characterData.name) });
      const result = await campaignService.createCharacter(campaignName, payload);
      // B1: the create lane stamps the Fiendish-Legacy ability choice the same
      // way the edit lane does (the character file carries the record; the
      // runtime key is the engine channel).
      stampFiendishLegacyAbility(payload, campaignName);
      callbacksRef.current.setActiveCharacter(cloneDeep(result.character));
      setShowCharacterWizard(false);
      callbacksRef.current.setCharacters(await refetchCharacters());
    } catch (error) {
      console.error('Error creating character:', error);
      // Single-owner prefix (mirrors the delete lane, App.jsx wrapper): the
      // service's Error already carries "Failed to create character: " on HTTP
      // failures, so surfacing the message verbatim avoids the doubled prefix.
      // Item 7: in-app dialog face (was a native alert — see the wizardDialog
      // state machine above); the wizard stays open so the draft survives.
      showWizardError(error.message);
    }
  }, [campaignName, refetchCharacters, showWizardError]);

  const handleEditCharacter = useCallback((originalCharacter) => {
    originalCharacterRef.current = originalCharacter;
    setEditingCharacter(originalCharacter);
    setShowEditCharacterWizard(true);
  }, []);

  const handleEditWizardCancel = useCallback(() => {
    setShowEditCharacterWizard(false);
    setEditingCharacter(null);
  }, []);

  // Campaign-switch seam (App.jsx handleCampaignSelect / back-to-Campaigns): the
  // wizard open-flags are App-level state on a never-unmounted component, so
  // leaving and re-entering a campaign would otherwise resurrect a stale wizard
  // session — the edit lane re-seeded from the new activeCharacter. Close both
  // lanes and drop the captured edit seed.
  const closeWizards = useCallback(() => {
    setShowCharacterWizard(false);
    setShowEditCharacterWizard(false);
    setEditingCharacter(null);
  }, []);

  const handleEditWizardComplete = useCallback(async (characterData) => {
    try {
      if (!campaignName) throw new Error('No campaign selected');
      const originalCharacter = originalCharacterRef.current;
      // Destructive-edit guard (mirrors the Quests confirm that names the
      // object): a level change re-derives proficiency, HP and every dependent
      // modifier across the live campaign — name the change and confirm IN-APP
      // before the save PUT fires (Item 7: the shared DeleteConfirmModal tier,
      // never a native confirm). Cancel aborts the save and keeps the wizard
      // open.
      // Mirror the server's display-name normalization so the PUT URL, the
      // stored name, and local roster state all agree on the clean spelling.
      // PP23/#25 boundary hygiene rides the same seam: entered spell names
      // normalize against the character's own ruleset master list (canonical
      // picker names pass through byte-identical; drift an earlier upload
      // stored repairs on this re-save — the level-up handoff rides this lane).
      const savedData = await normalizeCharacterSpellList({ ...characterData, name: normalizeCharacterName(characterData.name) });
      // Concurrent-save echo (server guard: campaigns-character.js PUT): send
      // the exact updatedAt stamp this client loaded with the character so
      // the server can refuse a blind overwrite of an edit made elsewhere.
      // A file the client loaded un-stamped simply carries no echo (the
      // server accepts and bootstraps the stamp on that first write).
      if (typeof originalCharacter?.updatedAt === 'number') {
        savedData.updatedAt = originalCharacter.updatedAt;
      }
      const originalLevel = Number(originalCharacter?.level);
      const newLevel = Number(savedData?.level);
      if (
        Number.isFinite(originalLevel) &&
        Number.isFinite(newLevel) &&
        originalLevel !== newLevel
      ) {
        const proceed = await askLevelChange(
          `Change ${savedData.name}'s level from ${originalLevel} to ${newLevel}? This updates the character in the live campaign.`
        );
        if (!proceed) {
          return;
        }
      }
      const originalFileName = characterFileName(originalCharacter.name);
      const fileName = characterFileName(savedData.name);
      const result = await campaignService.updateCharacter(campaignName, fileName, savedData, originalFileName);
      // Adopt the server's fresh stamp into local state (the accepted PUT
      // re-stamped the file) so the next save from this tab echoes a CURRENT
      // stamp — never a self-inflicted false conflict.
      const savedWithStamp = { ...savedData, updatedAt: result.updatedAt };
      // SP-074: inventory step (16) saves are the donning seam — armor newly added
      // to equipped[] ends Mage Armor before any consumer re-reads the sheet (§39).
      await endMageArmorOnDonning(originalCharacter, savedData, campaignName);
      stampLineageRuntime(originalCharacter, savedData, campaignName);
      // B1: the ability choice is stamped independently of the subrace-change
      // gate above — a first-time choice (or a re-confirmation) must land even
      // when the legacy itself did not change.
      stampFiendishLegacyAbility(savedData, campaignName);
      callbacksRef.current.setActiveCharacter(cloneDeep(savedWithStamp));
      setShowEditCharacterWizard(false);
      setEditingCharacter(null);
      const { setCharacters } = callbacksRef.current;
      setCharacters(prev => prev.map(char => char.name === originalCharacter.name ? savedWithStamp : char));
    } catch (error) {
      // Server 409 concurrent-edit conflict (error.conflict — the service
      // already logged the ONE warn, zero red lines): the conflict face owns
      // user feedback; the wizard and draft stay fully preserved (fail-
      // CLOSED) for a retry or the Reload list recovery.
      if (error.conflict) {
        showWizardConflict(error.message);
        return;
      }
      console.error('Error updating character:', error);
      // Single-owner prefix (see the create catch above): surface the service's
      // already-prefixed message verbatim — no "Failed to update character:
      // Failed to update character: Not Found" doubling. Item 7: in-app
      // dialog face (was a native alert); wizard + draft stay for a retry.
      showWizardError(error.message);
    }
  }, [campaignName, askLevelChange, showWizardConflict, showWizardError]);

  return {
    showCharacterWizard,
    showEditCharacterWizard,
    editingCharacter,
    closeWizards,
    handleAddCharacter,
    handleWizardComplete,
    handleWizardCancel,
    handleEditCharacter,
    handleEditWizardComplete,
    handleEditWizardCancel,
    setCharacterCallbacks,
    wizardDialog,
  };
}
