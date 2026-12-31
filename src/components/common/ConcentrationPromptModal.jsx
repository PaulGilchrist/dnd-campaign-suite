import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { sendConcentrationResult, clearConcentrationPrompt } from '../../services/combat/conditions/savePromptService.js';
import Subscriber from './Subscriber.jsx';
import { promptQueueCounterText } from './savePromptUtils.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { readCampaignChangeData, filterLiveAdoptedPrompts } from '../../services/campaign/changeDataSnapshot.js';
import { resolveConcentrationRoll } from './concentrationPromptRoll.js';
import RollWhyNotes from './RollWhyNotes.jsx';
import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { usePreRollSaveBreakdown, getLiveBuffSaveBonusParts } from './savePromptBreakdown.js';
import PreRollBreakdown from './PreRollBreakdown.jsx';
import { buildConcentrationStakesLine } from './promptStakes.js';
import './promptStakes.css';
import './ConcentrationPromptModal.css';

// Queue-append gate shared by the SSE echo path and the mount-time adopt
// below: promptId identity dedupe, exactly the check the old inline echo
// branch ran (mirrors SavePromptModal's appendSavePrompt reload-replay fix
// 56d2db595) — a prompt that already mounted live never gains a queue twin
// from the later snapshot. Per-prompt keys carry the promptId; trust the
// payload's targetName and fall back to the key suffix minus the trailing
// promptId.
function appendConcentrationPrompt(prev, event, prefix) {
  const keySuffix = event.key.slice(prefix.length);
  if (!keySuffix) return prev;
  const { promptId, targetName: dataTargetName } = event.data;
  const targetName = dataTargetName
    || (promptId && keySuffix.endsWith(`-${promptId}`)
      ? keySuffix.slice(0, -(promptId.length + 1))
      : keySuffix);
  if (prev.some(p => p.promptId === promptId)) return prev;
  return [...prev, { targetName, ...event.data }];
}

function ConcentrationDiceRow({ result }) {
  if (result.rawRolls && result.rawRolls.length === 2) {
    const [dieA, dieB] = result.rawRolls;
    const keepFirst = result.mode === 'advantage' ? dieA >= dieB : dieA <= dieB;
    return (
      <>
        <span className={`cnp-die${keepFirst ? ' cnp-die-selected' : ' cnp-die-discarded'}`}>
          d20: {dieA} {keepFirst ? '(kept)' : '(discarded)'}
        </span>
        <span className={`cnp-die${!keepFirst ? ' cnp-die-selected' : ' cnp-die-discarded'}`}>
          d20: {dieB} {!keepFirst ? '(kept)' : '(discarded)'}
        </span>
      </>
    );
  }
  return <span className="cnp-die cnp-die-selected">d20: {result.roll}</span>;
}

function ConcentrationResultPanel({ current }) {
  const result = current.result;
  return (
    <div className={`cnp-result ${result.success ? 'cnp-result-success' : 'cnp-result-fail'}`} data-testid="prompt-resolve-flourish">
      <p className="cnp-result-label">{result.success ? 'CONCENTRATION MAINTAINED' : 'CONCENTRATION BROKEN'}</p>
      <p className="cnp-result-total">Total: <strong>{result.total}</strong> vs DC {current.dc}</p>
      <div className="cnp-dice-row">
        <ConcentrationDiceRow result={result} />
        {result.mode && result.mode !== 'normal' && (
          <span className={`cnp-mode-badge ${result.mode}`}>{result.mode.toUpperCase()}</span>
        )}
      </div>
      <p className="cnp-result-breakdown">d20 ({result.roll}) + {result.saveBonus}{result.bonusDetail ? ' ' + result.bonusDetail : ''}</p>
      {/* P5-01 (owner scope 2027-01-01 — attacks + saves): the same save-family
          "why" notes as SavePromptModal's result panel (Class C: identical
          adjudicated shape extends to the identical instance). */}
      <RollWhyNotes surface="save" mode={result.mode} />
    </div>
  );
}

