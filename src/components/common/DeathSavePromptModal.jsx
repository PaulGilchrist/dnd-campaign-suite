import { useState, useCallback, useEffect, useRef } from 'react';

import { sendDeathSaveResult, clearDeathSavePrompt } from '../../services/combat/conditions/savePromptService.js';
import * as deathSaveRules from '../../services/combat/conditions/deathSaveRules.js';
import { addEntry } from '../../services/ui/logService.js';
import Subscriber from './Subscriber.jsx';
import { promptQueueCounterText } from './savePromptUtils.js';
import { getRuntimeValue, setRuntimeBatch, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { readCampaignChangeData, filterLiveAdoptedPrompts } from '../../services/campaign/changeDataSnapshot.js';
import { isGmHost } from '../../services/ui/gmHost.js';
import TallyPips from '../common/TallyPips.jsx';
import { buildDeathStakesLine } from './promptStakes.js';
import './promptStakes.css';
import './promptFlourish.css';
import './DeathSavePromptModal.css';

// Queue-append gate shared by the SSE echo path and the mount-time adopt
// below: promptId identity dedupe, exactly the check the old inline echo
// branch ran (mirrors SavePromptModal's appendSavePrompt reload-replay fix
// 56d2db595) — a prompt that already mounted live never gains a queue twin
// from the later snapshot.
function appendDeathSavePrompt(prev, event, prefix) {
  const targetName = event.key.slice(prefix.length);
  if (!targetName) return prev;
  if (prev.some(p => p.promptId === event.data.promptId)) return prev;
  return [...prev, { targetName, ...event.data }];
}

function isSuccessResult(result) {
  return result.result === 'success' || result.result === 'nat20' || result.result === 'stable';
}

function buildDeathSaveOutcome(current, result) {
  return {
    promptId: current.promptId,
    targetName: current.targetName,
    roll: result.roll,
    isNat20: result.isNat20,
    isNat1: result.isNat1,
    success: isSuccessResult(result),
    result: result.result,
    newSaves: result.newSaves,
    newFailures: result.newFailures,
    restoredToHp: result.restoredToHp,
  };
}

// Roll-less finality summary row — byte-parity with the sheet lane's rows
// (DeathSavingThrows.jsx stable/dead logEntry copies; LogDeathSaveEntry
// renders both via DEATH_SAVE_PRESENTATION). Before this, only the sheet
// seam wrote these: a modal-rolled 3rd success/failure logged the roll row
// (death-save-result listener) but never the terminal summary row.
// RAW semantics (owner decision): stabilization leaves the creature at 0
// HP — no currentHitPoints write here (nat20's restoredToHp=1 restore is
// separate and stays).
function logFinalityRow(campaignName, targetName, result) {
  const entry = result.result === 'stable'
    ? {
        type: 'death_save',
        characterName: targetName,
        result: 'stable',
        totalSuccesses: 3,
        totalFailures: result.newFailures.filter(Boolean).length,
      }
    : {
        type: 'death_save',
        characterName: targetName,
        result: 'dead',
        totalSuccesses: result.newSaves.filter(Boolean).length,
        totalFailures: 3,
      };
  addEntry(campaignName, entry).catch((e) => {
    console.error('[DeathSavePromptModal] Error logging finality row:', e);
  });
}

function readDeathSaveState(targetName) {
  let currentSaves = [false, false, false];
  let currentFailures = [false, false, false];
  try {
    const savedSaves = getRuntimeValue(targetName, 'deathSaves');
    const savedFailures = getRuntimeValue(targetName, 'deathFailures');
    if (savedSaves) currentSaves = savedSaves;
    if (savedFailures) currentFailures = savedFailures;
  } catch { /* ignore */ }
  return { currentSaves, currentFailures };
}

// Pre-roll ladder face (player-experience-polish P3): the banked
// successes/failures in the travel challenge tally's own pip language
// (TallyPips) — the stakes the roll spends. Counts ride the SAME
// filter(Boolean).length computation the adjudication log rows run, so face
// and log can never disagree. Hoisted out of the modal body (the repo's
// complexity-ceiling law — the TravelHeaderMessage pattern).
function DeathSaveLadder({ ladderSaves, ladderFailures }) {
  const successCount = (Array.isArray(ladderSaves) ? ladderSaves : []).filter(Boolean).length;
  const failureCount = (Array.isArray(ladderFailures) ? ladderFailures : []).filter(Boolean).length;
  return (
    <div className="dsp-ladder" data-testid="deathsave-ladder">
      <span className="dsp-ladder-row">
        <span className="dsp-ladder-label dsp-ladder-label-success">Successes</span>
        <TallyPips count={successCount} needed={3} tone="success" />
        <span className="dsp-ladder-count">{successCount} / 3</span>
      </span>
      <span className="dsp-ladder-row">
        <span className="dsp-ladder-label dsp-ladder-label-fail">Failures</span>
        <TallyPips count={failureCount} needed={3} tone="fail" />
        <span className="dsp-ladder-count">{failureCount} / 3</span>
      </span>
    </div>
  );
}

function resultLabel(result) {
  if (result.isNat20) return 'NATURAL 20 — STABILIZED!';
  if (result.isNat1) return 'NATURAL 1 — DOUBLE FAILURE';
  if (result.result === 'stable') return 'STABILIZED!';
  if (result.result === 'success') return 'DEATH SAVE SUCCESS';
  if (result.result === 'dead') return 'DEAD';
  return 'DEATH SAVE FAILURE';
}

function resultCssClass(result) {
  if (result.isNat20) return 'dsp-result-nat20';
  if (result.isNat1) return 'dsp-result-nat1';
  if (isSuccessResult(result)) return 'dsp-result-success';
  return 'dsp-result-fail';
}

// Running ladder tally beside the roll (2026-12-01 run H backlog): after a
// reload-replay the ladder state is ambiguous, so the face discloses both
// `/3` tallies — the concentration modal's `cnp-result-total` disclosure is
// the in-app precedent. The counts ride THIS roll's result object via the
// SAME `filter(Boolean).length` computation the adjudication log rows run
// (useLoggedDiceRollEventHandlers' death-save-result listener +
// logFinalityRow above), so face and log row can never disagree, and a
// replayed prompt needs no extra counter read that could go stale.
// Sub-face truthfulness: the rules module returns post-roll ladders (NAT 1
// gains two failures, NAT 20 resets both tracks to empty, stable/dead carry
// the final 3-slot fill) — the tally is always the state after this roll.
function DeathSaveResult({ result }) {
  const totalFailures = result.newFailures.filter(Boolean).length;
  const totalSuccesses = result.newSaves.filter(Boolean).length;
  return (
    <div className={`dsp-result ${resultCssClass(result)}`} data-testid="prompt-resolve-flourish">
      <p className="dsp-result-label">{resultLabel(result)}</p>
      <p className="dsp-result-total">
        Roll: <strong>{result.roll}</strong>
        <span className="dsp-result-tally"> · Failures <strong>{totalFailures}/3</strong> · Successes <strong>{totalSuccesses}/3</strong></span>
      </p>
      {result.restoredToHp !== null && <p className="dsp-result-hp">Restored to {result.restoredToHp} HP</p>}
    </div>
  );
}

// Reload-replay hydration (bug-deathsave-concentration-prompts-never-remount-after-reload):
// the server dispatches the change-data connect snapshot the MOMENT the
// shared EventSource opens (server/routes/sse.js) — while the enter gate
// still parks the tab — and sseClient keeps no late-subscriber buffer, so a
// deathSavePrompt-* armed BEFORE a reload never reaches handleEvent: the
// key stays armed server-side with no UI anywhere to answer it. Same class
// the owner ruled for the generic save prompt (56d2db595, SavePromptModal
// only). Adopt the enter-seam snapshot on mount (readCampaignChangeData —
// the established adopt lane, zero extra fetch inside the seam) and seed
// the queue through the SAME appendDeathSavePrompt dedupe gate the SSE
// echo uses. Declaration ORDER is load-bearing: the component's mount-side
// HP>0 stale re-verdict below must see the adopted head. Hoisted out of the
// modal body to keep it under the complexity ceiling (the repo's
// TravelHeaderMessage pattern).
function useDeathSaveAdoptLane(campaignName, setPrompts) {
  useEffect(() => {
    if (!campaignName || typeof EventSource === 'undefined') return undefined;
    let cancelled = false;
    readCampaignChangeData(campaignName)
      .then(snapshot => {
        if (cancelled || !snapshot || typeof snapshot !== 'object') return undefined;
        const keyPrefix = 'deathSavePrompt-';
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
          setPrompts(prev => live.reduce((acc, event) => appendDeathSavePrompt(acc, event, prefix), prev));
        });
      })
      .catch(() => { /* No snapshot (cold store / transport failure): the live
                        SSE echo lane still delivers every future arm. */ });
    return () => { cancelled = true; };
  }, [campaignName, setPrompts]);
}

