import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { getDistanceFeet } from '../../../../services/rules/combat/rangeValidation.js';
import { isDistanceInRange } from '../../../../services/rules/combat/rangeCheck.js';
import { isApplyBusy, setApplyBusy } from './areaEffectModalInstances.js';
import { createOverlay, hitTestOverlay } from '../../../../models/SpellOverlay.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { registerLiveSaveListener, unregisterLiveSaveListener } from '../../../../services/automation/common/savePrompt.js';
import { isCreaturePresent } from '../../../../services/combat/creaturePresence.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

// CLA-303: Turn Undead target validity — dead creatures are invalid; trust the
// monsterType joined onto combatSummary first, then fall back to a suffix-strip
// monsters.json lookup ("Skeleton 1" -> "Skeleton") for legacy combatSummaries.
function isTurnUndeadValidTarget(c, monsters) {
  if ((c.currentHp ?? 1) <= 0) return false;
  if (c.monsterType) return String(c.monsterType).toLowerCase() === 'undead';
  const baseName = (c.name || '').replace(/\s+\d+$/, '');
  const monster = Array.isArray(monsters) ? monsters.find(m => m.name?.toLowerCase() === baseName.toLowerCase()) : undefined;
  if (!monster || String(monster.type).toLowerCase() !== 'undead') return false;
  return true;
}

function findTargetGridPosition(mapData, name) {
  return mapData.players?.find(p => p.name === name) || mapData.placedItems?.find(i => i.name === name);
}

function canUseShapeOverlay(shape, gridX, gridY) {
  return !!shape && gridX != null && gridY != null;
}

function shapeOverlayCovers({ shape, gridX, gridY, targetPos, rangeFeet, coneAngle, widthFt }) {
  const tempOverlay = createOverlay(shape, gridX, gridY, 0, {
    radiusFt: rangeFeet,
    sizeFt: rangeFeet,
    distanceFt: rangeFeet,
    coneAngle: coneAngle || 53,
    widthFt: widthFt || 5,
  });
  // Phase 6 flight (owner ruling Q5): the cover check is an adjudication lane —
  // the target's altitude rides in, so a flyer above a floor template reads
  // uncovered exactly as the cast lane reads it.
  return hitTestOverlay(tempOverlay, targetPos.gridX, targetPos.gridY, targetPos.altitudeFt);
}

// #171 clone consolidation (fix#227 house pattern, sibling AOEConditionModal.jsx:15-33):
// four get*Blocked useCallback clones proved byte-identical under effect-name normalization —
// single genuine axis is the te.effect name literal. One core, four effect keys looped.
// eslint-disable-next-line react-refresh/only-export-components
export const TRAP_BLOCKING_EFFECTS = ['forcecage', 'maze', 'banishment', 'imprisonment'];

// eslint-disable-next-line react-refresh/only-export-components
export function trapEffectBlocksAttack(effects, effectName, attackerName, targetName) {
  if (!Array.isArray(effects) || effects.length === 0) return false;
  const attackerTrapped = effects.some(te => te.effect === effectName && te.target === attackerName);
  const targetTrapped = effects.some(te => te.effect === effectName && te.target === targetName);
  if (!attackerTrapped && !targetTrapped) return false;
  if (!attackerTrapped || !targetTrapped) return true;
  const attackerSources = effects
    .filter(te => te.effect === effectName && te.target === attackerName)
    .map(te => te.source);
  return !effects.some(te => te.effect === effectName && te.target === targetName && attackerSources.includes(te.source));
}

