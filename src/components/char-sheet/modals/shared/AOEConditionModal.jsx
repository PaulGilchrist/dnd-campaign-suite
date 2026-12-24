import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { normalizeSaveType } from '../../../../services/rules/combat/applyDamage.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, refusedNoEffectResult, logSaveRefusedExternally } from '../../../../services/automation/common/savePrompt.js';
// S298 (owner ruling 2026-12-23 — Class C family-extension of S296/S287): the
// Magical Ambush cast-seam signal fold — per-creature save disadvantage on
// the condition-only-AoE lane, the SAME fold SaveAttackAoeModal (picker lane)
// and aoeService (overlay-armed lane) apply. Reused as-is — never forked.
import { ambushDisadvantagesCreature } from '../../../../services/combat/conditions/hiddenStateService.js';
import { dismissedNoEffectResult, saveEquationText } from './AreaEffectSaveFlow.utils.js';
import Subscriber from '../../../common/Subscriber.jsx';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import AreaEffectTargetModalBase, { TRAP_BLOCKING_EFFECTS, trapEffectBlocksAttack } from './AreaEffectTargetModalBase.jsx';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { ResultsSummaryModal, TargetListRenderer } from './AOEConditionModal.subcomponents.jsx';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';
import './AOEConditionModal.css';

function isTargetExcludedByTraps(c, attackerName) {
    if (!attackerName || !c.name) return false;
    const effects = getRuntimeValue('campaign', 'targetEffects') || [];
    return TRAP_BLOCKING_EFFECTS.some(name => trapEffectBlocksAttack(effects, name, attackerName, c.name));
}

function buildAppliedConditions(effects) {
    return (effects || []).map(e => e.condition || e.type).filter(Boolean);
}

// SP-024: condition-only AoE fail grants must carry an expiry clock — before this
// the granted condition persisted permanently. Clock derived from spell duration data
// (threaded via savePath payload), not hardcoded:
//   round-based ("1 round") / "Instantaneous" → ONE rounds:1 clock anchored on the
//   caster — the app's documented "end of your next turn" convention, drains at round
//   wrap (CLA-045 precedent, expirationQueue.js rounds drain + expireOnCreatureName anchor);
//   minute/hour/day/"until dispelled"/concentration durations (Entangle/Grease twins
//   joining this lane) → no round clock: their condition lives with the spell-duration
//   lifecycle, and a rounds:1 clock here would cut them short (§9 concentration residual).
function resolveConditionClock({ duration, casterName }) {
    const text = String(duration || '').toLowerCase();
    if (/minute|hour|day|dispel|concentration/.test(text)) return null;
    const roundMatch = text.match(/(\d+)\s*rounds?/);
    return { rounds: roundMatch ? parseInt(roundMatch[1], 10) : 1, expireOnCreatureName: casterName };
}

// Generic 'condition' expiration type — clearExpirationEffects.js routes it through
// removeConditionEverywhere (the verified condition-removal lane, massFear precedent).
// A raw condition-name type ('blinded') has NO handler there and would drain silent no-op.
function buildExpirationEffects(conditionList) {
    return (conditionList || []).map(e => ({ type: 'condition', condition: e.condition || e.type })).filter(x => x.condition);
}

function buildConditionAppliedEntry({ targetName, conditionLabel, conditionList, saveDc, saveType, casterName }) {
    return {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: conditionLabel || conditionList.map(e => e.condition || e.type).join(', '),
        dc: saveDc,
        ability: saveType,
        sourceName: casterName,
        timestamp: Date.now(),
    };
}

function buildSaveResultEntry({ casterName, targetName, saveDc, saveType, success, detail }) {
    return {
        type: 'save_result',
        characterName: casterName,
        targetName,
        saveDc,
        saveType,
        success,
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        saveBonus: detail.saveBonus ?? 0,
        description: `${targetName} ${success ? 'succeeded on' : 'failed'} ${saveType} save (DC ${saveDc}, rolled ${detail.roll ?? 0}${detail.saveBonus !== 0 ? ' + ' + detail.saveBonus : ''} = ${detail.total ?? 0})`,
        timestamp: Date.now(),
    };
}

function buildTargetResultEntry(targetName, success, detail, effects) {
    return {
        targetName,
        saveResult: success ? 'success' : 'failure',
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        conditions: success ? [] : buildAppliedConditions(effects),
        appliedDamage: 0,
    };
}

function buildSaveResultRecord(targetName, success, detail) {
    return {
        targetName,
        success,
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        saveBonus: detail.saveBonus ?? 0,
        conditionApplied: !success,
    };
}

