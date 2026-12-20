import { getCombatContext, getTargetFromAttacker } from '../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getAttackRiderOptions, getAttackRiderOptionsByContext } from '../../automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';
import { checkOncePerTurnWithSkip } from '../../automation/common/oncePerTurn.js';
import { resolveRoundStamp } from '../../automation/handlers/combat/cunningStrikeUtils.js';

export function buildAttackRiderManeuversStep() {
  return {
    name: 'attackRiderManeuvers',
    subscribe: 'maneuvers:check',
    emit: 'maneuvers:handled',
    condition: (ctx) => !!ctx.setAttackRiderManeuverPrompt,
    handler: async (ctx) => {
      const isHit = ctx.popupHtml?.hit === true || ctx.popupHtml?.isCrit === true;
      const info = {
        weaponType: ctx.attack?.weaponType,
        isUnarmedStrike: ctx.attack?.weaponType === 'unarmed',
        targetName: ctx.targetName,
        hit: isHit,
      };
      if (isHit) {
        const available = await getAttackRiderOptions(ctx.playerStats, ctx.campaignName, info);
        if (available.length > 0) {
          ctx.setAttackRiderManeuverPrompt?.({ maneuvers: available, attack: ctx.attack, popupHtml: ctx.popupHtml });
          return {
            modal: {
              type: 'attackRiderManeuver',
              props: { maneuvers: available, attack: ctx.attack, popupHtml: ctx.popupHtml },
            },
          };
        }
      }
      const isMiss = ctx.popupHtml?.hit === false && ctx.popupHtml?.isCrit !== true;
      if (isMiss) {
        const available = await getAttackRiderOptionsByContext(ctx.playerStats, ctx.campaignName, info, 'miss');
        if (available.length > 0) {
          ctx.setAttackRiderManeuverPrompt?.({ maneuvers: available, attack: ctx.attack, popupHtml: ctx.popupHtml, isMiss: true });
          return {
            modal: {
              type: 'attackRiderManeuver',
              props: { maneuvers: available, attack: ctx.attack, popupHtml: ctx.popupHtml, isMiss: true },
            },
          };
        }
      }
      return { data: {} };
    },
  };
}

function findCunningStrikePassive(passives) {
  return passives.find(p => p.name === 'Devious Strikes' && p.type === 'attack_rider') ||
    passives.find(p => p.name === 'Improved Cunning Strike' && p.type === 'attack_rider') ||
    passives.find(p => p.name === 'Cunning Strike' && p.type === 'attack_rider');
}

// fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the canonical
// { round, activeCreature } latch read (file-local, the Batch A reader idiom —
// assassinate.js:14 / crusher.js:13). Null leg = provably finite 0 and
// getCurrentCombatRound never returns 0, so the unset baseline stays byte-
// identical; a non-record face has no .round and a record's .round can be
// NaN/'abc' — both resolve NON-FINITE for the Number.isFinite gate below (the
// former resolveRoundStamp `raw?.round ?? null` face answered "not used" for
// every one of them). Finiteness, not typeof.
function readLatchRound(storedLatch) {
  return Number(storedLatch == null ? 0 : storedLatch.round);
}

async function offerCunningStrikeModal(ctx, csPassive, sneakDice) {
  const round = getCurrentCombatRound(ctx.campaignName);
  const storedUsedLatch = getRuntimeValue(ctx.playerStats.name, '_CunningStrike_usedRound');
  const usedRound = readLatchRound(storedUsedLatch);
  // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX
  // WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open LATCH
  // mirror): a corrupt stored latch resolves to a non-finite round (a non-record
  // face has no .round; a record's .round can be NaN/'abc'), and the former
  // resolveRoundStamp `raw?.round ?? null` face answered "not used" for every
  // one of them — the chooser RE-OFFERED and the sneak dice re-applied (a
  // DECISION leak, not a NaN write — markOncePerTurn stamps a finite round).
  // FAIL CLOSED: loud console.error + this lane's existing no-modal face
  // (return null — the chooser does not re-offer), ZERO writes (the round-wrap
  // skip-stamp eviction below stays untouched on the corrupt face — it runs
  // only for a lawful latch read), no refusal-log row (developer guard — a
  // corrupt store is NOT an already-used row). Finiteness, not typeof.
  if (!Number.isFinite(usedRound)) {
    console.error('[attackRollRiders] Refusing Cunning Strike chooser offer — stored round latch is not a finite number:', ctx.playerStats.name, '_CunningStrike_usedRound');
    return null;
  }
  const skipped = getRuntimeValue(ctx.playerStats.name, '_cunningStrikeSkippedRound');
  const skippedRound = resolveRoundStamp(skipped);
  // Round-wrap hygiene: a decline stamp from an earlier round no longer means
  // anything once the round has advanced — evict it and let the chooser re-arm.
  if (skipped != null && skippedRound !== round) {
    setRuntimeValue(ctx.playerStats.name, '_cunningStrikeSkippedRound', null, ctx.campaignName);
  }
  if (usedRound !== round && skippedRound !== round) {
    const cs = await getCombatContext(ctx.campaignName);
    const target = cs ? getTargetFromAttacker(cs, ctx.playerStats.name) : null;
    const modalProps = {
      action: csPassive,
      playerStats: ctx.playerStats,
      campaignName: ctx.campaignName,
      targetName: target?.name || null,
    };
    ctx.setAttackRiderModal?.(modalProps);
    return {
      data: { _cunningStrike: true, sneakDice },
      modal: { type: 'cunningStrike', props: modalProps },
    };
  }
  return null;
}