// Mount-side stale re-verdict (backlog 2026-11-15 QY
// death-save-prompt-stale-selfheal): an undrained deathSavePrompt-<Target>
// key — e.g. a Cancel whose evaluate-dispatched click silently no-oped the
// DELETE — replays on every SSE-connect snapshot seed / campaign-select
// reload as an actionable Roll prompt over a target whose bucket has since
// revived, and the .dsp-overlay intercepts clicks until dismissed. This is
// the #1400 void-guard's bucket-canonical law (see handleRoll) applied at
// the MOUNT seam, not just at Roll time: if the head prompt's target is a
// PLAYER whose runtime-bucket currentHitPoints is > 0, self-evict via the
// mirror-gated clearDeathSavePrompt lane (the DELETE's null echo also
// retires the same stale key on every other tab) and advance the queue —
// a brief flash is the accepted face (auto-evict), with ZERO roll,
// counter/HP/isDead writes, or log rows. The read rides useRuntimeValue so
// a bucket that seeds AFTER the prompt echo (reload + re-select lands the
// SSE snapshot before the char-store seed) re-verdicts when the HP value
// lands instead of staying blind. Conservative gates — never evict on:
// an absent/non-numeric HP key (fresh or unloaded bucket must keep the
// prompt), HP <= 0 (genuine arm: zero requests here, face unchanged), a
// result-stage head (its panel survives until Done; a nat20 stamping HP=1
// must not evict a rolled save), or a target outside the player roster
// (monster/NPC prompts keep the existing face — scope is the player lane).
// The hook value is only the RE-RUN TRIGGER (its useState carries the
// previous head's read for one render after a queue advance); the verdict
// itself re-reads the head's bucket imperatively, exactly like the #1400
// void-guard does at Roll time. Hoisted out of the modal body to keep it
// under the complexity ceiling.
function useDeathSaveStaleReVerdict({ campaignName, current, characters, advance }) {
  const leadIsPlayerPrompt = !!current && !current.result
    && Array.isArray(characters)
    && characters.some(c => c && c.name === current.targetName);
  const leadHp = useRuntimeValue(
    leadIsPlayerPrompt ? current.targetName : 'campaign',
    'currentHitPoints',
    campaignName
  );

  useEffect(() => {
    if (!leadIsPlayerPrompt || !current) return;
    const hpRaw = getRuntimeValue(current.targetName, 'currentHitPoints');
    const hp = Number(hpRaw);
    if (hpRaw == null || !Number.isFinite(hp) || hp <= 0) return;
    // Diagnostic-only trace (backlog 2026-11-20 AAA): name the re-verdict so
    // GMs/harnesses can distinguish "auto-evicted: target HP>0" from a mount
    // failure. console.debug only — no UI, no game-state writes.
    console.debug(`[DeathSavePromptModal] auto-evicting stale prompt for ${current.targetName} — target HP ${hp} > 0`);
    clearDeathSavePrompt(campaignName, current.targetName);
    advance();
  }, [advance, campaignName, current, leadHp, leadIsPlayerPrompt]);
}

