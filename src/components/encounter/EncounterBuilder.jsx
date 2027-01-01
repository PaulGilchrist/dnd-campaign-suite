import { useState, useMemo, useEffect } from 'react';
import { cloneDeep } from 'lodash';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import useEncounterManagement from '../../hooks/management/useEncounterManagement.js';
import EncounterFilterPanel from './EncounterFilterPanel.jsx';
import EncounterSummaryPanel from './EncounterSummaryPanel.jsx';
import EncounterActionEconomy from './EncounterActionEconomy.jsx';
import EncounterMonsterTable from './EncounterMonsterTable.jsx';
import EncounterSelectedMonsters from './EncounterSelectedMonsters.jsx';
import EncounterModal from './EncounterModal.jsx';
import EncounterGeneratorModal from './EncounterGeneratorModal.jsx';
import EncounterPlaytestButton from './EncounterPlaytestButton.jsx';
import MonsterCardModal from './MonsterCardModal.jsx';
import PreviewToggle from '../common/PreviewToggle.jsx';
import AiRefineButton from '../common/AiRefineButton.jsx';
import { formatEncounterName } from '../../services/encounters/encountersService.js';
import { resolveMonsterRefs } from '../../services/encounters/monsterRefHydration.js';
import useEncounterLinks from '../../hooks/management/useEncounterLinks.js';
import EncounterLinksSection from './EncounterLinksSection.jsx';
import { consumePendingEncounterLoad, subscribeToEncounterLoad } from '../../services/ui/encounterLoadSignal.js';
import { addMonstersToInitiative } from '../../services/encounters/encounterToInitiative.js';
import { calculateXPThreshold, calculateDifficultyMultiplier } from '../../services/encounters/encounterGenerator.js';
import { DIFFICULTY_LABELS, calculateDifficultyIndex } from '../../services/encounters/difficultyBands.js';
import { ENCOUNTER_CONFIG } from '../../config/encounterConfig.js';
// Shared bestiary search/filter/cap helpers (2026-11-19 quick-monster-spawn):
// moved VERBATIM to services/encounters/monsterBestiarySearch.js so the
// Initiative tracker's "+ Monster" picker rides the exact same narrowing lane.
import { filterMonsters, isBestiaryNarrowed, capBestiaryRows, compareMonsters } from '../../services/encounters/monsterBestiarySearch.js';
import './EncounterBuilder.css';

const difficultyLabels = DIFFICULTY_LABELS;

function calculateTotalMonsterXP(selectedMonsters) {
  return selectedMonsters.reduce((sum, m) => sum + (m.xp || 0) * (m.qty || 1), 0);
}

function calculateMonsterCount(selectedMonsters) {
  return selectedMonsters.reduce((sum, m) => sum + (m.qty || 1), 0);
}

// --- Immutable state updaters ---

function toggleMonster(selected, monster) {
  const existing = selected.find(m => m.index === monster.index);
  if (existing) {
    return selected.map(m =>
      m.index === monster.index ? { ...m, qty: (m.qty || 1) - 1 } : m
    ).filter(m => m.qty > 0);
  }
  return [...selected, { ...monster, qty: 1 }];
}

function updateQty(selected, index, delta) {
  return selected.map(m =>
    m.index === index ? { ...m, qty: (m.qty || 1) + delta } : m
  ).filter(m => m.qty > 0);
}

// --- Load saved filter from localStorage ---
// localStorage-only: UI preference, no server endpoint needed
function loadSavedFilter() {
  try {
    const key = 'encounterFilter-2024';
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.difficulty === 'number') {
        return parsed;
      }
    }
  } catch { /* ignore corrupt data */ }
  return null;
}

// localStorage-only: UI preference, no server endpoint needed
function saveFilter(filter) {
  try {
    const key = 'encounterFilter-2024';
    localStorage.setItem(key, JSON.stringify({
      difficulty: filter.difficulty,
      environment: filter.environment,
      type: filter.type,
      size: filter.size,
      crMin: filter.crMin,
      crMax: filter.crMax,
    }));
   } catch { /* storage full, ignore */ }
}

function stripMonsters(monsters) {
  return monsters.map(m => ({
    index: m.index,
    name: m.name,
    qty: m.qty || 1,
  }));
}

