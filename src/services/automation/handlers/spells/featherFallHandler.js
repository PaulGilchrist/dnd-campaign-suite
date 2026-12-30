import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { infoPopup } from '../../common/infoPopup.js';

// CLA-315 lane companion: Feather Fall cast reactively AFTER a fall lands —
// retroactively negates the falling damage (heals the fallen creature by the
// damage actually taken from the stamped trigger:'falling' lastAttack, capped
// at missing HP). Same undo shape as Shield's rollbackNegatedAttack /
// rollbackDamage family. Same-fall re-cast refused via a timestamp stamp on
// the caster (§ reaction-economy one-shot lineage).
const FALL_STAMP_KEY = '_Feather_Fall_negatedStamp';

// Options-object face (the fleet refusal-helper idiom — refusalLog.js /
// giantAncestryUtils attackerHitRefusal — also keeps the file under the
// max-params ratchet). Optional reasonToken rides the row's machine `reason`
// field while the popup copy stays human-only; callers without a token keep
// byte-identical rows.
function refusal({ featureName, playerName, campaignName, auto, reason, reasonToken }) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'feather_fall_refused',
        name: featureName,
        ...(reasonToken ? { reason: reasonToken } : {}),
        description: `${featureName}: ${reason}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[featherFall] Error logging refusal:', e); });
    return infoPopup(featureName, `${featureName}: ${reason}`, auto);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const featureName = action.name || 'Feather Fall';
    const playerName = playerStats.name;

    const lastAttack = await findLastAttack(campaignName);
    if (!lastAttack.attackEvent || lastAttack.trigger !== 'falling') {
        return refusal({ featureName, playerName, campaignName, auto, reason: 'Nothing is falling — this Reaction can only be used when a creature takes falling damage.' });
    }
    if (lastAttack.targetName !== playerName) {
        return refusal({ featureName, playerName, campaignName, auto, reason: `${lastAttack.targetName} is the falling creature — you are not the one who took the falling damage.` });
    }

    // Zero-damage fall gate (totalDamage census family — no_damage_dealt):
    // findLastAttack ALWAYS returns totalDamage as a number, and 0 is an
    // engine-produced value, not corrupt-only — (a) an immunity fall: the
    // bludgeoning-immune faller clamps finalDamage to 0, applyDamage stamps
    // actualDamage 0 (recordActualDamageInLastAttack) with trigger:'falling'
    // preserved (buildLastAttackUpdate), so the trigger + target gates above
    // pass; (b) an orphan chain header: fallDamage.js stamps the header BEFORE
    // apply, and a null apply result (target not in combatSummary) leaves it.
    // The fabricated 0 used to consume the FALL_STAMP write below, log a false
    // "healed 0 HP (fall damage 0)" claim, and CHARGE the reaction via
    // resolved:true. Validate-first: refuse falsy/≤0 totalDamage BEFORE every
    // write (no stamp, no heal, no log claim, no charge). Token 'no_damage_dealt'
    // REUSED (fleet direction-agnostic damage-zero blocker — giantAncestryUtils
    // attackerHitRefusal / reactionDamageHandler gate lineage).
    if (!(lastAttack.totalDamage > 0)) {
        return refusal({ featureName, playerName, campaignName, auto, reason: 'The fall dealt no damage — there is no falling damage to negate.', reasonToken: 'no_damage_dealt' });
    }

    // findLastAttack carries the stamp only on attackEvent (not top-level) —
    // reading lastAttack.timestamp yields 0 and self-refuses every cast
    // (live-caught 2026-10-10).
    const fallStamp = lastAttack.attackEvent?.timestamp || 0;
    const negated = Number(getRuntimeValue(playerName, FALL_STAMP_KEY, campaignName) ?? 0);
    if (negated === fallStamp) {
        return refusal({ featureName, playerName, campaignName, auto, reason: 'You have already negated this fall.' });
    }
    await setRuntimeValue(playerName, FALL_STAMP_KEY, fallStamp, campaignName);

    // The gate above proves totalDamage > 0 — the retired `|| 0` tail was dead
    // (Class-E: it fabricated a 0 only on the now-refused zero-damage record).
    const fallDamage = lastAttack.totalDamage;
    const cs = await getCombatContext(campaignName);
    let healedAmount = 0;
    if (cs && fallDamage > 0) {
        const healResult = await applyHealingToTarget(cs, playerName, fallDamage, campaignName);
        healedAmount = healResult?.actualHeal ?? 0;
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} casts ${featureName} — falling damage retroactively negated: healed ${healedAmount} HP (fall damage ${fallDamage}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[featherFall] Error logging cast:', e); });

    // ledger #21 Design I — the fall was negated + healed (committed use); the
    // resolution marker charges the reaction. The not-falling / self /
    // zero-damage / already-negated refusals above stay unmarked (no charge).
    return infoPopup(featureName, `${featureName}: falling damage negated — healed ${healedAmount} HP of the ${fallDamage} falling damage taken.`, auto, { resolved: true });
}
