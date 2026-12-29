import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { parseMagicItemName } from '../../../rules/core/attackCalc.js';
import { addEntry } from '../../../ui/logService.js';
import { createSaveListener, logSaveDismissed } from '../../../automation/common/savePrompt.js';
import { checkOncePerTurnWithSkip, markOncePerTurn } from '../../../automation/common/oncePerTurn.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';
import { evaluateAutoExpression } from '../../automation/automationExpressions.js';

// FT-082 collateral restore — implementation lives in the useRuntimeState-only
// leaf (shared with the consumerless-save resolution seam); re-exported here
// for the rider-step/feature-row lanes that already import it from this module.
import { restoreBaseAttackAfterBash } from './shieldBashBaseAttack.js';
import { writeTargetEffectsBucket } from '../../conditions/targetEffectsBucket.js'
export { restoreBaseAttackAfterBash };

function hasShieldEquipped(playerStats) {
  return playerStats.inventory?.equipped?.some(itemName => {
    const { baseName } = parseMagicItemName(itemName);
    const eq = playerStats.equipment?.find(e => e.name === baseName);
    return eq && (eq.armor_category === 'Shield' || eq.equipment_category === 'Shield');
  });
}

function isShieldBashAttackValid(lastAttack, playerStats) {
  return !!lastAttack?.hit &&
    lastAttack.attackerName === playerStats.name &&
    lastAttack.weaponType === 'melee' &&
    !!lastAttack.targetName;
}

function resolveShieldBashSaveDc(passives, hasNewStyle, playerStats) {
  const shieldBashPassive = hasNewStyle
    ? passives.find(p => p.type === 'attack_rider' && p.effect === 'push_or_prone')
    : passives.find(p => p.type === 'attack_rider' && p.trigger === 'melee_hit_with_shield_equipped');

  // Data-driven save DC (gated ruling SESSION 23 addendum 13b — the baked
  // family evaluates saveDcExpression): the row's own expression drives the
  // DC through the real expression engine. The 2024 Shield Master row authors
  // '8 + STR modifier + proficiency_bonus' — the same value the retired
  // hardcoded formula computed (2024 PHB Shield Master: "DC 8 plus your
  // Strength modifier and Proficiency Bonus"), so the data-driven result
  // stays rules-correct. The 8+STR+PB fallback stays for rows that genuinely
  // author no expression (no repo-data row reaches this resolver without one;
  // only a custom character-authored rider could) — validated, never laundered
  // (the no-fallback guard below). The former
  // buildSaveDc(passive.automation) branch is gone: the collector never emits
  // an .automation sub-object on attack_rider rows, so it was unreachable
  // from collected data.
  if (shieldBashPassive?.saveDcExpression) {
    const dc = evaluateAutoExpression(shieldBashPassive.saveDcExpression, playerStats);
    if (typeof dc === 'number') return dc;
    console.error('[shieldBash] saveDcExpression did not resolve to a number:', shieldBashPassive.saveDcExpression);
  }
  // No-fallback law (charter Class A — PB-tail class-feature-DC family; the
  // sibling lane's resolveShieldBashSaveDc in attackRiderHandler.js carries
  // the byte-shape twin): the retired `?.bonus || 0` / `proficiency || 0`
  // tail LAUNDERED a corrupt/missing character row into a LOWER fabricated
  // save DC (missing STR bonus → 0, missing/zero/corrupt proficiency → 0)
  // that then reached the save prompt, the arm/outcome log rows, and the
  // Prone condition's dc. The rules-true derivation is 8 + STR modifier +
  // proficiency bonus (2024 PHB Shield Master); a sheet missing either input
  // is corrupt-only (every character authors all six abilities; PB derives
  // from level, +2..+6 — never 0 or absent). There is NO rules-true fallback
  // → FAIL CLOSED: loud console.error + null; the caller refuses BEFORE the
  // FT-082 stash, the save prompt, or any log row. ZERO writes, NO
  // refusal-log row (W13-A — a corrupt character row is NOT a
  // feature-refusal row). Finiteness for the STR modifier (0/negative are
  // rules-true); the +2..+6 integer census for PB.
  const strengthAbility = playerStats.abilities?.find(a => a.name === 'Strength');
  const strBonus = Number(strengthAbility?.bonus);
  const prof = Number(playerStats.proficiency);
  if (!Number.isFinite(strBonus) || !(Number.isInteger(prof) && prof > 0)) {
    console.error('[shieldBash] Refusing Shield Bash save DC — Strength bonus or proficiency missing/corrupt (corrupt character row; never fabricate):', playerStats.name, { strengthBonus: strengthAbility?.bonus, proficiency: playerStats.proficiency });
    return null;
  }
  return 8 + strBonus + prof;
}

