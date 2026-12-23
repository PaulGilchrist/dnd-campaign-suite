import { useState, useCallback, useRef } from 'react'
import { addEntry } from '../../services/ui/logService.js'
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js'
import { incrementFreeCastResource, isFreeCastAuthorized, prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js'
import { triggerPostCastRiderSaves, triggerBewitchingMagic } from '../../services/rules/spells/postCastRiderService.js'

const FREE_CAST_SPELLS = [
  'bane', 'bless', 'beacon of hope', 'haste', 'aid', "heroes' feast", 'greater restoration', 'lesser restoration',
  'mage armor', 'protection from energy', 'resistance',
  'shield of faith', 'magic missile'
];

// CLA-086: byte-twin of the metamagic lane's slot-level backfill
// (useSpellMetamagicGates.js:134-136). The gated confirm lane pays the slot at
// pending.spell.upcastLevel via prepareSpellCast, but the applyFn runners
// (runCureWounds/runHealingWord) build their metaCtx from the base
// pending.spellLevel written by makePending — so an upcast paid a higher slot
// yet resolved at the base level. Stamp the paid level onto the pending metaCtx
// carrier before applyFn so downstream resolvers see the slot actually consumed.
function stampPaidSlotLevel(pending) {
  if (!pending.spell || pending.spell.level === 0) return;
  if (!pending.metaCtx) pending.metaCtx = {};
  if (!pending.metaCtx.slotLevel && pending.spell.upcastLevel) {
    pending.metaCtx.slotLevel = pending.spell.upcastLevel;
  }
}

// CLA-086: the slot level the confirm lane actually pays — the stamped upcast
// level when present, else the base makePending spellLevel. The retired
// `|| 0` tail (#1080 Class A) fabricated a level-0 row off a pending with NO
// slot-level face; the createConfirmHandler entry guard refuses that corrupt
// shape before either consumer (fireConfirmLaneRider / stampCastRow) runs, and
// a legal level 0 (a cantrip's makePending spellLevel) flows through the chain
// unchanged — the tail is deleted, the two-face chain is the resolution.
function paidSpellLevel(pending) {
  return pending.metaCtx?.slotLevel || pending.spellLevel;
}

export function rollbackSpellSlot(playerName, spellName, spellLevel, playerStats, campaignName) {
  const isWarlock = playerStats.class?.name === 'Warlock';
  const isFreeCast = spellName && FREE_CAST_SPELLS.some(name => (spellName || '').toLowerCase() === name);

  if (isFreeCast) {
    incrementFreeCastResource(playerName, spellName, spellLevel, playerStats, campaignName);
    return;
  }

  if (isWarlock) {
    for (let lv = spellLevel; lv <= 9; lv++) {
      const slotKey = `spell_slots_level_${lv}`;
      const current = getRuntimeValue(playerName, slotKey);
      const max = (playerStats.spellAbilities && playerStats.spellAbilities[slotKey]) || 0;
      const available = current != null ? current : max;
      if (available > 0) {
        setRuntimeValue(playerName, slotKey, available + 1, campaignName);
        return;
      }
    }
  } else {
    const baseKey = `spell_slots_level_${spellLevel}`;
    const current = getRuntimeValue(playerName, baseKey);
    const max = (playerStats.spellAbilities && playerStats.spellAbilities[baseKey]) || 0;
    const available = current != null ? current : max;
    if (available >= 0) {
      setRuntimeValue(playerName, baseKey, available + 1, campaignName);
    }
  }
}

// SP-005 unpaid-commit gate (bug-complexspell-sibling-confirms-missing-unpaid-slot-gate,
// 2026-12-03): every gated chooser lane pays at CONFIRM (this seam — gates arm
// UNPAID via makePending), so a concurrent tab draining the slot while the picker
// dwells makes consumeBaseSlot/consumeUpcastSlot honestly report slotConsumed:false.
// Previously the cast committed anyway (full consequences, zero payment — the AF
// lane was live-reproduced; the sibling MM dart seam shipped the same gate in
// 347b25058). Mirrors handleMagicMissileConfirm's resolveUnpaidMagicMissileRefusal
// and the summon leaf's resolveUnpaidSummonRefusal (summonSpiritHandler.js):
// free/psionic/quick-ritual casts stay allowed and an UNSTAMPED metaCtx (undefined)
// never refuses; only an explicit false means the leveled cast could not pay.
export function resolveUnpaidConfirmRefusal(metaCtx, slotLevel, spellName) {
  if (metaCtx.freeCastUsed === true || metaCtx.quickRitualUsed === true || metaCtx._psionicUsed === true) return null;
  if (metaCtx.slotConsumed === false) {
    return `No spell slot available at level ${slotLevel} — ${spellName} refused.`;
  }
  return null;
}

// Refusal audit row (same shape as the MM magic_missile_refused / summon_refused
// rows): one `automation` entry, snake_cased "<spell>_refused" type.
export function addUnpaidCastRefusalRow(campaignName, casterName, spellName, refusal) {
  const automationType = `${String(spellName || 'spell').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}_refused`;
  addEntry(campaignName, {
    type: 'automation',
    characterName: casterName,
    automationType,
    name: spellName,
    description: `${casterName} — ${refusal}`,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[useConfirmableFlow:log-error]", e); });
}

// CLA-033: the gated confirm lane bypasses executeSpellCast, so the
// Beguiling Magic post-cast rider never fired here. Fire it centrally
// (school + slot gated inside). Runners that hand off to onExecute
// (runHex/runAnimalFriendship) reach runPostCastTriggers themselves and
// stamp pending.postCastTriggersRan to opt out of this seam.
async function fireConfirmLaneRider(pending, playerStats, campaignName) {
  if (pending.postCastTriggersRan) return;
  const metaCtx = { ...(pending.metaCtx || {}), slotLevel: paidSpellLevel(pending) };
  try {
    await triggerPostCastRiderSaves(pending.spell, metaCtx, playerStats, campaignName, null);
  } catch (e) {
    console.error('[useConfirmableFlow:rider-error]', e);
  }
  // CLA-037: Bewitching Magic auto rider — same confirm-lane seam; school /
  // slot / casting-time gates run inside the trigger.
  try {
    await triggerBewitchingMagic(pending.spell, metaCtx, playerStats, campaignName, null);
  } catch (e) {
    console.error('[useConfirmableFlow:bewitching-rider-error]', e);
  }
}

// One-canonical-row stamp modes for the confirm seam
// (bug-animal-friendship-double-spell-cast-row, 2026-12-04): 'none' — the
// execution pipeline owns the type:'spell' row (castLogOwnedByExecution lanes:
// onExecute hand-offs land logGenericSpellCast); 'deferred' — stamp AFTER
// applyFn, suppressed on pending.castRefused (revivify refund family,
// 82b66bdef); 'pre' — the classic pre-applyFn seam stamp. Its own function so
// the confirm handler's branch budget stays untouched.
function confirmLaneStampMode(options) {
  if (options.castLogOwnedByExecution) return 'none';
  if (options.deferCastLog) return 'deferred';
  return 'pre';
}

// beforeCastLog (see createConfirmHandler docblock, run CK 2026-12-09): awaited
// pre-canonical-row step. Its `if` lives in this leaf so the confirm handler's
// documented branch budget (confirmLaneStampMode comment) stays untouched.
async function runBeforeCastLog(options, pending, result) {
  if (options.beforeCastLog) await options.beforeCastLog(pending, result);
}

// Charter Class A (B5-13 no-fallback law — #1080 slot-level family) + complexity
// extraction (#1002/#1063 precedent): the confirm-lane validate-first guard
// moved to module level so createConfirmHandler's branch budget stays under the
// cap; the log string is byte-identical. paidSpellLevel's retired `|| 0` tail
// launders a pending with NO slot-level face (pending.metaCtx.slotLevel and
// pending.spellLevel both nullish) into a fabricated level-0 cast row + rider
// metaCtx. (== null — a legal level 0, i.e. a cantrip pending, flows through.)
// Every armed pending carries a numeric spellLevel (makePending is guarded at
// its arm seam — spellGateHelpers.js), so this is the confirm-lane belt for any
// future arm path. Refusal (true — the handler returns BEFORE
// stampPaidSlotLevel/prepareSpellCast: the picker stays open, zero writes, zero
// payment).
function refuseCorruptConfirmPending(pending, type) {
  if (pending.metaCtx?.slotLevel == null && pending.spellLevel == null) {
    console.error(`[useConfirmableFlow] createConfirmHandler: refusing the confirm commit for "${type}" — slot level is missing (pending.metaCtx.slotLevel and pending.spellLevel); corrupt pending "${pending.spellName}". No payment, no cast row, no write.`);
    return true;
  }
  return false;
}

// Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S190/#1215
// spellLevel-tails census): the skip lane's paid-leg `|| 0` tails launders a
// pending with NO slot-level face into a fabricated level-0 refund
// (rollbackSpellSlot credits spell_slots_level_0) + a level-0 skip cast row.
// Census: every production arm site stamps a numeric spellLevel — makePending
// validates spell.level and throws on nullish (spellGateHelpers.js:111-114),
// the holyAura/faerieFire extras stamp numbers (spellGates.js:433/:449), the
// multiTarget/metamagic arms stamp spell.level || 0 / the guarded ?? chain
// (useSpellMetamagicGates.js:380/:413) — and the refund sits behind
// pending.slotConsumed, which the pay seams stamp only for leveled casts on
// numerically-armed pendings (createConfirmHandler after
// refuseCorruptConfirmPending; the arm-time payers useTwoStageHandlers.js:68
// / useCustomHandlers.js:144 mirror it). So this is the skip-lane belt for
// any future arm path — the exact twin of the confirm-lane guard above — with
// the paid leg's OWN consumer faces (spell.upcastLevel + spellLevel, the
// rollback resolution), so one refusal zeroes BOTH retired tails. Refusal
// (true — the handler returns BEFORE the cast row + rollbackSpellSlot; the
// pending is already dismissed by the skip's clearPending, zero game writes —
// the unpaid-skip gate's dismiss-without-money-writes precedent).
function refuseCorruptSkipPending(pending) {
  if (pending.spell?.upcastLevel == null && pending.spellLevel == null) {
    console.error(`[useConfirmableFlow] createSkipHandler: refusing the skip refund for "${pending.spellName}" — slot level is missing (pending.spell.upcastLevel and pending.spellLevel); corrupt pending. No cast row, no rollback, no write.`);
    return true;
  }
  return false;
}

// Complexity extraction (#1002/#1063 precedent): the deferred-stamp finally leg
// moved verbatim to module level (createConfirmHandler's branch budget stays
// under the cap); byte-identical behavior.
function settleDeferredCastStamp(stampMode, pending, stampCastRow) {
  // Deferred lanes stamp the cast row only once applyFn has answered;
  // a refused+refunded cast (pending.castRefused) logs nothing. A throw
  // still stamps (the slot WAS paid) — the pre-deferral behaviour.
  if (stampMode === 'deferred' && !pending.castRefused) stampCastRow();
}

export function useConfirmableFlow(playerStats, campaignName) {
  // #564 root-cause surgery (Wave 4 ruling (b)): every writer advances the ref
  // SYNCHRONOUSLY at call time; state stays purely the re-render trigger. The
  // render-lagged mirror is retired — the ref is the single read source.
  const [pendingOps, setPendingOps] = useState({});
  const pendingOpsRef = useRef({});

  const setPending = useCallback((type, data) => {
    const next = { ...pendingOpsRef.current, [type]: data };
    pendingOpsRef.current = next;
    setPendingOps(next);
  }, []);

  // ONE canonical dismissal — clearPending export + both in-file deletes route here.
  const clearPending = useCallback((type) => {
    const current = pendingOpsRef.current;
    if (!(type in current)) return;
    const next = { ...current };
    delete next[type];
    pendingOpsRef.current = next;
    setPendingOps(next);
  }, []);

  // Ref read closes the same-tick window. The [pendingOps] dep is PRESERVED:
  // useTwoStageHandlers.js:51-67 stage-arming effects ride the churn (pinned by
  // gate-two-stage.test.js:299) — the trace's [] stability is withdrawn. The dep
  // is intentionally UNUSED in the body (the ref is the single read source) —
  // it exists purely as the churn signal, so the disable below is by design.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const getPending = useCallback((type) => pendingOpsRef.current[type] || null, [pendingOps]);

  // options.deferCastLog (PX 2026-11-15 audit-honesty): refund-capable lanes
  // (Revivify) must NOT stamp a type:'spell' cast row for a cast that refused
  // and rolled the slot back — nothing happened → no spell row (refuse-must-log
  // family: the refusal popup is the audit). The row bytes are identical, only
  // the stamp moves to AFTER applyFn, skipped when the runner flags
  // pending.castRefused alongside its rollbackSpellSlot refund.
  // options.castLogOwnedByExecution (bug-animal-friendship-double-spell-cast-row,
  // 2026-12-04, a8c248a0c one-canonical-spell-row law): lanes whose applyFn
  // hand-offs run the FULL execution pipeline (onExecute → executeSpellCast →
  // logGenericSpellCast, execution/index.js:871) already land the canonical
  // full-description type:'spell' row there — this seam then stamps NOTHING
  // (Animal Friendship, Cure Wounds, Prismatic Spray). The execution row stamps
  // the picker truth from metaCtx.targetName with the armed-target getTargetInfo
  // fallback (2026-12-04 run-AO CW disclosure fix), so a radio-picker CW commit
  // names the healed creature without any seam stamp here. Hex is deliberately
  // UNflagged: logGenericSpellCast early-returns for it (:277), so the seam
  // row is that lane's ONLY row. A mid-execution block (Globe/AMF refusal)
  // also writes no spell row — the gate-refused-phantom-cast-row family law.
  // options.beforeCastLog (Globe/AMF/Forcecage area-lane consolidation,
  // 2026-12-09 run CK): an AWAITED step running after payment settled and the
  // chooser dismissed but BEFORE the canonical 'pre' cast row stamps — the
  // Forcecage lane consumed its Ruby Dust material (material_consumed row)
  // ahead of the spell row pre-consolidation; this injection keeps that ledger
  // row order byte-identical on the seam.
  const createConfirmHandler = useCallback((type, applyFn, getTargets, options = {}) => {
    return async (result) => {
      const pending = pendingOpsRef.current[type];
      if (!pending) return;

      if (refuseCorruptConfirmPending(pending, type)) return;

      // CLA-086: canonical stamp — the level paid by prepareSpellCast below,
      // carried on pending.metaCtx so applyFn's heal metaCtx resolves at it.
      stampPaidSlotLevel(pending);

      const isCantrip = (pending.spell?.level === 0);
      if (!isCantrip && pending.spell) {
        const upcastLevel = pending.spell.upcastLevel;
        const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level;
        // CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
        const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0);
        const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName);
        const preparedResult = await prepareSpellCast(pending.spell, {}, {
          playerName: playerStats.name,
          playerStats,
          campaignName,
          isUpcast,
          upcastLevel,
          freeCastAuthorized,
        });
        // SP-005 (see resolveUnpaidConfirmRefusal): an unpaid leveled cast REFUSES
        // here — no cast row, no applyFn, no rider, zero slot bytes (consumeBaseSlot's
        // false branch spends nothing). Pending is deliberately NOT cleared, so the
        // picker stays open for re-selection or Skip (the unpaid-skip law keeps that
        // dismiss zero-write); the refusal string is RETURNED so the picker renders
        // its own sp-note sp-note-danger face (the shipped MM dart-popup transport).
        const refusal = resolveUnpaidConfirmRefusal(preparedResult.metaCtx, gateLevel, pending.spellName);
        if (refusal) {
          addUnpaidCastRefusalRow(campaignName, playerStats.name, pending.spellName, refusal);
          return refusal;
        }
        // 2026-11-15 (bug-revivify-chooser-skip-rollback-inflates-unspent-slot):
        // canonical PAID stamp — this seam is where the gated chooser lanes actually
        // consume the slot (gates arm UNPAID via makePending). Mirrors the
        // pending.castRefused precedent (82b66bdef): money-state flags live on the
        // pending itself, and the Skip lane reads pending.slotConsumed instead of
        // assuming pay-at-arm.
        pending.slotConsumed = true;
      }

      // Payment (or free-cast/cantrip exemption) settled — dismiss the chooser.
      // #564: the dismiss advances the ref SYNCHRONOUSLY, so a same-tick second
      // press sees the cleared record at the entry guard and cannot re-commit.
      clearPending(type);

      const targets = getTargets ? getTargets(pending, result) : null;
      const stampCastRow = () => addEntry(campaignName, {
        type: 'spell',
        characterName: playerStats.name,
        targetName: targets?.[0] || null,
        targets: targets,
        spellName: pending.spellName,
        spellLevel: paidSpellLevel(pending),
        castingTime: pending.castingTime,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[useConfirmableFlow:log-error]", e); });
      const stampMode = confirmLaneStampMode(options);
      // beforeCastLog (see createConfirmHandler docblock): awaited pre-row step
      // — the Forcecage lane's material consumption keeps its ledger position.
      await runBeforeCastLog(options, pending, result);
      if (stampMode === 'pre') stampCastRow();

      // applyFn is present on every deferCastLog lane (revivify spec); the
      // finally-stamp covers success, refusal (suppressed) and throw alike.
      try {
        await applyFn?.(pending, result);
      } finally {
        settleDeferredCastStamp(stampMode, pending, stampCastRow);
      }

      await fireConfirmLaneRider(pending, playerStats, campaignName);
    };
    // #564: clearPending is a stable [] dep — zero identity churn for consumers.
  }, [playerStats, campaignName, clearPending]);

  const createSkipHandler = useCallback((type, getTargets) => {
    return () => {
      const pending = pendingOpsRef.current[type];
      if (!pending) return;

      // #564: synchronous ref advance — a same-tick second skip is refused by
      // the guard above (the double-press window this surgery closes).
      clearPending(type);

      // 2026-11-15 (bug-revivify-chooser-skip-rollback-inflates-unspent-slot):
      // pay-state gate. Every gated chooser pending arms UNPAID (spellGates →
      // makePending never spends; the slot is consumed at CONFIRM by
      // createConfirmHandler → prepareSpellCast), so this lane's old unconditional
      // log+rollback refunded a slot that was never paid — spell_slots_level_N
      // drifting ABOVE the class max (Revivify chooser observed live: 3→4 on a
      // lv8 cleric, repeatable) plus a type:'spell' cast row for a cast that never
      // happened. §11 unpaid-lane law: "Skip on an unpaid chooser must NOT
      // rollbackSpellSlot" — the zero-spend dismiss family (HoH-picker Cancel,
      // heal-chooser refusals, SP-093 PfE skip) is the sibling precedent. Only a
      // pending actually stamped paid (pending.slotConsumed, the castRefused
      // precedent's money-state twin) keeps the byte-identical refund pair below.
      if (!pending.slotConsumed) return;

      // Charter Class A (#1080 slot-level family, S190/#1215 census): the
      // corrupt-pending belt for the paid leg — see refuseCorruptSkipPending.
      if (refuseCorruptSkipPending(pending)) return;

      const targets = getTargets ? getTargets(pending, {}) : null;
      addEntry(campaignName, {
        type: 'spell',
        characterName: playerStats.name,
        targetName: targets?.[0] || null,
        targets: targets,
        spellName: pending.spellName,
        spellLevel: pending.spellLevel,
        castingTime: pending.castingTime,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[useConfirmableFlow:log-error]", e); });

      // CLA-086: refund the slot level actually consumed (the upcast level),
      // not the base makePending.spellLevel. The retired `|| 0` tail (#1080
      // family, S190/#1215 census) is covered by refuseCorruptSkipPending
      // above — a level face always resolves here.
      rollbackSpellSlot(playerStats.name, pending.spellName, pending.spell?.upcastLevel || pending.spellLevel, playerStats, campaignName);
    };
  }, [playerStats, campaignName, clearPending]);

  return {
    setPending,
    getPending,
    createConfirmHandler,
    createSkipHandler,
    clearPending,
    hasPending: Object.keys(pendingOps).length > 0,
  };
}