function ConcentrationActions({ hasResult, queueCount, onRoll, onDismiss, onNext }) {
  if (!hasResult) {
    return (
      <>
        <button className="cnp-roll-btn" onClick={onRoll} type="button">
          <i className="fa-solid fa-dice-d20"></i> Roll Con Save
        </button>
        <button className="cnp-dismiss-btn" onClick={onDismiss} type="button">
          Dismiss
        </button>
      </>
    );
  }
  return (
    <button className="cnp-roll-btn" onClick={onNext} type="button">
      {queueCount > 1 ? 'Next Check' : 'Done'}
    </button>
  );
}

function ConcentrationPromptModal({ campaignName, characters, activeMapName }) {
  const [prompts, setPrompts] = useState([]);
  // PromptIds already adjudicated — rolled on this client or resolved by
  // another client's concentrationResult-<Target>-<promptId> echo. One save
  // per damage event: a stale queue entry can never re-roll (double-save
  // bug). The echo prefix below matches the bare-target legacy key too.
  const resolvedPromptIdsRef = useRef(new Set());
  // Rolls awaiting their async settlement on this client — a same-tick
  // second click must stay inert, never prune the check being resolved.
  const rollingPromptIdsRef = useRef(new Set());

  const current = prompts.length > 0 ? prompts[0] : null;

  const advance = useCallback(() => {
    setPrompts(prev => prev.slice(1));
  }, []);

  // Reload-replay hydration (bug-deathsave-concentration-prompts-never-remount-after-reload):
  // the server dispatches the change-data connect snapshot the MOMENT the
  // shared EventSource opens (server/routes/sse.js) — while the enter gate
  // still parks the tab — and sseClient keeps no late-subscriber buffer, so a
  // concentrationPrompt-* armed BEFORE a reload never reaches handleEvent: the
  // key stays armed server-side with no UI anywhere to answer it. Same class
  // the owner ruled for the generic save prompt (56d2db595, SavePromptModal
  // only). Adopt the enter-seam snapshot on mount (readCampaignChangeData —
  // the established adopt lane, zero extra fetch inside the seam) and seed
  // the queue through the SAME appendConcentrationPrompt dedupe gate the SSE
  // echo uses; the replayed prompt then answers through the normal Roll Con
  // Save/Dismiss lanes (promptId-scoped clear included).
  useEffect(() => {
    if (!campaignName || typeof EventSource === 'undefined') return undefined;
    let cancelled = false;
    readCampaignChangeData(campaignName)
      .then(snapshot => {
        if (cancelled || !snapshot || typeof snapshot !== 'object') return undefined;
        const keyPrefix = 'concentrationPrompt-';
        const prefix = `change-${campaignName}-${keyPrefix}`;
        const armed = Object.entries(snapshot)
          .filter(([key, value]) => key.startsWith(keyPrefix) && value && typeof value === 'object')
          .map(([key, value]) => ({ key: prefix + key.slice(keyPrefix.length), data: value }));
        if (armed.length === 0) return undefined;
        // Clear fence (run N): a stale seam snapshot replayed across an Admin
        // clear carries wiped keys — adopt ONLY keys the live store still
        // reports (one scoped GET per armed key, never on a clean snapshot).
        return filterLiveAdoptedPrompts(campaignName, armed).then(live => {
          if (cancelled || live.length === 0) return;
          setPrompts(prev => live.reduce((acc, event) => appendConcentrationPrompt(acc, event, prefix), prev));
        });
      })
      .catch(() => { /* No snapshot (cold store / transport failure): the live
                        SSE echo lane still delivers every future arm. */ });
    return () => { cancelled = true; };
  }, [campaignName]);

  const handleEvent = useCallback((event) => {
    if (!event.key) return;
    const prefix = `change-${campaignName}-concentrationPrompt-`;
    if (!event.key.startsWith(prefix)) return;
    const keySuffix = event.key.slice(prefix.length);
    if (!keySuffix) return;

    if (event.data == null) {
      // Cleared-key echo (the server broadcasts null on key DELETE, as every
      // client's Roll/Dismiss does via clearConcentrationPrompt): the prompt
      // was answered on another client — drop exactly the check whose per-
      // promptId key (`<Target>-<promptId>`) was cleared, so a passive tab
      // can never re-roll a resolved save while a sibling multi-hit prompt
      // for the same target survives. A suffix naming only the target is the
      // legacy/staged target-wide clear — it still drops that target's
      // outstanding checks. Keeps a check this client already adjudicated
      // so its result panel survives until the user clicks Done.
      const isCleared = (p) => !p.result
        && (keySuffix === `${p.targetName}-${p.promptId}` || keySuffix === p.targetName);
      setPrompts(prev => (prev.some(isCleared) ? prev.filter(p => !isCleared(p)) : prev));
      return;
    }

    // Per-prompt keys carry the promptId; the shared append gate derives the
    // target and applies the promptId dedupe.
    setPrompts(prev => appendConcentrationPrompt(prev, event, prefix));
  }, [campaignName]);

  const handleResultEvent = useCallback((event) => {
    if (!event.key || event.data == null) return;
    const prefix = `change-${campaignName}-concentrationResult-`;
    if (!event.key.startsWith(prefix)) return;
    // Any client's submitted result broadcasts here — stamp the promptId so
    // an echo that races this tab's own Roll click still yields one roll.
    if (event.data.promptId) resolvedPromptIdsRef.current.add(event.data.promptId);
  }, [campaignName]);

  const handleDismiss = useCallback(() => {
    if (!current) return;
    // Mirror SavePromptModal.dismiss: a dismissed un-rolled prompt is a
    // client-wide answer — clear the server key (the null echo closes every
    // other client) so no orphan outlives the tab that dismissed it. The
    // clear is promptId-scoped: a sibling multi-hit prompt for this target
    // keeps its own key and stays live on every client.
    clearConcentrationPrompt(campaignName, current.targetName, current.promptId);
    advance();
  }, [campaignName, current, advance]);

  const handleRoll = useCallback(async () => {
    if (!current) return;
    const promptId = current.promptId;
    if (resolvedPromptIdsRef.current.has(promptId)) {
      // Already adjudicated on another client (result echo landed before the
      // DELETE echo) — drop the stale queue entry instead of spending a
      // second save for the same damage event.
      setPrompts(prev => prev.filter(p => p.promptId !== promptId));
      return;
    }
    if (rollingPromptIdsRef.current.has(promptId)) return; // in-flight double-click
    rollingPromptIdsRef.current.add(promptId);

    const aura = await computeAuraBonus({ targetName: current.targetName, characters, campaignName, activeMapName, allCreatures: getCombatSummary(campaignName)?.creatures });
    // Restore Balance (CLA-295, B4-2): resolveConcentrationRoll is async — the
    // armed-flag cancel seam lives at its roll resolution (concentrationPromptRoll.js).
    const { saveBonus, roll, rawRolls, total, success, bonusDetail, mode, advantageSources, disadvantageSource } =
      await resolveConcentrationRoll({ current, characters, campaignName, auraBonus: aura.bonus, auraSourceName: aura.sourceName });
    const totalSaveBonus = saveBonus + aura.bonus;

    // Await the server's first-write-wins receipt BEFORE the local event lane
    // (race close, bug-two-tab-simultaneous-roll-race): the 'concentration-
    // result' listener logs the roll row and runs the break-side effects, so
    // a roll the server already refused (a sibling tab's result POST claimed
    // this promptId inside the SSE-echo window, 409) must void HERE — no log
    // row, no break effects, no result face, no prompt-key DELETE (the
    // winner's clear retires the prompt everywhere via its null echo).
    const adjudicated = await sendConcentrationResult(campaignName, current.targetName, {
      promptId: current.promptId,
      success,
      roll,
      total,
      saveBonus: totalSaveBonus,
      spellName: current.spellName,
      dc: current.dc,
      mode,
      rawRolls,
      advantageSources,
      disadvantageSource,
    });
    rollingPromptIdsRef.current.delete(promptId);

    if (!adjudicated) {
      // CAS loser: drop the local queue entry exactly like the stale-result-
      // echo branch — silently, never re-POSTing.
      resolvedPromptIdsRef.current.add(promptId);
      setPrompts(prev => prev.filter(p => p.promptId !== promptId));
      return;
    }

    window.dispatchEvent(new CustomEvent('concentration-result', {
      detail: {
        promptId: current.promptId,
        targetName: current.targetName,
        success,
        roll,
        total,
        saveBonus: totalSaveBonus,
        bonusDetail,
        spellName: current.spellName,
        dc: current.dc,
        mode,
        rawRolls,
        advantageSources,
        disadvantageSource,
      },
    }));

    setPrompts(prev => prev.map((p, i) =>
      i === 0
        ? { ...p, result: { success, roll, total, saveBonus: totalSaveBonus, bonusDetail, mode, rawRolls, advantageSources, disadvantageSource } }
        : p
    ));

    resolvedPromptIdsRef.current.add(promptId);
    // promptId-scoped: only this damage event's key leaves the store — a
    // sibling multi-hit prompt keeps its own key and advances on every client.
    clearConcentrationPrompt(campaignName, current.targetName, promptId);
  }, [campaignName, current, characters, activeMapName]);

  const handleNext = useCallback(() => {
    advance();
  }, [advance]);

  const queueCount = prompts.length;
  const hasResult = current?.result != null;
  // Family-wide counter honesty (QE 2026-11-19 + backlog 2026-12-01 run J) via
  // the shared promptQueueCounterText helper.
  const counterText = promptQueueCounterText(prompts, current);
  // P9 parity: the save prompt's pre-roll bonus face, same compute lane. The
  // concentration payload carries no saveType — the check is always
  // Constitution, so the label is passed explicitly. P1: the one plain-English
  // stakes sentence (the spell that ends on a failure).
  const liveTargetBuffs = useRuntimeValue(current?.targetName, 'activeBuffs', campaignName);
  const liveBuffParts = useMemo(() => getLiveBuffSaveBonusParts(liveTargetBuffs), [liveTargetBuffs]);
  const preRoll = usePreRollSaveBreakdown({
    current, characters, campaignName, activeMapName, buffParts: liveBuffParts, abilityLabelOverride: 'CONSTITUTION',
  });
  const stakes = buildConcentrationStakesLine(current);

  return (
    <>
      {typeof EventSource !== 'undefined' && (
        <Subscriber
          campaignName={campaignName}
          handleEvent={(event) => {
            handleEvent(event);
            handleResultEvent(event);
          }}
        />
      )}
      {current && (
        <div className="cnp-overlay">
          <div className="cnp-modal">
            <div className="cnp-header">
              <i className="fa-solid fa-spinner"></i> Concentration Check
              {counterText && <span className="cnp-queue-info">{counterText}</span>}
            </div>
            <div className="cnp-body">
              <p><strong>{current.targetName}</strong> must make a <strong>CONSTITUTION</strong> saving throw to maintain concentration on <strong>{current.spellName}</strong>.</p>
              <p className="cnp-dc">DC {current.dc}</p>
              {stakes && <p className="prompt-stakes" data-testid="prompt-stakes-line">{stakes}</p>}
              <PreRollBreakdown preRoll={preRoll} current={current} />
              {hasResult && <ConcentrationResultPanel current={current} />}
            </div>
            <div className="cnp-actions">
              <ConcentrationActions hasResult={hasResult} queueCount={queueCount} onRoll={handleRoll} onDismiss={handleDismiss} onNext={handleNext} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default ConcentrationPromptModal;