async function resolveNpcTarget({ campaignName, casterName, targetName, target, saveType, saveDc, heightenTarget, magicalAmbush, conditionList, conditionLabel, carefulSpellProtected, applyConditionsToTarget, registerConditionExpiry }) {
    const saveBonus = target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;
    // S298: Magical Ambush folds per-creature beside the heighten source —
    // the SAME fold SaveAttackAoeModal.computeNpcSave and
    // aoeService.processAoeNpcs apply (S287 Decision 1ii): the 2024 Invisible
    // condition (armed) disadvantages EVERY creature in the area; the 2014
    // leg keys the per-observer hidden state (the cast-seam signal, resolved
    // at the execution/index.js chokepoint). Book text both rulesets: "any
    // saving throw it makes against the spell" (Sage Advice 2017: area saves
    // included) — this lane forces exactly those.
    const hasSaveDisadvantage = heightenTarget === targetName || ambushDisadvantagesCreature(magicalAmbush, targetName);
    // S298: both dice are drawn unconditionally and min() kept ONLY when the
    // branch is live — the computeNpcSave shape (SaveAttackAoeModal.jsx:73-86).
    // The normal branch keeps the first die (a uniform d20; the second is
    // discarded), so the kept roll is production-identical to the prior inline
    // ternary — and the two consecutive draws make the branch semantics
    // position-independent for the pins (the fold is proven by WHICH die is
    // kept, not by draw coincidence).
    const saveRollRaw1 = Math.floor(Math.random() * 20) + 1;
    const saveRollRaw2 = Math.floor(Math.random() * 20) + 1;
    const saveRoll = hasSaveDisadvantage ? Math.min(saveRollRaw1, saveRollRaw2) : saveRollRaw1;
    const saveTotal = saveRoll + saveBonus;
    const success = saveTotal >= saveDc;

    if (carefulSpellProtected) {
        await addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            targetName,
            saveDc,
            saveType,
            success: true,
            roll: saveRoll,
            total: saveTotal,
            saveBonus,
            description: `${targetName} succeeded on ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal}) — Careful Spell protected`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[AOEConditionModal] Error logging save result:', e); });
        addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: saveRoll,
            total: saveTotal,
            conditions: [],
            appliedDamage: 0,
        });
        return {
            targetName,
            success: true,
            roll: saveRoll,
            total: saveTotal,
            saveBonus,
            conditionApplied: false,
        };
    }

    if (!success) {
        applyConditionsToTarget(targetName, conditionList, campaignName);
        registerConditionExpiry(targetName, conditionList);

        await addEntry(campaignName, {
            type: 'condition',
            action: 'applied',
            characterName: targetName,
            condition: conditionLabel || conditionList.map(e => e.condition || e.type).join(', '),
            dc: saveDc,
            ability: saveType,
            sourceName: casterName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[AOEConditionModal] Error logging condition:', e); });

        await addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            targetName,
            saveDc,
            saveType,
            success: false,
            roll: saveRoll,
            total: saveTotal,
            saveBonus,
            description: `${targetName} failed ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal})`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[AOEConditionModal] Error logging save result:', e); });

        const appliedConditions = conditionList.map(e => e.condition || e.type).filter(Boolean);
        addTargetResult(campaignName, {
            targetName,
            saveResult: 'failure',
            roll: saveRoll,
            total: saveTotal,
            conditions: appliedConditions,
            appliedDamage: 0,
        });
        // SP-024 secondary: return a fail record (was null) so ResultsSummaryModal
        // counts failed targets — display-only, conditions/logs untouched.
        return {
            targetName,
            success: false,
            roll: saveRoll,
            total: saveTotal,
            saveBonus,
            conditionApplied: true,
        };
    }

    await addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        targetName,
        saveDc,
        saveType,
        success: true,
        roll: saveRoll,
        total: saveTotal,
        saveBonus,
        description: `${targetName} succeeded on ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal})`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[AOEConditionModal] Error logging save result:', e); });

    addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveRoll,
        total: saveTotal,
        conditions: [],
        appliedDamage: 0,
    });
    return {
        targetName,
        success: true,
        roll: saveRoll,
        total: saveTotal,
        saveBonus,
        conditionApplied: false,
    };
}