function AreaEffectTargetModalBase({
  combatSummary,
  attackerName,
  attackerPos,
  saveDc,
  campaignName,
  mapData,
  monsters,
  featureName,
  saveType,
  rangeFeet,
  onClose,
  characters,
  icon = 'fa-solid fa-dice-d20',
  handleApplyOverride,
  handleSaveResultOverride,
  handleSaveDismissedOverride,
  extraState = {},
  onAllResolved,
  renderBody,
  renderActions,
  turnUndead = false,
  shape,
  coneAngle,
  widthFt,
  attackerGridX,
  attackerGridY,
  includeCaster = false,
  maxTargets = Infinity,
}) {
  const [selected, setSelected] = useState(new Set());
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState([]);
  const [pendingPrompts, setPendingPrompts] = useState([]);

  const eligibleTargets = useMemo(() => {
    if (!combatSummary?.creatures) return [];
    return combatSummary.creatures.filter(c => {
      if (!isCreaturePresent(c)) return false;
      if (!includeCaster && c.name === attackerName) return false;
      if (turnUndead && !isTurnUndeadValidTarget(c, monsters)) return false;
      if (attackerName && c.name) {
        const effects = getRuntimeValue('campaign', 'targetEffects') || [];
        if (TRAP_BLOCKING_EFFECTS.some(effectName => trapEffectBlocksAttack(effects, effectName, attackerName, c.name))) return false;
      }
      if (!mapData || !attackerPos) return true;
      const targetPos = findTargetGridPosition(mapData, c.name);
      if (!targetPos) return true;
      if (canUseShapeOverlay(shape, attackerGridX, attackerGridY)) {
        return shapeOverlayCovers({ shape, gridX: attackerGridX, gridY: attackerGridY, targetPos, rangeFeet, coneAngle, widthFt });
      }
      return isDistanceInRange(getDistanceFeet(attackerPos, { gridX: targetPos.gridX, gridY: targetPos.gridY }), rangeFeet);
    });
  }, [combatSummary, attackerName, mapData, attackerPos, rangeFeet, turnUndead, monsters, shape, coneAngle, widthFt, attackerGridX, attackerGridY, includeCaster]);

  const toggleTarget = useCallback((name) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(name)) { next.delete(name); }
      else if (next.size < maxTargets) { next.add(name); }
      return next;
    });
  }, [maxTargets]);

  // Overlay consumers shadow the base selection with extraState.selected
  // (spread onto ctxRef below — the same merged value renderBody/renderActions
  // consume). Consult that effective value here: the base's own `selected`
  // stays empty forever on those lanes, so reading it made
  // `results.length >= selected.size` trivially true and flipped allResolved
  // on the setProcessing(true) flush — committing empty-result summaries
  // (#226 zero-row race).
  const effectiveSelected = 'selected' in extraState ? extraState.selected : selected;
  const allResolved = processing && pendingPrompts.length === 0 && results.length >= effectiveSelected.size;

  useEffect(() => {
    if (onAllResolved && allResolved) {
      onAllResolved({ results, selected: effectiveSelected, processing, pendingPrompts });
    }
  }, [allResolved, onAllResolved, results, effectiveSelected, processing, pendingPrompts]);

  const handleApplyOverrideRef = useRef(() => {});
  // eslint-disable-next-line server-first/no-local-game-state
  const handleSaveResultOverrideRef = useRef(() => {});
  // eslint-disable-next-line server-first/no-local-game-state
  const handleSaveDismissedOverrideRef = useRef(() => {});

  handleApplyOverrideRef.current = handleApplyOverride || (() => {});
  handleSaveResultOverrideRef.current = handleSaveResultOverride || (() => {});
  handleSaveDismissedOverrideRef.current = handleSaveDismissedOverride || (() => {});

  const ctxRef = useRef({
    processing: false, allResolved: false, selected: new Set(), eligibleTargets: [],
    results: [], pendingPrompts: [], toggleTarget: () => {},
    handleApply: () => {}, handleSaveResult: () => {}, handleSaveDismissed: () => {},
    saveType, saveDc, rangeFeet, featureName, maxTargets,
    combatSummary, attackerName, campaignName, mapData, onClose, characters,
    setSelected, setProcessing, setResults, setPendingPrompts,
  });

  const handleApply = useCallback(() => {
    if (isApplyBusy()) return;
    setApplyBusy(true);
    // Catch release (fixpass#538 — the base-lane twin of fixpass#527's
    // picker-lane catch, #510-#512 law): the override REJECTED or threw
    // synchronously. Every census consumer commits base state only after its
    // await resolves (SaveAttackHeal, AOECondition's abilityUseCore) or as its
    // last statements (SetCondition, BlindnessDeafness), so a reject leaves
    // NOTHING committed on this lane. Release both stuck latches: the
    // module-global applyBusy (its designed release — the effect keyed on
    // processing — can never fire while processing stays stuck, and the flag is
    // page-wide: one wedged consumer blocks every base-mounted modal's apply)
    // and processing (the consumers' action faces stay hidden while it holds).
    // The loud log IS this lane's error surface: no consumer draws a UI error
    // face and nothing above this handler catches, so re-throwing would only
    // mint an unhandled rejection (#527's picker re-throw rode
    // CreatureSelectionModal's face — this lane has no such host). Sync throw
    // AND async reject both land here (SetCondition/BlindnessDeafness throw
    // synchronously, e.g. on a vanished combatSummary).
    const releaseOnReject = (e) => {
      setApplyBusy(false);
      setProcessing(false);
      console.error('[AreaEffectTargetModalBase] apply rejected:', e);
    };
    try {
      Promise.resolve(handleApplyOverrideRef.current(ctxRef.current)).catch(releaseOnReject);
    } catch (e) {
      releaseOnReject(e);
    }
  }, []);

  const handleSaveResult = useCallback((event) => {
    handleSaveResultOverrideRef.current(event, ctxRef.current);
  }, []);

  // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): same lifetime
  // as the save-result listener — while the lane is processing, forward the
  // queue's un-rolled Dismiss broadcast to the consumer's override so it can
  // drain the stranded pending row (opt-in: consumers without an override
  // keep the previous inert behavior).
  const handleSaveDismissed = useCallback((event) => {
    handleSaveDismissedOverrideRef.current(event, ctxRef.current);
  }, []);
  // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
  const overlayRef = useRef(null);
  useOverlayEntranceFocus(overlayRef);

  ctxRef.current = {
    processing, allResolved, selected, eligibleTargets,
    results, pendingPrompts, toggleTarget,
    handleApply, handleSaveResult, handleSaveDismissed,
    saveType, saveDc, rangeFeet, featureName, maxTargets,
    combatSummary, attackerName, campaignName, mapData, onClose, characters,
    setSelected, setProcessing, setResults, setPendingPrompts,
    // Caution: spread LAST — extraState keys silently shadow the base state
    // above, so a consumer passing pendingPrompts/setPendingPrompts here
    // would shadow the base queue (#530 follow-on).
    ...extraState,
  };

  useEffect(() => {
    if (!processing) return;
    window.addEventListener('save-result', handleSaveResult);
    return () => window.removeEventListener('save-result', handleSaveResult);
  }, [processing, handleSaveResult]);

  // Live-consumer registration (bug-replayed-save-prompt-resolves-with-zero-
  // consequences): while the queue owns pending prompts this page IS the
  // consumer — mark their promptIds in the page-local live-listener registry
  // (the useSaveResultListener discipline from AreaEffectSaveFlow.utils.js,
  // bug-aoe-live-save-stamped-reload-lapse) so the SavePromptModal resolve
  // seam's durable replayed-save apply side no-ops beside this live chain.
  // Deps key on the array so a drain/unmount clears settled ids and survivors
  // stay marked.
  useEffect(() => {
    const promptIds = pendingPrompts.map(p => p.promptId).filter(Boolean);
    if (promptIds.length === 0) return undefined;
    promptIds.forEach(id => registerLiveSaveListener(id, campaignName));
    return () => promptIds.forEach(unregisterLiveSaveListener);
  }, [pendingPrompts, campaignName]);

  useEffect(() => {
    if (!processing) return;
    window.addEventListener('save-dismissed', handleSaveDismissed);
    return () => window.removeEventListener('save-dismissed', handleSaveDismissed);
  }, [processing, handleSaveDismissed]);

  useEffect(() => {
    if (processing) return;
    setApplyBusy(false);
  }, [processing]);

  const ctx = ctxRef.current;

  return (
    <div className="sp-overlay" ref={overlayRef}>
      <div className="sp-modal">
        <div className="sp-header">
          <i className={icon}></i> {featureName}
        </div>
        <div className="sp-body">
          {renderBody ? renderBody(ctx) : null}
        </div>
        <div className="sp-actions">
          {renderActions ? renderActions(ctx) : null}
        </div>
      </div>
    </div>
  );
}

export default AreaEffectTargetModalBase;