// AI-refine proposal → working-draft state (kept out of the component to stay
// under the complexity cap — same idiom as EncounterValidationBanner).
// Async (owner ruling 2027-01-01): the shared hydration rule is the refusal
// seam — it consults the campaign NPC lane for unresolved rows and refuses
// loudly on a miss, so the proposal rejects here BEFORE any draft state is
// touched (the working draft stays exactly as it was).
async function refinedEncounterToState(replacement, monsters, campaignName) {
  return {
    description: replacement.description || '',
    selectedMonsters: await resolveMonsterRefs(replacement.selectedMonsters, monsters, campaignName),
  };
}

// The refine button belongs to the SAVED-encounter editing surface only — an
// unnamed draft has no row to refine (server lane: POST .../ai/refine/
// encounter). Own component so EncounterBuilder keeps its complexity.
function EncounterAiRefine({ campaignName, encounterName, description, selectedMonsters, onApplied }) {
  if (!encounterName) return null;
  return (
    <AiRefineButton
      campaignName={campaignName}
      kind="encounter"
      entity={{ name: encounterName, description, selectedMonsters: stripMonsters(selectedMonsters) }}
      onReplaced={onApplied}
    />
  );
}

// Inline validate-with-error banner (empty-draft save gate) — extracted so
// EncounterBuilder stays under the complexity cap.
function EncounterValidationBanner({ message }) {
  return message ? <div className="encounter-modal-error" role="alert">{message}</div> : null;
}