// Shared core for the two save-result lanes (run2#167 🗑 clone resolution):
// local handleSaveResult (:handleSaveResult) and the overlay handleSaveResultOverride
// were near-verbatim clones. Genuine differences are parameterized, not collapsed:
//   - pendingPrompts / setters live in TWO homes of state — local useState on the
//     selection lane, base ctx on the overlay lane (base forwards ctx and ignores
//     the handler's return, AreaEffectTargetModalBase.jsx:211-213);
//   - only the selection lane passes onAllPromptsResolved (its ResultsSummaryModal
//     `showResults` gate); the overlay lane resolves via the base's own
//     `allResolved` ctx render (AreaEffectTargetModalBase.jsx:181), so it has no
//     such gate.
// Accidental drift resolved here toward the file law: every sibling addEntry in
// this file awaits (:450 confirm, resolveNpcTarget :120/:155/:166/:201) — the
// override clone had silently dropped the awaits. Log-completes-before-persist-
// and-broadcast honors the every-automation-must-log rule; the re-sync is
// microtask-ordering only (final state byte-identical), flushed by every lane.
async function handleSaveResultCore({ event, pendingPrompts, claimedPromptIds, campaignName, casterName, saveType, saveDc, conditionLabel, effects, applyConditionsToTarget, registerConditionExpiry, setResults, setPendingPrompts, onAllPromptsResolved }) {
    const detail = event.detail;
    if (!detail || !detail.promptId) return;

    const pendingIndex = pendingPrompts.findIndex(p => p.promptId === detail.promptId);
    if (pendingIndex === -1) return;

    // fixpass#515 FACE-1: claim the prompt BEFORE any await (fixpass#507
    // EyebiteEffectModal idiom) — both lanes feed this core from the SAME
    // component-level Set, so a second save-result for this promptId inside
    // ONE flush dies here and resolution happens exactly ONCE (the tail drain
    // alone cannot stop a same-flush duplicate: both handlers share the stale
    // pendingPrompts closure until React re-renders). No release path: this
    // core has no abort-and-keep-pending branch — every outcome drains.
    if (claimedPromptIds.has(detail.promptId)) return;
    claimedPromptIds.add(detail.promptId);

    const targetName = pendingPrompts[pendingIndex].targetName;
    const success = detail.success;

    if (!success) {
        const conditionList = effects || [{ type: 'blinded', condition: 'blinded' }];
        applyConditionsToTarget(targetName, conditionList, campaignName);
        registerConditionExpiry(targetName, conditionList);

        await addEntry(campaignName, buildConditionAppliedEntry({ targetName, conditionLabel, conditionList, saveDc, saveType, casterName })).catch((e) => { console.error('[AOEConditionModal] Error logging condition:', e); });
        await addEntry(campaignName, buildSaveResultEntry({ casterName, targetName, saveDc, saveType, success: false, detail })).catch((e) => { console.error('[AOEConditionModal] Error logging save result:', e); });
        addTargetResult(campaignName, buildTargetResultEntry(targetName, false, detail, effects));
    } else {
        await addEntry(campaignName, buildSaveResultEntry({ casterName, targetName, saveDc, saveType, success: true, detail })).catch((e) => { console.error('[AOEConditionModal] Error logging save result:', e); });
        addTargetResult(campaignName, buildTargetResultEntry(targetName, true, detail, effects));
    }

    persistAndNotify(getCombatSummary(campaignName), campaignName);

    setResults(prev => [...prev, buildSaveResultRecord(targetName, success, detail)]);
    setPendingPrompts(prev => {
        const updated = prev.filter(p => p.promptId !== detail.promptId);
        if (updated.length === 0 && onAllPromptsResolved) {
            onAllPromptsResolved();
        }
        return updated;
    });
}

// Dismiss hygiene (save-dismissed sweep family, 2026-11-05): the GM's
// un-rolled Dismiss on a queued prompt never dispatches save-result, so this
// modal used to strand its "Waiting for save roll..." row (and the base's
// all-resolved gate) forever — the divine-spark-dismiss softlock shape. The
// queue broadcasts `save-dismissed`; drain the prompt with an honest neutral
// "dismissed — unaffected" result row + a save_dismissed log row (no
// fabricated roll). promptId gating mirrors the save-result lane.
async function handleSaveDismissedCore({ event, pendingPrompts, campaignName, casterName, abilityName, saveType, saveDc, setResults, setPendingPrompts, onAllPromptsResolved }) {
    const detail = event.detail;
    if (!detail || !detail.promptId) return;

    const pendingIndex = pendingPrompts.findIndex(p => p.promptId === detail.promptId);
    if (pendingIndex === -1) return;

    const targetName = pendingPrompts[pendingIndex].targetName;

    await logSaveDismissed(campaignName, { casterName, abilityName, targetName, saveDc, saveType, logPrefix: '[AOEConditionModal]' });

    setResults(prev => (prev.some(r => r.targetName === targetName) ? prev : [...prev, dismissedNoEffectResult(targetName)]));
    setPendingPrompts(prev => {
        const updated = prev.filter(p => p.promptId !== detail.promptId);
        if (updated.length === 0 && onAllPromptsResolved) {
            onAllPromptsResolved();
        }
        return updated;
    });
}


// Shared core for the two ability_use lanes (fix#227 clone-debt (b), step 2 of 2 —
// consolidate AFTER drift-fix, per fix#269 degenerate-fold lesson inverted): the
// selection-lane handleCreatureSelectionConfirm (:481-era) and overlay-lane
// handleApplyOverride (:557-era) were ~90pct clones whose only real divergence was
// the D4-await drift, already adjudicated and repaired in the override lane (see
// comment there). Genuine ~10pct differences are parameterized, not collapsed
// (fix#246 honest-split), mirroring the handleSaveResultCore two-homes idiom above:
//   - setter homes differ: local useState on the selection lane vs base ctx on the
//     overlay lane (base forwards ctx and ignores the handler's return,
//     AreaEffectTargetModalBase.jsx:153);
//   - only the selection lane gates ResultsSummaryModal via onAllSelectedResolved;
//     the base renders resolution itself.
async function abilityUseCore({ campaignName, casterName, abilityName, saveDc, saveType, selectedNames, resolveAllSaves, setResults, setPendingPrompts, onAllSelectedResolved }) {
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName,
        description: `${abilityName}: Selecting ${selectedNames.length} target(s) for save (DC ${saveDc} ${saveType})`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[AOEConditionModal] Error logging feature use:', e); });

    const { results: newResults, prompts } = await resolveAllSaves(selectedNames);
    setResults(newResults);
    setPendingPrompts(prompts);
    if (onAllSelectedResolved) onAllSelectedResolved();
}