export function buildCunningStrikeStep() {
  return {
    name: 'cunningStrike',
    subscribe: 'maneuvers:handled',
    emit: 'cunning:checked',
    condition: (ctx) => ctx.hit,
    handler: async (ctx) => {
      const lastResult = await getRuntimeValue('campaign', 'lastAttack');
      const attackHit = lastResult?.hit === true || lastResult?.isCrit === true;
      if (!attackHit) return { data: { sneakDice: 0 } };

      const buildFn = ctx.mapName ? ctx.buildCtx : ctx.buildCtxSync;
      // WM-008: damage-phase ctx rebuild — do not consume one-shot attack te.
      const buildResult = buildFn ? await buildFn(ctx.attack, { consumeAttackTe: false }) : null;
      const sneakDice = buildResult?.sneakAttackDice || 0;

      const passives = ctx.playerStats.automation?.passives || [];
      const csPassive = findCunningStrikePassive(passives);
      if (csPassive && sneakDice > 0) {
        const outcome = await offerCunningStrikeModal(ctx, csPassive, sneakDice);
        if (outcome) return outcome;
      }
      return { data: { sneakDice } };
    },
  };
}

export function buildChargerStep() {
  return {
    name: 'charger',
    subscribe: 'cunning:checked',
    emit: 'charger:checked',
    // FT-103: Charger requires the Attack action on your own turn — never a
    // reaction/opportunity attack, and the standalone popup-Done pipeline has
    // no modal renderer, so an un-gated chooser also wedges the damage chain.
    condition: (ctx) => ctx.hit && !ctx.isOpportunityAttack && ['melee', 'unarmed'].includes(ctx.attack?.weaponType) && !!ctx.playerStats.automation?.passives,
    handler: async (ctx) => {
      const a = (ctx.playerStats.automation?.passives || []).find(
        p => p.type === 'attack_rider' && p.trigger === 'melee_hit_after_10ft_charge' && p.chooseOne
      );
      if (!a) return { data: {} };

      const lastAttack = await getRuntimeValue('campaign', 'lastAttack');
      if (!lastAttack?.hit || lastAttack?.attackerName !== ctx.playerStats.name) {
        return { data: {} };
      }

      const usedKey = `_${a.name.replace(/\s+/g, '_')}_usedRound`;
      const skipKey = `_${a.name.replace(/\s+/g, '_')}_skippedRound`;
      const skip = await checkOncePerTurnWithSkip(a.name, usedKey, skipKey, ctx.playerStats, ctx.campaignName);
      if (skip) return { data: {} };

      const cs = await getCombatContext(ctx.campaignName);
      const target = cs ? getTargetFromAttacker(cs, ctx.playerStats.name) : null;
      const modalProps = {
        action: a,
        playerStats: ctx.playerStats,
        campaignName: ctx.campaignName,
        targetName: target?.name || null,
      };
      ctx.setAttackRiderModal?.(modalProps);
      return {
        data: { _charger: true },
        modal: { type: 'charger', props: modalProps },
      };
    },
  };
}

// BI OFFENSE adjudication is NOT a pipeline rider (owner decision 2026-11-18,
// bug-bi-offense-modal-rider-gate-arg-shape): the popup-inline `Bardic
// Inspiration - Offense (dN)` button on the damage face (handlePlainDamage.js /
// useLoggedDiceRollAttack.js feed it, CharSheet.handlers.js
// handleBardicInspirationOffense commits it) is the SINGLE offense lane,
// mirroring the 1a308c928 defense adjudication. The deleted rider step produced
// the `<attacker>-biPrompt` modal/key lane — it called
// hasBardicInspirationOffense with a NAME STRING while the gate reads
// `playerStats.name`, so it silently early-returned on every real hit and no
// production path could reach the modal. Never reintroduce a prompt key or a
// chain-blocking offer face here; the popup already offers on the same hit.