function EncounterBuilder({ characters, campaignName, onJoinEncounter }) {
  const { monsters, loading } = useMonstersData();

  const [filter, setFilter] = useState(() => {
      const saved = loadSavedFilter();
      const playerLevels = (characters && characters.length > 0)
        ? characters.map(c => c.level || 1)
        : (saved && saved.playerLevels ? saved.playerLevels : [1]);
     return {
       difficulty: saved ? saved.difficulty : ENCOUNTER_CONFIG.defaultDifficulty,
       playerLevels,
       environment: saved ? saved.environment : '',
       type: saved ? saved.type : '',
       size: saved ? saved.size : '',
       crMin: saved && saved.crMin !== undefined ? saved.crMin : '',
       crMax: saved && saved.crMax !== undefined ? saved.crMax : '',
       };
    });

  // When characters change (e.g., campaign switch), show in party summary for display purposes only
  // Player levels filter is not auto-overwritten so loaded encounters preserve their settings

  // Save difficulty to localStorage when it changes
  useEffect(() => {
    saveFilter(filter);
  }, [filter.difficulty]); // eslint-disable-line react-hooks/exhaustive-deps

  const [selectedMonsters, setSelectedMonsters] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Empty-draft save gate: clicking Save with zero monsters shows a visible
  // inline error instead of persisting an empty encounter (validate-with-error
  // UX mirroring EncounterModal's "Encounter name is required" / MapsManager's
  // "Map name cannot be empty"). Clears as soon as a monster is drafted.
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    if (selectedMonsters.length > 0) {
      setSaveError(prev => (prev ? '' : prev));
    }
  }, [selectedMonsters]);

  // Encounter save/load
  const {
    modalOpen,
    modalMode,
    encounters,
    loading: encounterLoading,
    openSaveModal,
    openLoadModal,
    closeModal,
    saveEncounter,
    updateEncounter,
    loadEncounterData,
    deleteEncounterAction,
    renameEncounterAction,
  } = useEncounterManagement(campaignName);

  // Starter-checklist "Join <wave>" deep link (backlog 2026-11-11 KW): the
  // promise names the wave, so a pending request opens the EXISTING Load
  // modal (saved-wave list) automatically — no manual Load click. The mount
  // read honours requests made while this view was unmounted (the checklist
  // navigates, then this component mounts); the subscription covers clicks
  // while it is already mounted. Consumption is single-shot, so a plain
  // sidebar visit never re-opens a stale request and every checklist click
  // re-arms. The row-click load lane is untouched; per-client UI only.
  // Backlog 2026-12-05 (run AT): the request's wave name becomes the modal's
  // pre-highlighted row (one click lands the load). Direct auto-load is
  // deliberately NOT taken — handleLoadEncounter silently replaces the
  // working draft, so the GM keeps the final confirming click.
  const [loadHighlight, setLoadHighlight] = useState(null);
  useEffect(() => {
    const honorLoadRequest = () => {
      const request = consumePendingEncounterLoad();
      if (request) {
        setLoadHighlight(request.targetName);
        openLoadModal();
      }
    };
    honorLoadRequest();
    return subscribeToEncounterLoad(honorLoadRequest);
  }, [openLoadModal]);

  // Closing the modal retires the deep-link highlight, so the next open is
  // honest (no bleed). The row-click load lane closes inside the hook; the
  // toolbar Load below clears explicitly, so every reopen path is covered —
  // deliberately NOT a `!modalOpen` effect, which would also fire on the
  // mount seam and clobber the highlight the honor-effect just armed.
  const handleModalClose = () => {
    setLoadHighlight(null);
    closeModal();
  };

  // The toolbar Load is the generic lane: it never pre-highlights a row.
  const handleToolbarLoad = () => {
    setLoadHighlight(null);
    openLoadModal();
  };

  const [pendingEncounterData, setPendingEncounterData] = useState(null);
  const [showGenerator, setShowGenerator] = useState(false);
  // Display-only save/load confirmation toast (mirrors .sessions-toast in Sessions.jsx)
  const [toast, setToast] = useState(null);

  const showToast = (message, isError = false) => {
    setToast({ message, isError });
    setTimeout(() => setToast(null), 2500); // toast auto-hide (display only, no game state)
  };
  // Stat-block modal open state is per-client presentation (was a synced
  // campaign key — the GM's open card leaked to every player tab via SSE).
  const [viewingMonster, setViewingMonster] = useState(null);
  const [encounterTitle, setEncounterTitle] = useState('Encounter Builder');
  const [currentEncounterName, setCurrentEncounterName] = useState(null);
  const [description, setDescription] = useState('');
  // Dungeon/quest links (dungeons-lane plan Phase 1): the encounter is the
  // REFERENCING side — dungeonId + questIds ride the saved encounter row. The
  // state + lane-loading live in useEncounterLinks (hoisted out of this body
  // per its statement ceiling); the UI in EncounterLinksSection.
  const {
    dungeonId, setDungeonId,
    questIds, setQuestIds,
    roomId, setRoomId,
    dungeonOptions, questOptions,
  } = useEncounterLinks(campaignName);



 // Sort state for monster table
  const [sortField, setSortField] = useState('name');
  const [sortDirection, setSortDirection] = useState('asc');

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // --- Derived values ---
  // Environment filter options derived from the loaded bestiary (/data/monsters.json),
  // never retyped — stays in sync with the environments actually present in the data.
  const environmentOptions = useMemo(() => {
    const envs = new Set();
    (monsters || []).forEach(m => (m.environments || []).forEach(e => envs.add(e)));
    return [...envs].sort();
  }, [monsters]);

  const totalThreshold = useMemo(
    () => calculateXPThreshold(filter.playerLevels, filter.difficulty),
    [filter.playerLevels, filter.difficulty]
  );

  const totalMonsterXP = useMemo(
    () => calculateTotalMonsterXP(selectedMonsters),
    [selectedMonsters]
  );

  const monsterCount = useMemo(
    () => calculateMonsterCount(selectedMonsters),
    [selectedMonsters]
  );

  const difficultyMultiplier = useMemo(
      () => calculateDifficultyMultiplier(monsterCount, filter.playerLevels.length),
    [monsterCount, filter.playerLevels.length]
  );

   const effectiveXP = Math.round(totalMonsterXP * difficultyMultiplier);

    // Dropdown-selected difficulty index — used only for filtering the monster table
   const filterDifficultyIndex = parseInt(filter.difficulty, 10) || 0;

    // Actual difficulty is calculated independently of the dropdown selection.
   const actualDifficultyIndex = useMemo(() => {
      const mediumThreshold = calculateXPThreshold(filter.playerLevels, 1);
      return calculateDifficultyIndex(effectiveXP, mediumThreshold);
    }, [effectiveXP, filter.playerLevels]);

    const filteredMonsters = useMemo(
        () => {
         // Ensure selected monsters always appear in the table, even if they don't match current filters
        const result = filterMonsters(monsters, {
          searchQuery,
          environmentFilter: filter.environment,
          typeFilter: filter.type,
          sizeFilter: filter.size,
          crMin: filter.crMin,
          crMax: filter.crMax,
        });
        for (const sm of selectedMonsters) {
          if (!result.some(m => m.index === sm.index)) {
            const full = (monsters || []).find(m => m.index === sm.index);
            if (full) result.unshift(full);
            }
           }

        result.sort((a, b) => compareMonsters(a, b, sortField, sortDirection, selectedMonsters));
        return result;
        },
        [monsters, searchQuery, filter.environment, filter.type, filter.size, filter.crMin, filter.crMax, selectedMonsters, sortField, sortDirection]
    );

  // Bounded-render face: un-narrowed, the table mounts only a capped slice of
  // the sorted bestiary (see BESTIARY_RENDER_CAP); narrowed sets render full.
  const bestiaryNarrowed = isBestiaryNarrowed({
    searchQuery,
    environment: filter.environment,
    type: filter.type,
    size: filter.size,
    crMin: filter.crMin,
    crMax: filter.crMax,
  });

  const visibleMonsters = useMemo(
    () => capBestiaryRows(filteredMonsters, selectedMonsters, bestiaryNarrowed),
    [filteredMonsters, selectedMonsters, bestiaryNarrowed]
  );

  // --- Handlers ---
  const handleToggleMonster = (monster) => {
    setSelectedMonsters(prev => toggleMonster(prev, monster));
  };

  const handleIncreaseQty = (index) => {
    setSelectedMonsters(prev => updateQty(prev, index, 1));
  };

  const handleDecreaseQty = (index) => {
    setSelectedMonsters(prev => updateQty(prev, index, -1));
  };

  const handleRemoveMonster = (index) => {
    setSelectedMonsters(prev => prev.filter(m => m.index !== index));
  };

  const handleJoinEncounter = async () => {
    if (!selectedMonsters.length) return;

    const monsterLabels = selectedMonsters.map(m => `${m.qty || 1}x ${m.name}`);

    try {
      // The `joined` row rides the join lane's board write as a companion
      // logEntry — the server commits board + audit trio in one synchronous
      // tick, so no tab tear can split the row from the board it audits
      // (bugs-quick-spawn-encounter-joined-row-lost-mid-ack-window +
      // preack-tear-board-commits-with-zero-log-rows).
      // The 5th arg (loot-ledger law 2026-12-06 BK): a SAVED encounter arms
      // currentEncounterName (load + save lanes set it in lockstep with the
      // formatted encounterTitle), so its display name rides onto the board
      // and the Loot Awarded rows name the real encounter. An anonymous draft
      // join passes null — the board stays un-stamped and awards keep the
      // generic label.
      await addMonstersToInitiative(selectedMonsters, characters, campaignName, {
        type: 'encounter',
        action: 'joined',
        encounterName: encounterTitle || currentEncounterName || 'Unnamed Encounter',
        monsters: monsterLabels,
      }, { savedEncounterName: currentEncounterName ? encounterTitle : null });
    } catch {
      // The join never reached the board — say so loudly and log NOTHING:
      // a pre-written `joined` row here left the durable campaign log
      // claiming an encounter join that never happened (log/board divergence).
      // No console.error either (c5d784d1f single-layer canon, fixpass#74
      // follow-on 2026-12-14): the failing layer below already owns the one
      // app line ([storage:error] on a network drop, the 409-refusal line in
      // encounterToInitiative, or getCombatContext's fetch line) — this
      // wrapper must not stack a duplicate. The toast is the feedback.
      showToast('Failed to join encounter', true);
      return;
    }

    // Board accepted the creatures — the joined row already landed with the
    // join lane's acked fan-out (see above).
    setSelectedMonsters([]);
    setDescription('');

    if (onJoinEncounter) {
      onJoinEncounter();
    }
  };

  const handleSaveEncounter = async () => {
    if (!selectedMonsters.length) {
      setSaveError('Encounter has no monsters to save');
      return;
    }
    const data = {
      selectedMonsters: stripMonsters(selectedMonsters),
      description: description,
      effectiveXP,
      };
    // The dungeon/quest links ride the row ONLY when set (dungeons-lane plan
    // Phase 1 — canonical absence when unbound; the PUT lane replaces the whole
    // row, so clearing a link drops the key on the next save).
    if (dungeonId) data.dungeonId = dungeonId;
    if (questIds.length > 0) data.questIds = questIds;
    // The room link (dungeons-lane plan Phase 3) — same absence-is-unbound law.
    if (roomId) data.roomId = roomId;
    if (currentEncounterName) {
      // Named native confirm before overwriting durable campaign data — house
      // canon for destructive/durable mutations (row delete: EncounterModal.jsx:68
      // `Delete "X"?`; level-change, character/map deletes all confirm). The
      // toolbar button IS the click point for this lane (no leaf modal), so the
      // confirm lives here. Cancel = zero network, draft + disk untouched.
      if (!window.confirm(`Overwrite encounter "${formatEncounterName(currentEncounterName)}"? This replaces the saved encounter.`)) {
        return;
      }
      try {
        await updateEncounter(currentEncounterName, data);
        showToast('Encounter updated');
      } catch (error) {
        // No console.error here — the service owns the single log line
        // (c5d784d1f delete-lane fingerprint: 1 service, 0 wrappers).
        if (error.status === 404) {
          // Row deleted elsewhere since Load: name the encounter in the copy,
          // detach the stale name (toolbar Save flips back to create mode;
          // `Reset` is no longer the only recovery), and route the surviving
          // draft straight into the create-name modal so one save lands a
          // fresh row.
          const missingName = formatEncounterName(currentEncounterName);
          setCurrentEncounterName(null);
          setEncounterTitle('Encounter Builder');
          setPendingEncounterData(data);
          openSaveModal();
          showToast(`Could not update "${missingName}" — it no longer exists. Save it as a new encounter.`, true);
        } else {
          showToast('Failed to save encounter', true);
        }
      }
    } else {
      setPendingEncounterData(data);
      openSaveModal();
    }
  };

  const handleModalSave = async (name) => {
    if (pendingEncounterData) {
      try {
        await saveEncounter(name, pendingEncounterData);
        setCurrentEncounterName(name);
        setEncounterTitle(formatEncounterName(name));
        setPendingEncounterData(null);
        showToast('Encounter saved');
      } catch {
        // No console.error here — the service owns the single log line
        // (c5d784d1f delete-lane fingerprint: 1 service, 0 wrappers; the
        // create-save leg converged onto it in the fixpass#74 follow-on).
        showToast('Failed to save encounter', true);
      }
    }
  };

  const handleLoadEncounter = async (name) => {
   try {
     const data = await loadEncounterData(name);
     if (data) {
      // Post-migration 2026-11-16 every saved row carries selectedMonsters —
      // the one source the load path reads (no snapshot-key fallbacks).
      // Validate-first (owner ruling 2027-01-01, no-fallback law): the shared
      // hydration rule IS the refusal seam — a roster row that resolves to
      // neither a bestiary entry nor a stat-bearing campaign NPC throws HERE,
      // before any state write or XP reconcile, so the draft never carries a
      // row the join lane would fabricate stats for.
      const monsterRefs = data.selectedMonsters;
      const resolvedMonsters = await resolveMonsterRefs(monsterRefs, monsters, campaignName);

      setEncounterTitle(formatEncounterName(name));
      setCurrentEncounterName(name);

      setDescription(data.description || '');
      // The dungeon/quest links (dungeons-lane plan Phase 1) + the room link
      // (Phase 3) — absent keys read as unbound (empty link), the canonical
      // absence shape.
      setDungeonId(data.dungeonId || '');
      setQuestIds(Array.isArray(data.questIds) ? data.questIds : []);
      setRoomId(data.roomId || '');

       setSelectedMonsters(resolvedMonsters);

       if (monsterRefs.length > 0 && monsters.length > 0) {
         const totalXP = monsterRefs.reduce((sum, ref) => {
           const full = (monsters || []).find(m => m.index === ref.index);
           return sum + ((full?.xp || ref.xp || 0) * (ref.qty || 1));
         }, 0);
         const mult = calculateDifficultyMultiplier(
           monsterRefs.reduce((s, r) => s + (r.qty || 1), 0),
           filter.playerLevels.length
         );
         const effectiveXP = Math.round(totalXP * mult);
         if (data.effectiveXP !== effectiveXP) {
           // Clone-at-seam: mutate a clone, never the object resolved by
           // loadEncounterData — on PUT failure or unmount the caller's copy
           // must stay honest (server/disk is truth, re-read via the next
           // loadEncounterData GET). Sibling idiom: cloneDeep-before-persist
           // at encounterToInitiative.js:137/:247 and monsterShapeShift.js:164.
           const payload = cloneDeep(data);
           payload.effectiveXP = effectiveXP;
           updateEncounter(name, payload);
         }
       }

        showToast('Encounter loaded');

         }
       } catch (error) {
      // No console.error here — the failing layer owns the single log line
      // (c5d784d1f delete-lane fingerprint: 1 service, 0 wrappers; the load
      // leg converged onto it in the fixpass#74 follow-on). The hydration
      // rule's refusal (owner ruling 2027-01-01) carries honest copy naming
      // the unresolved row; any other failure keeps the generic face.
      showToast(error?.encounterRosterRefused ? error.message : 'Failed to load encounter', true);
     }
       };

  const handleApplySuggestion = (monsters) => {
    // Replacement feedback only when a draft actually existed — an empty draft
    // is not "replaced" (matches Save-lane honesty; toast is display-only).
    if (selectedMonsters.length > 0) {
      showToast('Draft replaced by generator');
    }
    setSelectedMonsters(monsters);
    };

  // AI refine (campaign-authoring Phase 6 residual): the proposal lands in the
  // working draft ONLY — nothing persists here. The toolbar Update button
  // (updateEncounter lane) stays the single path to disk, exactly like the
  // generator's handleApplySuggestion above. The row keeps its loaded name —
  // renaming belongs to the rename lane, not a proposal side effect.
  // Owner ruling 2027-01-01: the shared hydration rule is the refusal seam —
  // a proposal row that resolves to neither a bestiary entry nor a
  // stat-bearing campaign NPC refuses the PROPOSAL (the draft stays exactly
  // as it was; the rule owns its one console line, single-layer canon).
  const handleAiRefineApply = async (replacement) => {
    try {
      const next = await refinedEncounterToState(replacement, monsters, campaignName);
      setDescription(next.description);
      setSelectedMonsters(next.selectedMonsters);
      showToast('AI proposal applied — press Update to save');
    } catch (error) {
      // The proposal is NOT applied on any failure — the working draft stays
      // untouched. The ruling's refusal carries the rule's honest copy
      // naming the row; anything else (e.g. the NPC lane's own failure, which
      // it logs itself) gets the generic face.
      showToast(error?.encounterRosterRefused ? error.message : 'Failed to apply AI proposal', true);
    }
  };

  const handleReset = () => {
    setEncounterTitle('Encounter Builder');
    setCurrentEncounterName(null);
    setPendingEncounterData(null);
       setFilter({
         difficulty: ENCOUNTER_CONFIG.defaultDifficulty,
        playerLevels: (characters && characters.length > 0)
               ? characters.map(c => c.level || 1)
               : [1],
        environment: '',
        type: '',
        size: '',
        crMin: '',
        crMax: '',
           });
    setSelectedMonsters([]);
    setSearchQuery('');
    setDescription('');
    setDungeonId('');
    setQuestIds([]);
    setRoomId('');
    };

  // Fix#410: no confirm here — the leaf EncounterModal owns the single delete
  // prompt (:55, formatted display name). This is a straight dispatcher, mirroring
  // handleRenameEncounter below; confirming at both layers stacked two dialogs
  // per click. House pattern: leaf components confirm at the click point
  // (Notes, Factions, Sessions, Quests, Settlements, NPCs, PartyInventory, CharSummary).
  const handleDeleteEncounter = async (name) => {
    await deleteEncounterAction(name);
  };

  const handleRenameEncounter = async (oldName, newName) => {
    // Backlog 2026-10-28-T: rename success was the only silent lane — save/load/
    // update/404 all toast. renameEncounterAction reloads the list before
    // resolving and throws on non-2xx/network failure, so a resolved await here
    // is a true success (same ownership contract as the save lane); failures
    // pass through untouched to the leaf modal's inline error (EncounterModal.jsx).
    await renameEncounterAction(oldName, newName);
    showToast('Encounter renamed');
  };

  const handleDifficultyChange = (e) => {
    setFilter(prev => ({ ...prev, difficulty: parseInt(e.target.value, 10) }));
   };

  const handleEnvironmentChange = (e) => {
    setFilter(prev => ({ ...prev, environment: e.target.value }));
   };

  const handleTypeChange = (value) => {
    setFilter(prev => ({ ...prev, type: value }));
  };

  const handleSizeChange = (value) => {
    setFilter(prev => ({ ...prev, size: value }));
  };

  const handleCRMinChange = (value) => {
    setFilter(prev => ({ ...prev, crMin: value }));
  };

  const handleCRMaxChange = (value) => {
    setFilter(prev => ({ ...prev, crMax: value }));
  };

  const handleAddPlayer = () => {
    setFilter(prev => ({ ...prev, playerLevels: [...prev.playerLevels, 1] }));
  };

  const handleRemovePlayer = (index) => {
    setFilter(prev => {
      const updated = prev.playerLevels.filter((_, i) => i !== index);
      return updated.length > 0 ? { ...prev, playerLevels: updated } : prev;
    });
  };

  const handlePlayerLevelChange = (index, value) => {
    setFilter(prev => {
      const updated = [...prev.playerLevels];
      updated[index] = parseInt(value, 10) || 1;
      return { ...prev, playerLevels: updated };
    });
  };

  // --- Loading State ---
  if (loading) {
    return (
      <div className="encounter-builder ct-container">
        <div className="ct-header">
          <h2 className="ct-title">Encounter Builder</h2>
        </div>
        <div className="encounter-loading">
          <i className="fa-solid fa-spinner fa-spin"></i>&nbsp; Loading monsters...
        </div>
      </div>
    );
  }

  return (
    <div className="encounter-builder ct-container">
      <div className="ct-header">
        <h2 className="ct-title">
          <i className="fa-solid fa-dragon"></i>&nbsp; {encounterTitle}
        </h2>

        {/* Save/Load/Generate/Reset Buttons */}
        <div className="encounter-actions">
          {/* AT-clean toolbar (2026-11-16 backlog): decorative <i aria-hidden>
              icons + space-free label nodes so the accessible name is exactly
              the visible words (Save/Update, Load, Generate, Reset) — mirroring
              the modal buttons in this family. title carries the longer
              tooltip; icon↔label spacing rides the .ct-btn gap.
              .ct-* kit convergence (tranche 1): the row's bespoke button family
              (plain / gold-generate / red-join variants) is retired — the toolbar
              rides the shared kit hierarchy (.ct-btn secondary, .ct-generate-btn,
              and the Join commit CTA as .ct-btn-primary, matching the Initiative
              empty state's "Open Encounter Builder" primary), scoped by the root
              .ct-container. */}
          <button
            className="ct-btn"
            onClick={handleSaveEncounter}
            title={currentEncounterName ? 'Update encounter' : 'Save encounter'}
          >
            <i className="fa-solid fa-floppy-disk" aria-hidden="true" />
            {currentEncounterName ? 'Update' : 'Save'}
          </button>
          <button
            className="ct-btn"
            onClick={handleToolbarLoad}
            title="Load encounter"
          >
            <i className="fa-solid fa-folder-open" aria-hidden="true" />
            Load
          </button>
          <button
            className="ct-generate-btn"
            onClick={() => setShowGenerator(true)}
            title="Generate encounter from environments"
          >
            <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true" />
            Generate
          </button>
              {currentEncounterName && (
               <button
               className="ct-btn"
               onClick={handleReset}
               title="Reset to blank"
               >
                 <i className="fa-solid fa-rotate-left" aria-hidden="true" />
                 Reset
                </button>
              )}
              {/* Saved-encounter editing surface only — an unnamed draft has no
                  row to refine (server lane: POST .../ai/refine/encounter). */}
              <EncounterAiRefine
                campaignName={campaignName}
                encounterName={currentEncounterName}
                description={description}
                selectedMonsters={selectedMonsters}
                onApplied={handleAiRefineApply}
              />
           </div>
         </div>

      <EncounterValidationBanner message={saveError} />

      {toast && (
        <div className={`encounter-toast${toast.isError ? ' encounter-toast-error' : ''}`} role="status">
          {toast.message}
        </div>
      )}

        {/* Party Composition Summary */}
      {characters && characters.length > 0 && (
        <div className="party-summary">
          <span className="party-summary-label">
            <i className="fa-solid fa-users"></i>&nbsp; Party
          </span>
          {characters.map((c, i) => (
            <span key={i} className="party-member-tag">
              {c.name}
              <span className="party-member-level">Lv{c.level || 1}</span>
            </span>
          ))}
        </div>
      )}
      {(!characters || characters.length === 0) && (
        <div className="party-summary party-summary-empty">
          No characters in this campaign. Add characters to auto-populate party levels.
        </div>
      )}

       {/* Encounter Description */}
      <div className="encounter-description-section">
        <PreviewToggle
         id="encounter-description"
         value={description}
         onChange={setDescription}
         placeholder="Describe this encounter..."
         label="Description"
         minHeight="100px"
        />
      </div>

      {/* Dungeon / Quest links (dungeons-lane plan Phase 1) — the encounter is
          the REFERENCING side: it names the dungeon it belongs to and the quests
          it advances, so the GM reaches the same details from the Dungeons
          planner's Linked-encounters section and the Quests planner. The state +
          lane-loading live in useEncounterLinks; the UI in EncounterLinksSection
          (both hoisted out of this body per its statement ceiling). */}
      <EncounterLinksSection
        dungeonOptions={dungeonOptions}
        questOptions={questOptions}
        dungeonId={dungeonId}
        onDungeonChange={setDungeonId}
        questIds={questIds}
        onQuestIdsChange={setQuestIds}
        roomId={roomId}
        onRoomChange={setRoomId}
      />

        {/* Join Encounter Button */}
      {selectedMonsters.length > 0 && (
        <div className="encounter-join-section">
          <button
            className="ct-btn ct-btn-primary"
            onClick={handleJoinEncounter}
            title="Add monsters to initiative and navigate to combat"
          >
              <i className="fa-solid fa-skull" aria-hidden="true"></i>Join Encounter
          </button>
          {/* Playtest lane (plan 2026-11-25): snapshot → staged cover map →
              same join; the app-level PlaytestBanner carries End/rollback. */}
          <EncounterPlaytestButton
            campaignName={campaignName}
            encounterTitle={encounterTitle}
            currentEncounterName={currentEncounterName}
            selectedMonsters={selectedMonsters}
            characters={characters}
            onStarted={() => {
              setSelectedMonsters([]);
              setDescription('');
              onJoinEncounter?.();
            }}
            onToast={showToast}
          />
        </div>
      )}

      {/* Top Row: Filters + Summary */}
      <div className="encounter-top-row">
          <EncounterFilterPanel
           filter={{
              ...filter,
             totalThreshold,
              difficultyIndex: filterDifficultyIndex,
             difficultyLabels,
             difficultyColors: ['var(--color-success)', 'var(--color-warning)', '#fd7e14', 'var(--color-error)'],
            }}
           onDifficultyChange={handleDifficultyChange}
           onEnvironmentChange={handleEnvironmentChange}
           environmentOptions={environmentOptions}
           onAddPlayer={handleAddPlayer}
           onRemovePlayer={handleRemovePlayer}
           onPlayerLevelChange={handlePlayerLevelChange}
          />
          <div className="encounter-summary-column">
          <EncounterSummaryPanel
           totalMonsterXP={totalMonsterXP}
           monsterCount={monsterCount}
           difficultyMultiplier={difficultyMultiplier}
           effectiveXP={effectiveXP}
           difficultyIndex={actualDifficultyIndex}
          difficultyLabels={difficultyLabels}
          difficultyColors={['var(--color-success)', 'var(--color-warning)', '#fd7e14', 'var(--color-error)']}
          selectedMonsters={selectedMonsters}
          onClearMonsters={() => setSelectedMonsters([])}
        />
          {/* Action economy readout — party vs monster attacks per round. The
              strip owns its data (usePartyAttacks + totalMonsterAttacks) so
              this body stays at its statement ceiling. */}
          <EncounterActionEconomy
            characters={characters}
            selectedMonsters={selectedMonsters}
          />
          </div>
      </div>

         {/* Selected Monsters Detail */}
         <EncounterSelectedMonsters
         selectedMonsters={selectedMonsters}
         onRemoveMonster={handleRemoveMonster}
         onViewDetails={setViewingMonster}
         />

        {/* Monster Selection Table */}
           <EncounterMonsterTable
           filteredMonsters={visibleMonsters}
           hiddenCount={filteredMonsters.length - visibleMonsters.length}
           selectedMonsters={selectedMonsters}
           onToggleMonster={handleToggleMonster}
           onIncreaseQty={handleIncreaseQty}
           onDecreaseQty={handleDecreaseQty}
           onRemoveMonster={handleRemoveMonster}
           searchQuery={searchQuery}
           onSearchQueryChange={setSearchQuery}
           onSort={handleSort}
           sortField={sortField}
           sortDirection={sortDirection}
           onViewDetails={setViewingMonster}
           showEnvironment={true}
           typeFilter={filter.type}
           onTypeChange={handleTypeChange}
           sizeFilter={filter.size}
           onSizeChange={handleSizeChange}
           crMin={filter.crMin}
           crMax={filter.crMax}
           onCRMinChange={handleCRMinChange}
           onCRMaxChange={handleCRMaxChange}
           />

      {/* Encounter Save/Load Modal */}
      <EncounterModal
        isOpen={modalOpen}
        onClose={handleModalClose}
        mode={modalMode}
        onSave={handleModalSave}
        onLoad={handleLoadEncounter}
        onDelete={handleDeleteEncounter}
        onRename={handleRenameEncounter}
        encounters={encounters}
        loading={encounterLoading}
        highlightName={loadHighlight}
        monsters={monsters}
        playerLevels={filter.playerLevels}
        campaignName={campaignName}
      />

      {/* Encounter Generator Modal */}
      {showGenerator && (
        <EncounterGeneratorModal
          monsters={monsters}
          playerLevels={filter.playerLevels}
          difficulty={filter.difficulty}
          targetXP={totalThreshold}
          onApply={handleApplySuggestion}
          onClose={() => setShowGenerator(false)}
        />
      )}

      {/* Monster Card Modal */}
      {viewingMonster && (
        <MonsterCardModal
          monster={viewingMonster}
          onClose={() => setViewingMonster(null)}
          campaignName={campaignName}
          characters={characters}
        />
      )}
    </div>
  );
}

export default EncounterBuilder;