function AOEConditionModal({
    action,
    playerStats,
    campaignName,
    _shape,
    range,
    duration,
    saveType,
    saveDc,
    effects,
    conditionLabel,
    activeOverlay,
    metamagicCareful,
    metamagicHeighten,
    // S298 optional Magical Ambush cast-seam signal (byte-inert undefined
    // default): the S287 signal shape { mode, armed, hiddenFromAll, hiddenFrom }
    // stamped at the execution/index.js CLA-219 chokepoint and threaded by
    // savePath's buildConditionOnlyAoePopup — ABSENT for casters without the
    // magical_ambush passive (honest absence, the S287 metaCtx shape) and for
    // every other condition-only-AoE row. The modal folds it per-creature
    // beside the heighten source (resolveNpcTarget) and onto the player prompt
    // payload (CLA-063 machine truth): 2024 Invisible condition (armed) =
    // every creature; 2014 = the covered observers of the per-observer hidden
    // state.
    magicalAmbush,
    onClose,
}) {
    const [resultsState, setResults] = useState([]);
    const [pendingPrompts, setPendingPrompts] = useState([]);
    const [showResults, setShowResults] = useState(false);
    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom):
    // the external-clear terminal face + the once-per-face synchronous gate +
    // the live-queue mirror for the OVERLAY lane (the base's own ctxRef
    // idiom — the selection lane keeps its LOCAL queue, no mirror). See the
    // detector comment below for the full stranding/falsifier law.
    const [clearedExternally, setClearedExternally] = useState(false);
    const clearedExternallyRaisedRef = useRef(false);
    const laneCtxRef = useRef(null);

    // Entrance focus + stranded-close restore for the TERMINAL face's
    // .sp-overlay root (backlog 2026-11-17 sp-overlay adoption — the
    // SaveAttackAoeModal terminal-face precedent, ready-gated per the hook's
    // ListenerHost lane, the InlineChoiceModals shape): the face mounts
    // INSIDE this component's render on the clearedExternally flip, so
    // `ready` holds the tier until the face exists — the effect then pulls
    // focus to the face's first focusable (Cancel) and the cleanup restores
    // a stranded focus on close. The ref rides the face's overlay root; the
    // overlay lane renders no face here, so that lane keeps the base's own
    // tier untouched.
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef, clearedExternally);

    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom), shared by BOTH save-result lanes (selection-lane listener + overlay-
    // lane base ctx) — one Set per component instance, so a same-flush duplicate
    // promptId dies at handleSaveResultCore's claim guard in either lane.
    const claimedPromptIdsRef = useRef(new Set());

    // fix#227 clone-debt (a): was TWO byte-identical unmount-reset useEffects plus a
    // no-op shell. fix#229's dead-cleanup-noop lane adjudicated the survivor: local
    // useState resets on unmount are React no-ops and this effect holds no
    // subscription — removed with the pair (CreatureSelectionModal:47's cancelled-flag
    // counterexample does NOT apply: no abort flag, no async write, local state only).
    const [heightenTarget, setHeightenTarget] = useState(null);

    const isCarefulSpell = metamagicCareful || false;
    const allyList = isCarefulSpell ? getAllyList(playerStats.name) : null;
    const isCarefulAlly = useCallback((name) => allyList ? allyList.includes(name) : false, [allyList]);

    const applyConditionsToTarget = useCallback((targetName, conditionList, campaignName) => {
        const storedConditions = getRuntimeValue(targetName, 'activeConditions') || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const newConditions = conditions.filter(c => {
            const lowerC = String(c).toLowerCase();
            return !conditionList.some(e => (e.condition || e.type || '').toLowerCase() === lowerC);
        });
        conditionList.forEach(e => {
            const cond = e.condition || e.type;
            if (cond && !newConditions.some(c => String(c).toLowerCase() === cond.toLowerCase())) {
                newConditions.push(cond);
            }
        });
        setRuntimeValue(targetName, 'activeConditions', newConditions, campaignName);
    }, []);

    // SP-024: ONE addExpiration per failing target (all fail conditions in a single
    // clock — §38/CLA-045: sequential addExpiration calls race, one clock survives).
    const registerConditionExpiry = useCallback((targetName, conditionList) => {
        const clock = resolveConditionClock({ duration, casterName: playerStats.name });
        if (!clock) return;
        addExpiration({
            attackerName: playerStats.name,
            targetName,
            effects: buildExpirationEffects(conditionList),
            campaignName,
            rounds: clock.rounds,
            expireOnCreatureName: clock.expireOnCreatureName,
        });
    }, [duration, campaignName, playerStats.name]);

    const resolveAllSaves = useCallback(async (selectedNames) => {
        const combatSummary = getCombatSummary(campaignName);
        if (!combatSummary) return { results: [], prompts: [] };

        const conditionList = effects || [{ type: 'blinded', condition: 'blinded' }];
        const results = [];
        const prompts = [];

        storeSpellLastAttack(campaignName, {
            casterName: playerStats.name,
            spellName: action.name,
            saveType,
            saveDc,
            attackScope: 'aoe',
        });

        for (const targetName of selectedNames) {
            const target = combatSummary.creatures.find(c => c.name === targetName);
            if (!target) continue;

            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = target.type !== 'player';

            if (isNpc) {
                const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);
                const npcResult = await resolveNpcTarget({
                    campaignName, casterName: playerStats.name, targetName, target, saveType, saveDc,
                    heightenTarget, magicalAmbush, conditionList, conditionLabel, carefulSpellProtected, applyConditionsToTarget,
                    registerConditionExpiry,
                });
                if (npcResult) results.push(npcResult);
            } else {
                const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);

                if (carefulSpellProtected) {
                    results.push({
                        targetName,
                        success: true,
                        roll: null,
                        total: 0,
                        saveBonus: 0,
                        conditionApplied: false,
                    });
                } else {
                    const promptId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

                    sendSavePrompt(campaignName, {
                        promptId,
                        targetName,
                        saveType: saveType,
                        saveDc: saveDc,
                        sourceName: playerStats.name,
                        // S298: CLA-063 machine truth — the prompt payload
                        // carries the per-creature Magical Ambush fold
                        // (getSaveDisadvantage consumes `disadvantage`), the
                        // PC face of the same fold the auto-rolled NPC leg
                        // above applies. FALSE is byte-inert for every other
                        // caster (ambushDisadvantagesCreature is pure on the
                        // signal — undefined never disadvantages).
                        // S300 re-audit (owner doctrine 2026-12-23): Heightened
                        // Spell folds onto the PC face beside the ambush fold —
                        // the SAME boolean the NPC leg above and
                        // SaveAttackAoeModal.promptDisadvantage
                        // (SaveAttackAoeModal.jsx:123-124) apply. Book (both
                        // editions): Heightened gives "one target of the spell"
                        // Disadvantage on its save(s) — one of the spell's
                        // targets, AoE included (2014 PHB Metamagic "give one
                        // target of the spell disadvantage on its first saving
                        // throw" + 2024 PHB "one target of the spell
                        // Disadvantage on saves"; FoundryVTT SRD packs carry
                        // both verbatim). The picker lists every creature in
                        // the area, so a heighten selection on a PC used to
                        // drop the paid metamagic on this leg only.
                        // heightenTarget null ⇒ the fold is byte-inert.
                        disadvantage: heightenTarget === targetName || ambushDisadvantagesCreature(magicalAmbush, targetName),
                    });

                    const existingPrompts = Array.from(getRuntimeValue('campaign', 'pendingSaveListenerPrompts', campaignName) || []); // fix#339 (#1520-family): read/write symmetric channel vocabulary per fix#153/#198 — reader is arity-2 (useRuntimeState.js:63), scope = SSE-mirrored active-campaign store until #1520
                    existingPrompts.push(promptId);
                    setRuntimeValue('campaign', 'pendingSaveListenerPrompts', existingPrompts, campaignName);

                    prompts.push({ promptId, targetName });
                }
            }
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        return { results, prompts };
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, isCarefulSpell, isCarefulAlly, heightenTarget, magicalAmbush, effects, conditionLabel, applyConditionsToTarget, registerConditionExpiry]);

    const handleSaveResult = useCallback((event) => handleSaveResultCore({
        event,
        pendingPrompts,
        claimedPromptIds: claimedPromptIdsRef.current,
        campaignName,
        casterName: playerStats.name,
        saveType,
        saveDc,
        conditionLabel,
        effects,
        applyConditionsToTarget,
        registerConditionExpiry,
        setResults,
        setPendingPrompts,
        // Selection-lane-only difference: open the ResultsSummaryModal once the
        // last prompt resolves. (Defensive arm — confirm already set showResults
        // — retained verbatim-in-behavior per run2#167.)
        onAllPromptsResolved: () => setShowResults(true),
    }), [campaignName, saveDc, saveType, pendingPrompts, effects, conditionLabel, applyConditionsToTarget, registerConditionExpiry, playerStats.name]);

    const handleSaveDismissed = useCallback((event) => handleSaveDismissedCore({
        event,
        pendingPrompts,
        campaignName,
        casterName: playerStats.name,
        abilityName: action.name,
        saveType,
        saveDc,
        setResults,
        setPendingPrompts,
        onAllPromptsResolved: () => setShowResults(true),
    }), [campaignName, saveDc, saveType, pendingPrompts, action.name, playerStats.name]);

    useEffect(() => {
        if (pendingPrompts.length === 0) return;
        const handleSaveEvent = (event) => {
            handleSaveResult(event);
        };
        const handleDismissedEvent = (event) => {
            handleSaveDismissed(event);
        };
        window.addEventListener('save-result', handleSaveEvent);
        window.addEventListener('save-dismissed', handleDismissedEvent);
        return () => {
            window.removeEventListener('save-result', handleSaveEvent);
            window.removeEventListener('save-dismissed', handleDismissedEvent);
        };
    }, [pendingPrompts.length, handleSaveResult, handleSaveDismissed]);

    const combatSummary = getCombatSummary(campaignName);
    const isOverlayTargeted = playerStats.targetName?.startsWith('overlay-');

    const eligibleTargets = useMemo(() => {
        if (!combatSummary?.creatures) return [];
        return combatSummary.creatures
            .filter(c => !isTargetExcludedByTraps(c, playerStats.name))
            .map(c => ({
                ...c,
                carefulSpellProtected: isCarefulSpell && isCarefulAlly(c.name),
            }));
    }, [combatSummary, isCarefulSpell, isCarefulAlly, playerStats.name]);

    const getCreatureTargets = () => {
        return eligibleTargets.map(c => ({
            name: c.name,
            type: c.type,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            carefulSpellProtected: c.carefulSpellProtected,
        }));
    };

    // Selection lane wrapper: local useState setters + ResultsSummaryModal gate
    // (showResults is already set by confirm; the gate here mirrors the ordering of
    // the pre-consolidation handler exactly — results, prompts, then gate).
    const handleCreatureSelectionConfirm = useCallback((selectedNames) => abilityUseCore({
        campaignName,
        casterName: playerStats.name,
        abilityName: action.name,
        saveDc,
        saveType,
        selectedNames,
        resolveAllSaves,
        setResults,
        setPendingPrompts,
        onAllSelectedResolved: () => setShowResults(true),
    }), [campaignName, playerStats.name, action.name, saveDc, saveType, resolveAllSaves]);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    const extraState = { heightenTarget, setHeightenTarget };

    const renderBody = (ctx) => {
        // fixpass#871: mirror the base's fresh ctx during render (the base's
        // own ctxRef idiom) — the overlay-lane retire-echo detector reads the
        // LIVE queue from here, never a stale closure.
        laneCtxRef.current = ctx;
        if (!ctx.processing && !ctx.allResolved) {
            return (
                <>
                    <p>Select creatures in the area of effect. Each must make a <strong>{saveType}</strong> saving throw (DC {saveDc}).</p>
                    <p className="sp-note">On a failed save, target becomes <strong>{conditionLabel}</strong>.</p>
                    {metamagicHeighten && <p className="sp-note">Heightened Spell: select one target for disadvantage on its first save.</p>}
                    <p className="sp-note">Targets selected: {ctx.selected.size}/{ctx.eligibleTargets.length}</p>
                    <TargetListRenderer eligibleTargets={ctx.eligibleTargets} selected={ctx.selected} toggleTarget={ctx.toggleTarget} heightenTarget={ctx.heightenTarget} setHeightenTarget={ctx.setHeightenTarget} metamagicHeighten={metamagicHeighten} />
                </>
            );
        }

        if (ctx.processing || ctx.pendingPrompts.length > 0) {
            return (
                <>
                    {clearedExternally && (
                        <p className="sp-note sp-note-danger" role="alert" data-testid="external-clear-refusal">
                            <i className="fa-solid fa-triangle-exclamation"></i> The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect.
                        </p>
                    )}
                    <p>Resolving {saveType} saving throws (DC {saveDc})...</p>
                    <div className="abjure-results-list">
                        {ctx.results.map(r => (
                            <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                                <strong>{r.targetName}</strong>: {r.refused
                                    ? 'Save refused — no effect'
                                    : r.dismissed
                                        ? 'Save dismissed — unaffected'
                                        : r.success
                                            ? `Saved — unaffected (${saveEquationText(r, saveDc)})`
                                            : `Failed — ${conditionLabel}! (${saveEquationText(r, saveDc)})`}
                            </div>
                        ))}
                        {ctx.pendingPrompts.map(p => (
                            <div key={p.promptId} className="abjure-result abjure-result-pending">
                                <strong>{p.targetName}</strong>: <em>Waiting for save roll...</em>
                            </div>
                        ))}
                    </div>
                    {ctx.allResolved && !clearedExternally && (
                        <p className="sp-note aoe-condition-resolved-note">All targets resolved.</p>
                    )}
                </>
            );
        }

        return null;
    };

    const renderActions = (ctx) => {
        // fixpass#871: the external-clear face is TERMINAL Cancel-only — the
        // landed zero-progress doctrine gates Retry off, and the base's null
        // actions path (processing, prompts drained) never presents for a
        // refused cast.
        if (clearedExternally) {
            return (
                <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
            );
        }
        if (!ctx.processing && !ctx.allResolved) {
            return (
                <>
                    <button className="sp-roll-btn" onClick={() => ctx.handleApply()} disabled={ctx.selected.size === 0 || ctx.processing} type="button">
                        <i className="fa-solid fa-dice-d20"></i> {action.name} ({ctx.selected.size} target{ctx.selected.size !== 1 ? 's' : ''})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                </>
            );
        }
        return null;
    };

    // Overlay lane wrapper (fix#227 clone-debt (b)): reads/writes the BASE ctx
    // setters and passes no gate — the base renders resolution itself (two-homes note
    // at handleSaveResultCore). The awaits the pre-consolidation lane silently dropped
    // live in the shared core now, so both lanes log ability_use BEFORE resolveAllSaves'
    // per-target save_result/condition writes. Base ignores the returned promise
    // (AreaEffectTargetModalBase.jsx:153 discards the returned promise), so the
    // async shape is contract-safe.
    const handleApplyOverride = useCallback((ctx) => {
        if (ctx.selected.size === 0) return;
        ctx.setProcessing(true);
        return abilityUseCore({
            campaignName,
            casterName: playerStats.name,
            abilityName: action.name,
            saveDc,
            saveType,
            selectedNames: Array.from(ctx.selected),
            resolveAllSaves,
            setResults: ctx.setResults,
            setPendingPrompts: ctx.setPendingPrompts,
        });
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, resolveAllSaves]);

    // Overlay-lane wrapper: reads/writes the BASE ctx state (two-homes-of-state
    // difference from handleSaveResult) and has no all-resolved gate — the base
    // renders resolution itself.
    const handleSaveResultOverride = useCallback((event, ctx) => handleSaveResultCore({
        event,
        pendingPrompts: ctx.pendingPrompts,
        claimedPromptIds: claimedPromptIdsRef.current,
        campaignName,
        casterName: playerStats.name,
        saveType,
        saveDc,
        conditionLabel,
        effects,
        applyConditionsToTarget,
        registerConditionExpiry,
        setResults: ctx.setResults,
        setPendingPrompts: ctx.setPendingPrompts,
    }), [campaignName, saveDc, saveType, effects, conditionLabel, applyConditionsToTarget, registerConditionExpiry, playerStats.name]);

    // Overlay-lane dismiss companion (save-dismissed sweep family, 2026-11-05):
    // drains the BASE ctx pending row so the base's allResolved gate still
    // fires (results.length >= selected includes the neutral dismissed row).
    const handleSaveDismissedOverride = useCallback((event, ctx) => handleSaveDismissedCore({
        event,
        pendingPrompts: ctx.pendingPrompts,
        campaignName,
        casterName: playerStats.name,
        abilityName: action.name,
        saveType,
        saveDc,
        setResults: ctx.setResults,
        setPendingPrompts: ctx.setPendingPrompts,
    }), [campaignName, saveDc, saveType, action.name, playerStats.name]);

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit): the
    // admin-clear / campaign-DELETE lanes null-echo every live savePrompt-*
    // key before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
    // SavePromptModal retires its queued prompt SILENTLY on that echo — no
    // save-result / save-dismissed reaches this producer, so the pending row
    // used to strand BOTH lanes: the selection lane's ResultsSummary counts
    // froze at "0 saved, 0 failed" forever, and the overlay lane's
    // "Waiting for save roll..." row + the base's all-resolved gate never
    // drained (the buttonless freeze). Detection rides the ONE shared
    // campaign SSE connection (Subscriber; never a second EventSource). TWO
    // homes of state (the handleSaveResultCore two-homes law): the OVERLAY
    // lane reads the base's LIVE queue through laneCtxRef (stashed during
    // renderBody — the base's own ctxRef idiom) and drains through the ctx
    // setters; the SELECTION lane reads/drain its LOCAL queue. A normal save
    // can NEVER false-positive: the drain runs synchronously on the window
    // event BEFORE SavePromptModal's clearPrompt DELETE publishes the
    // cleared-key echo — the membership check misses a drained prompt (the
    // #816 falsifier, pinned per-face). Honest exit: refuse-drain through
    // this file's own row vocabulary (refusal row + save_refused log row +
    // queue drain) + the TERMINAL Cancel-only face (overlay: renderActions
    // gates the null-actions path; selection: the face replaces the summary
    // — ResultsSummaryModal has no refused branch and never presents for a
    // refused cast). No condition applied.
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const overlayLane = Boolean(isOverlayTargeted && activeOverlay);
        const lane = overlayLane ? laneCtxRef.current : null;
        const queue = overlayLane ? lane?.pendingPrompts : pendingPrompts;
        const orphaned = findPendingSavePromptByKeySuffix(queue, keySuffix);
        if (!orphaned) return;
        const setResultsFn = lane ? lane.setResults : setResults;
        const setPendingPromptsFn = lane ? lane.setPendingPrompts : setPendingPrompts;

        console.error(`[AOEConditionModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        setResultsFn(prev => (prev.some(r => r.targetName === orphaned.targetName) ? prev : [...prev, refusedNoEffectResult(orphaned.targetName)]));
        setPendingPromptsFn(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: playerStats.name, abilityName: action.name, targetName: orphaned.targetName, saveDc, saveType, logPrefix: '[AOEConditionModal]' });

        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
            // The face's durable record (the terminal face renders no summary —
            // face-3 discipline): the external cause + the terminal posture.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'save_refused',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `${action.name} — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No condition was applied.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[AOEConditionModal] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, pendingPrompts, isOverlayTargeted, activeOverlay]);

    if (isOverlayTargeted && activeOverlay) {
        return (
            <>
                <AreaEffectTargetModalBase
                    combatSummary={combatSummary}
                    attackerName={playerStats.name}
                    attackerPos={null}
                    saveDc={saveDc}
                    campaignName={campaignName}
                    mapData={null}
                    featureName={action.name}
                    saveType={saveType}
                    rangeFeet={range}
                    onClose={onClose}
                    icon="fa-solid fa-dice-d20"
                    handleApplyOverride={handleApplyOverride}
                    handleSaveResultOverride={handleSaveResultOverride}
                    handleSaveDismissedOverride={handleSaveDismissedOverride}
                    extraState={extraState}
                    renderBody={renderBody}
                    renderActions={renderActions}
                />
                {/* fixpass#871: the prompt-retire-echo detection lane rides the
                    ONE shared campaign SSE connection (sseClient multiplexes)
                    and stays mounted for the modal's whole life — subsequent
                    orphan echoes drain one prompt each against the live queue
                    while the terminal face stands. */}
                <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
            </>
        );
    }

    return (
        <>
            {/* display is dynamic (derived from showResults state) — dynamic-data exception, stays inline */}
            <div style={{ display: showResults ? 'none' : undefined }}>
                <CreatureSelectionModal
                    title={action.name}
                    icon="fa-dice-d20"
                    targets={getCreatureTargets()}
                    description={`Select creatures in the area of effect. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`}
                    note={`On a failed save, target becomes <strong>${conditionLabel}</strong>.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`}
                    confirmLabel={action.name}
                    confirmIcon="fa-dice-d20"
                    onConfirm={handleCreatureSelectionConfirm}
                    onSkip={handleCreatureSelectionSkip}
                    metamagicHeighten={metamagicHeighten}
                    heightenTarget={heightenTarget}
                    setHeightenTarget={setHeightenTarget}
                    // Overlay auto-select + distance badges — mirrors the
                    // SaveAttackAoeModal picker wiring (CreatureTargetPopups.jsx:25-27
                    // pattern); the modal's effect self-resolves the armed cs target.
                    campaignName={campaignName}
                    attackerName={playerStats.name}
                    rangeFt={range}
                />
            </div>
            {/* fixpass#871: the external-clear TERMINAL face REPLACES the
                ResultsSummaryModal for a refused cast — the summary's row
                renderer has no refused branch (success:true would read as
                "Saved — unaffected", a lie) and its frozen counts never
                present for a cast that was cleared mid-prompt. Cancel-only
                (the zero-progress doctrine gates Retry off). */}
            {clearedExternally ? (
                <div className="sp-overlay" ref={overlayRef}>
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-solid fa-dice-d20"></i> {action.name}
                        </div>
                        <div className="sp-body">
                            <p className="sp-note sp-note-danger" role="alert" data-testid="external-clear-refusal">
                                <i className="fa-solid fa-triangle-exclamation"></i> The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect.
                            </p>
                            <div className="abjure-results-list">
                                {resultsState.map(r => (
                                    <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                                        <strong>{r.targetName}</strong>: {r.refused
                                            ? 'Save refused — no effect'
                                            : r.dismissed
                                                ? 'Save dismissed — unaffected'
                                                : r.success
                                                    ? `Saved — unaffected (${saveEquationText(r, saveDc)})`
                                                    : `Failed — ${conditionLabel}! (${saveEquationText(r, saveDc)})`}
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="sp-actions">
                            <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                        </div>
                    </div>
                </div>
            ) : showResults ? (
                <ResultsSummaryModal
                    results={resultsState}
                    conditionLabel={conditionLabel}
                    saveDc={saveDc}
                    onClose={onClose}
                />
            ) : null}
            {/* fixpass#871: the detection lane — selection lane reads the LOCAL
                queue (no base mirror); stays mounted for the modal's whole
                life so subsequent orphan echoes drain one prompt each. */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default AOEConditionModal;