function DeathSavePromptModal({ campaignName, characters }) {
  const [prompts, setPrompts] = useState([]);
  // PromptIds already adjudicated — rolled on this client or resolved by
  // another client's deathSaveResult-<Target> echo. One save per down event:
  // a stale queue entry on a passive tab can never re-roll (double-save bug).
  // Mirrors ConcentrationPromptModal (6b1800fa2).
  const resolvedPromptIdsRef = useRef(new Set());
  // Rolls awaiting their async server receipt on this client — with the local
  // effects gated behind the receipt (race close below) a same-tick second
  // click must stay inert, exactly ConcentrationPromptModal's guard (6b1800fa2).
  const rollingPromptIdsRef = useRef(new Set());

  const current = prompts.length > 0 ? prompts[0] : null;

  const advance = useCallback(() => {
    setPrompts(prev => prev.slice(1));
  }, []);

  // Reload-replay adopt lane (hoisted hook — declaration order matters: the
  // mount-side HP>0 stale re-verdict below must see the adopted head).
  useDeathSaveAdoptLane(campaignName, setPrompts);

  // Mount-side stale re-verdict (hoisted hook — see useDeathSaveStaleReVerdict).
  useDeathSaveStaleReVerdict({ campaignName, current, characters, advance });

  const handleEvent = useCallback((event) => {
    if (!event.key) return;

    const promptPrefix = `change-${campaignName}-deathSavePrompt-`;
    if (event.key.startsWith(promptPrefix)) {
      const targetName = event.key.slice(promptPrefix.length);
      if (!targetName) return;

      if (event.data == null) {
        // Cleared-key echo (the server broadcasts null on key DELETE, as
        // every client's Roll does via clearDeathSavePrompt): the prompt was
        // answered on another client — drop every un-adjudicated queued
        // prompt for that target. The prompt key is target-wide (one live
        // prompt per target server-side), so a ghost queued behind a
        // resolved head is server-absent too and must not spend a save.
        // Keeps a check this client already adjudicated so its result panel
        // survives until the user clicks Done (acting-tab asymmetry, same as
        // the concentration modal).
        const isCleared = (p) => !p.result && p.targetName === targetName;
        setPrompts(prev => (prev.some(isCleared) ? prev.filter(p => !isCleared(p)) : prev));
        return;
      }

      setPrompts(prev => appendDeathSavePrompt(prev, event, promptPrefix));
      return;
    }

    const resultPrefix = `change-${campaignName}-deathSaveResult-`;
    if (event.key.startsWith(resultPrefix) && event.data?.promptId) {
      // Any client's submitted result broadcasts here — stamp the promptId
      // so an echo that races this tab's stale queue entry still yields
      // exactly one roll (see the resolved-id guard in handleRoll).
      resolvedPromptIdsRef.current.add(event.data.promptId);
    }
  }, [campaignName]);

  const handleRoll = useCallback(async () => {
    if (!current) return;

    if (resolvedPromptIdsRef.current.has(current.promptId)) {
      // Already adjudicated on another client (result echo landed before the
      // DELETE echo) — drop the stale queue entry instead of spending a
      // second death save for one down event.
      setPrompts(prev => prev.filter(p => p.promptId !== current.promptId));
      return;
    }
    if (rollingPromptIdsRef.current.has(current.promptId)) return; // in-flight double-click
    rollingPromptIdsRef.current.add(current.promptId);

    // #1400/#1403 voided-prompt guard (single-producer law): relentless rage
    // (or any heal) can lift this target off 0 HP while their death-save
    // prompt sits queued in this modal. The service commits HP >= 1 BEFORE
    // clearing deathSaves/deathFailures (fix#105 order), so a fresh read of
    // HP > 0 here means that reset has already landed — re-writing the
    // pre-rage counters (or POSTing 'dead') from this stale prompt would
    // resurrect saves on a standing creature (dual-producer last-writer).
    // Void the prompt instead: clear + advance with NO counter writes.
    // Key ownership: this modal remains the sole producer of death-save
    // counter ACCUMULATION (interactive rolls); relentlessRageService writes
    // only its one-shot coherent reset at rage activation.
    // Validate-first guard (fixpass⚠#710 NaN-GATE next-wave census REAL DEFECT,
    // 2026-12-19 — the same HP→0 shape as the #710-fixed Healing Illusion fold):
    // `Number(corrupt) || 0` folded a corrupt bucket to 0, the `liveHp > 0`
    // void guard MISSED, and a stale death save proceeded against a possibly-
    // lifted creature. This file's own mount-seam law (useDeathSaveStaleReVerdict)
    // already treats a non-numeric HP bucket as NOT evidence of revival — the
    // prompt stays, zero writes. At the ROLL seam that means FAIL CLOSED: loud
    // console.error, the roll is REFUSED (no counter write, no server POST, no
    // prompt DELETE), the prompt stays queued, and the in-flight lock is
    // released so a retry after the GM repairs the bucket re-reads honestly.
    // UNSET (null/undefined) is the rules-true 0 baseline — preserved (the
    // default face of every roll in this file's suite). Finiteness, not typeof.
    const storedHp = getRuntimeValue(current.targetName, 'currentHitPoints', campaignName);
    const parsedHp = Number(storedHp);
    if (storedHp != null && !Number.isFinite(parsedHp)) {
        console.error('[DeathSavePromptModal] Refusing death save roll — stored currentHitPoints is not a finite number:', current.targetName, storedHp);
        rollingPromptIdsRef.current.delete(current.promptId);
        return;
    }
    const liveHp = parsedHp || 0;
    if (liveHp > 0) {
      rollingPromptIdsRef.current.delete(current.promptId);
      clearDeathSavePrompt(campaignName, current.targetName);
      advance();
      window.dispatchEvent(new CustomEvent('open-death-saving-throw', { detail: {} }));
      return;
    }

    const { currentSaves, currentFailures } = readDeathSaveState(current.targetName);
    const result = deathSaveRules.rollDeathSave(currentSaves, currentFailures);
    const { targetName, ...sendPayload } = buildDeathSaveOutcome(current, result);

    // Await the server's first-write-wins receipt BEFORE any local commit
    // (race close, bug-two-tab-simultaneous-roll-race): the 'death-save-
    // result' page-singleton listener logs the roll row, the merged batch
    // consumes a ladder slot and the finality row summarizes it — a roll the
    // server already refused (a sibling tab claimed this promptId inside the
    // SSE-echo window, 409) must void HERE, silently, exactly like the stale-
    // result-echo drop: no log row, no counter/HP/isDead write, no result
    // face, no prompt-key DELETE (the winner's clear retires the prompt
    // everywhere via its null echo).
    const adjudicated = await sendDeathSaveResult(campaignName, current.targetName, sendPayload);
    rollingPromptIdsRef.current.delete(current.promptId);

    if (!adjudicated) {
      resolvedPromptIdsRef.current.add(current.promptId);
      setPrompts(prev => prev.filter(p => p.promptId !== current.promptId));
      return;
    }

    // hpWritten (fix bug-death-save-prompt-modal-roll-lane-sequential-bucket-
    // posts 2026-11-19): the restore below rides THIS roll's merged batch, so
    // the batch — not a listener — is the single HP writer. The event-detail
    // flag lets the view-mounted HP listeners (CharHitPoints sheet lane,
    // Initiative combat-board lane) skip their own second whole-bucket
    // currentHitPoints write; every other consumer (page-singleton roll-row
    // logger, chip face, promptId-matched slot machines) reads only the
    // unchanged fields. Absent on non-restoring rolls — their detail stays
    // byte-identical to the pre-fix shape.
    window.dispatchEvent(new CustomEvent('death-save-result', {
      detail: {
        ...sendPayload,
        targetName,
        ...(result.restoredToHp !== null ? { hpWritten: true } : {}),
      },
    }));

    // Finality summary row after the roll row (the dispatch above logs the
    // roll row synchronously via the page-singleton death-save-result
    // listener). Stable/dead only — plain success/failure/nat20 write no
    // summary row, matching the sheet lane.
    if (result.result === 'stable' || result.result === 'dead') {
      logFinalityRow(campaignName, targetName, result);
    }

    // Single merged write (fix bug-death-save-prompt-modal-roll-lane-
    // sequential-bucket-posts 2026-11-19, mirroring the sheet-lane twin
    // DeathSavingThrows.rollDeathSave + handleRemoveDead): this used to fire
    // up to FOUR sequential setRuntimeValue calls (both tracks, isDead when
    // fatal, currentHitPoints on a NAT 20 AFTER the prompt clear), each
    // POSTing a whole-bucket snapshot whose arrival order HTTP/1.1 does not
    // guarantee — live-witnessed pre-fix: the fatal roll shipped an
    // intermediate body pairing third-failure tracks with isDead:0, and the
    // NAT 20 shipped currentHitPoints:1 beside pre-roll tracks from the
    // Initiative listener. One setRuntimeBatch body carries every mutated
    // field: one commit = one POST = nothing to interleave.
    const writes = {
      deathSaves: result.newSaves,
      deathFailures: result.newFailures,
    };
    if (result.result === 'dead') {
      writes.isDead = 1;
    }
    if (result.restoredToHp !== null) {
      writes.currentHitPoints = result.restoredToHp;
    }
    setRuntimeBatch(current.targetName, writes, campaignName);
    clearDeathSavePrompt(campaignName, current.targetName);

    setPrompts(prev => prev.map((p, i) =>
      i === 0
        ? { ...p, result: { ...result } }
        : p
    ));
    resolvedPromptIdsRef.current.add(current.promptId);
  }, [advance, campaignName, current]);

  // GM-only Cancel for an accidentally armed prompt (backlog 2026-11-14
  // death-save-dismiss-for-accidental-arms): a GM card mistype to 0 HP arms a
  // prompt whose only pre-roll exit used to be spending a real save. Cancel
  // rides the #1400 void-guard's zero-write lane verbatim — clearDeathSavePrompt
  // (mirror-gated DELETE, both mirror lanes evicted on any server-confirmed
  // 2xx/404) + advance, NO roll, NO counter/HP/isDead writes, NO log row.
  // The DELETE's null echo retires every other client's dwelled prompt live
  // (same cross-tab lane the void-guard dance uses). Gated by isGmHost() —
  // the established client-side GM convention (gmHost.js, mirror of the
  // server's refuseUnlessGm hostname law): a player must never dismiss their
  // own death save. Absent the moment a result stage is reached — Cancel can
  // never undo a rolled save. No timer, no auto-resolve: prompts still wait
  // indefinitely (No Game Timers rule).
  const handleCancel = useCallback(() => {
    if (!current || current.result) return;
    clearDeathSavePrompt(campaignName, current.targetName);
    advance();
  }, [advance, campaignName, current]);

  const handleNext = useCallback(() => {
    advance();
  }, [advance]);

  const queueCount = prompts.length;
  const hasResult = current?.result != null;
  // Family-wide counter honesty (QE 2026-11-19 + backlog 2026-12-01 run J) via
  // the shared promptQueueCounterText helper.
  const counterText = promptQueueCounterText(prompts, current);
  // P3 ladder face (player-experience-polish): the banked successes/failures
  // read REACTIVELY (useRuntimeValue — a heal or a sibling roll re-renders the
  // face). Pre-roll only: the result face already carries its own post-roll
  // tally. P1 stakes line: the fixed rules copy of the ladder.
  const ladderSaves = useRuntimeValue(current?.targetName, 'deathSaves', campaignName);
  const ladderFailures = useRuntimeValue(current?.targetName, 'deathFailures', campaignName);
  const stakes = buildDeathStakesLine(current?.targetName);

  return (
    <>
      {typeof EventSource !== 'undefined' && (
        <Subscriber
          campaignName={campaignName}
          handleEvent={(event) => {
            handleEvent(event);
          }}
        />
      )}
      {current && (
        <div className="dsp-overlay">
          <div className="dsp-modal">
            <div className="dsp-header">
              <i className="fas fa-skull-crossbones"></i> Death Saving Throw
              {counterText && <span className="dsp-queue-info">{counterText}</span>}
            </div>
            <div className="dsp-body">
              <p><strong>{current.targetName}</strong> must make a <strong>Death Saving Throw</strong>.</p>
              {stakes && <p className="prompt-stakes" data-testid="prompt-stakes-line">{stakes}</p>}
              {!hasResult && (
                <DeathSaveLadder ladderSaves={ladderSaves} ladderFailures={ladderFailures} />
              )}
              {hasResult && <DeathSaveResult result={current.result} />}
            </div>
            <div className="dsp-actions">
              {!hasResult ? (
                <>
                  <button className="dsp-roll-btn" onClick={handleRoll} type="button">
                    <i className="fa-solid fa-dice-d20"></i> Roll Death Save
                  </button>
                  {isGmHost() && (
                    <button className="dsp-cancel-btn" onClick={handleCancel} type="button">
                      Cancel
                    </button>
                  )}
                </>
              ) : (
                <button className="dsp-roll-btn" onClick={handleNext} type="button">
                  {queueCount > 1 ? 'Next' : 'Done'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default DeathSavePromptModal;