function logShieldBashSaveResult(ctx, saveResult, targetName, saveDc, success) {
  addEntry(ctx.campaignName, {
    type: 'roll',
    name: 'Shield Bash',
    characterName: ctx.playerStats.name,
    rollType: 'save-damage',
    targetName,
    saveDc,
    saveType: 'STR',
    saveResult: success ? 'success' : 'failure',
    total: saveResult.total ?? 0,
    rolls: [saveResult.roll ?? 0],
    bonus: saveResult.saveBonus ?? 0,
    formula: `1d20${saveResult.saveBonus !== 0 ? '+' + saveResult.saveBonus : ''}`,
    // Outcome-neutral copy: the Push/Prone/Skip chooser resolves AFTER this row
    // (bug-attack-rider-log-claims-applied-on-declined-or-saved) — the chooser's
    // own commit/decline rows (applyShieldBashEffect) are the only effect claims.
    description: `${targetName} ${success ? 'succeeded' : 'failed'} the STR save (DC ${saveDc}).${!success ? ' Choose an effect.' : ''}`,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[shieldBash:log-error]", e); });
}

export const shieldBash = {
  name: 'shieldBash',
  // FT-103: Shield Bash rides the Attack action on your own turn — never a
  // reaction; un-gated it self-selects off campaign lastAttack in the
  // standalone popup-Done lane and wedges the damage chain on its save prompt.
  condition: (ctx) => !!ctx.playerStats.automation?.passives && !ctx.isOpportunityAttack,
  handler: async (ctx, prevData) => {
    const passives = ctx.playerStats.automation?.passives || [];

    // Check for old-style (5e) or new-style (2024) Shield Bash
    const hasOldStyle = passives.some(
      p => p.type === 'attack_rider' && p.trigger === 'melee_hit_with_shield_equipped' && p.options?.length > 0
    );
    const hasNewStyle = passives.some(
      p => p.type === 'attack_rider' && p.effect === 'push_or_prone' && p.oncePerTurn
    );

    if (!hasOldStyle && !hasNewStyle) return null;

    // Validate lastAttack: must be player's melee weapon attack that hit
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);

    if (!isShieldBashAttackValid(lastAttack, ctx.playerStats)) return { data: prevData };

    const targetName = lastAttack.targetName;

    // FT-074: target must be within 5 ft (lenient true when gridless/unplaced)
    const withinFive = await isWithinRange(ctx.playerStats.name, targetName, 5);
    if (!withinFive) return { data: prevData };

    if (!hasShieldEquipped(ctx.playerStats)) return { data: prevData };

    // Check oncePerTurn with skip support
    const usedKey = '_Shield_Bash_usedRound';
    const skipKey = '_Shield_Bash_skippedRound';
    const skipResult = await checkOncePerTurnWithSkip('Shield Bash', usedKey, skipKey, ctx.playerStats, ctx.campaignName);
    if (skipResult) return { data: prevData };

    // Build save DC from the row's saveDcExpression (data-driven, ruling 13b)
    const saveDc = resolveShieldBashSaveDc(passives, hasNewStyle, ctx.playerStats);
    // The resolver's null contract (no-fallback law, charter Class A — PB-tail
    // class-feature-DC family): a corrupt/missing STR bonus or proficiency
    // refuses HERE — before the FT-082 stash below, the save prompt, and any
    // log row. ZERO writes, NO refusal-log row (W13-A console-only); the loud
    // defect-naming console.error lives in the resolver. The step degrades to
    // { data: prevData } like every other gate in this handler — the attack
    // itself is adjudicated upstream, only the bash rider refuses (the
    // step-lane sibling idiom: attackRollPostDamage's Topple step).
    if (saveDc === null) return { data: prevData };

    // FT-082 collateral: resolving the bash save overwrites campaign lastAttack
    // with a save record ({attackName:'Shield Bash', damageType:null}), which
    // makes same-turn slashing riders (Slasher Hamstring) falsely refuse on
    // shield holders. Stash the base weapon attack here and restore it after
    // the bash resolves (step success path below / applyShieldBashEffect).
    await setRuntimeValue(ctx.playerStats.name, '_shieldBashBaseAttack', lastAttack, ctx.campaignName);

    // Create STR save prompt
    const { promptId, promise } = createSaveListener(ctx.campaignName, {
      targetName,
      attackerName: ctx.playerStats.name,
      saveType: 'STR',
      saveDc,
      dcSuccess: false,
      sourceName: 'Shield Bash',
    });

    addEntry(ctx.campaignName, {
      type: 'roll',
      name: 'Shield Bash',
      characterName: ctx.playerStats.name,
      rollType: 'save-damage',
      targetName,
      saveDc,
      saveType: 'STR',
      description: `Shield Bash: ${targetName} must make a STR saving throw (DC ${saveDc}).`,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[shieldBash:log-error]", e); });

    // Dismiss hygiene (save-dismissed family, 2026-11-05; rider-park fix,
    // bug-sheet-attack-shield-bash-rider-drops-weapon-damage): a GM Dismiss on
    // the un-rolled prompt NEVER resolves `.promise` (dismiss doctrine — a
    // falsy-success resolution would read as "save failed → apply effect" to
    // fire-and-forget consumers). Awaited bare, it parked this chain forever.
    // Mirror relentlessRageService's opt-in: race the prompt against a
    // `save-dismissed` match, and on dismissal restore the FT-082 base-attack
    // stash, log the refusal through the shared logSaveDismissed seam
    // (save_dismissed row), and skip only the push/prone rider.
    let onBashDismissed;
    const dismissedPromise = new Promise((resolve) => {
      onBashDismissed = (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-dismissed', onBashDismissed);
        resolve({ dismissed: true });
      };
      window.addEventListener('save-dismissed', onBashDismissed);
    });

    const saveResult = await Promise.race([promise, dismissedPromise]);
    window.removeEventListener('save-dismissed', onBashDismissed);

    if (saveResult.dismissed) {
      await restoreBaseAttackAfterBash(ctx.playerStats, ctx.campaignName);
      logSaveDismissed(ctx.campaignName, {
        casterName: ctx.playerStats.name,
        abilityName: 'Shield Bash',
        targetName,
        saveDc,
        saveType: 'STR',
        logPrefix: '[shieldBash]',
      });
      return { data: prevData };
    }

    const success = saveResult.success;

    logShieldBashSaveResult(ctx, saveResult, targetName, saveDc, success);

    if (success) {
      // FT-082 collateral: put the base slashing attack back as lastAttack.
      await restoreBaseAttackAfterBash(ctx.playerStats, ctx.campaignName);
      return { data: prevData };
    }

    // On failed save — show modal for push/prone/skip choice
    return {
      modal: {
        type: 'shieldBash',
        props: {
          action: {
            name: 'Shield Bash',
            options: [
              { name: 'Push', effect: 'push', value: 5 },
              { name: 'Prone', effect: 'prone' },
            ],
          },
          playerStats: ctx.playerStats,
          campaignName: ctx.campaignName,
          targetName,
          saveDc,
        },
      },
      data: prevData,
    };
  },
};

// fixpass#1075 — ruling #34(i): `characters` is the computedCharacters roster
// threaded from ShieldBashChoiceModal's prop (the #1073 OpenHandTechniqueModal
// shape — every host that mounts the modal holds the roster); the Prone leg's
// #34(i) condition-immunity gate reads the target off it. A caller that threads
// no roster degrades honestly through the oracle (roster miss → false).
export async function applyShieldBashEffect({ action, playerStats, campaignName, targetName, chosenOption, saveDc, characters }) {
  const auto = action.automation || {};
  const effs = getRuntimeValue('campaign', 'targetEffects') || [];
  const storedEffects = [...effs];

  // FT-082 collateral: the bash save resolution clobbered campaign
  // lastAttack — restore the base weapon attack so same-turn slashing
  // riders (Slasher Hamstring) stay correctly gated on shield holders.
  // Runs for every modal outcome (skip/Push/Prone).
  await restoreBaseAttackAfterBash(playerStats, campaignName);

  if (chosenOption === 'skip') {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: 'Shield Bash',
      description: `Shield Bash: skipped (no effect, use not consumed).`,
    }).catch((e) => { console.error("[shieldBash:log-error]", e); });
    return null;
  }

  if (chosenOption === 'Push') {
    const newEffect = {
      target: targetName,
      source: 'Shield Bash',
      option: 'Push',
      effect: 'push',
      value: 5,
      duration: 'instant',
    };
    writeTargetEffectsBucket([...storedEffects, newEffect], campaignName);

    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: 'Shield Bash',
      description: `Shield Bash used against ${targetName}: pushed 5 ft.`,
    }).catch((e) => { console.error("[shieldBash:log-error]", e); });
  } else if (chosenOption === 'Prone') {
    // Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34 — #1068-fu2): the 2024
    // GENERAL condition-immunity rule (2024 PHB p.28) — a 2024 creature immune to
    // Prone AUTOMATICALLY SUCCEEDS on effects imposing it, regardless of the
    // source lane. The Shield Bash Prone leg imposes the Prone condition, so a
    // Prone-immune target automatically succeeds — all-or-nothing per #34(iv):
    // the #1037 auto-success face (the #1040/#1064/#1073 idiom verbatim) — immune
    // save_result row naming the condition + the save DC, immune popup, NO
    // addCondition, NO "has Prone" ability_use row,
    // NO once-per-turn stamp (nothing applied ⇒ nothing consumed — the skip
    // leg's own "use not consumed" law). The FT-082 restore above still runs
    // (collateral repair, not an effect write). The #1040/#1064 idiom: the oracle
    // reads the target by name; the roster rides the threaded `characters`
    // (computedCharacters — NEVER the writer-less runtime 'characters' bucket):
    // the modal face threads it via ShieldBashChoiceModal's prop (the #1073
    // OpenHandTechniqueModal shape). A roster miss degrades honestly through the
    // oracle (false — the strongest form, unchanged). The Push leg imposes no
    // condition, so the gate is Prone-only and the oracle is not consulted for it.
    if (await isConditionImmune2024({ name: targetName }, characters, 'prone')) {
      addEntry(campaignName, {
        type: 'save_result',
        name: 'Shield Bash',
        characterName: playerStats.name,
        targetName,
        saveDc,
        saveType: 'STR',
        success: true,
        description: `${targetName} automatically succeeds on the save against Shield Bash (immune to the Prone condition).`,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[shieldBash:log-error]", e); });
      return {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Shield Bash',
          description: `${targetName} is immune to the Prone condition and automatically succeeds on the saving throw.`,
          automation: auto,
        },
      };
    }

    // fixpass#1222 (S198 face (b)): the Prone leg writes NO targetEffect row —
    // the condition lane below IS the book-true expression. The book's Prone
    // option grants the Prone CONDITION (2024 PHB Shield Master,
    // public/data/2024/feats.json:2660: "you either push the target 5 feet
    // from you or cause it to have the Prone condition (your choice)" —
    // mutually exclusive with the Push option, which grants no condition).
    // The former prone_and_push te row (value: 5) was an app-invented
    // artifact (born cb2d0f520, never an adjudication): its registry
    // definition was stripped in e385d0a85 and never re-added (`push` was
    // re-added for WM-004; `prone_and_push` never was — the badge lane
    // silently skips definition-less keys, ConditionEffectBadges
    // buildGenericBadges), its conditionEffects fold has ZERO production
    // consumers, its duration string is expired by no seam, and its
    // name/value modeled a push the option never grants. The sibling
    // prone-option lane (telekineticThrustHandler.applyThrustEffect) already
    // models this key book-true: condition + log, no te row. The save DC
    // rides the condition meta (addCondition dc/ability below).
    const cs = await getCombatContext(campaignName);
    const conditionDef = { key: 'prone', label: 'Prone' };
    addCondition({ combatSummary: cs, creatureName: targetName, conditionDef, dc: saveDc, ability: 'STR', getRuntimeValue, setRuntimeValue, campaignName, playerStats });

    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: 'Shield Bash',
      description: `Shield Bash used against ${targetName}: target has Prone condition.`,
    }).catch((e) => { console.error("[shieldBash:log-error]", e); });
  }

  // Mark oncePerTurn as used via the fleet-standard markOncePerTurn writer
  // (#478 latch family): stamps { round, activeCreature: holder } on the
  // holder's own store — the cs.activeCreatureName mirror can be stale
  // mid-combat and corrupt re-arm (FT-074/FT-082).
  await markOncePerTurn('Shield Bash', '_Shield_Bash_usedRound', playerStats, campaignName);

  return {
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: 'Shield Bash',
      description: chosenOption === 'skip'
        ? `Shield Bash: ${targetName} was not affected (skipped).`
        : `Shield Bash: ${targetName} ${chosenOption === 'Push' ? 'pushed 5 ft' : 'has Prone condition'}.`,
      automation: auto,
    },
  };
}
