import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollbackDamage, findAttackRollAgainstTarget } from '../../common/damageRollback.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const USES_KEY = 'illusorySelfUses';

// No-fallback law (charter Class A — fixpass#1118 S49 face [a], the
// resolveDreadAmbushRowFaces / searing resolveRowUsesCap sibling): the retired
// `auto.uses || 1` tail at the uses gate re-fabricated the honest null the
// builder now passes for a corrupt row (#1111 face-[b] resolveUsesFace masker
// retirement — the builder seam passes `uses: null` through and THIS handler
// tail laundered it back into a fabricated single use). Census: the sole disk
// row that authors this feature (2024/classes.json Illusory Self lv10 — the
// 2014 classes.json row carries NO automation) DECLARES uses 1, so the tail
// is corrupt-only. Strict typeof + finiteness + >= 1 (the searing
// resolveRowUsesCap ROW-face discipline — no pinned coercion face exists for
// the ROW uses; a declared 0 would GRANT nothing but a `|| 1` tail would
// fabricate a use from it).
function resolveRowUses(automation) {
    const uses = automation?.uses;
    return typeof uses === 'number' && Number.isFinite(uses) && uses >= 1 ? uses : null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Illusory Self';

    // No-fallback law (charter Class A — fixpass#1118 S49 face [a]): the row's
    // uses face is validated at handle() ENTRY — BEFORE the combat read and
    // every spend (the resolveDreadAmbushRowFaces placement canon). A corrupt
    // row refuses loudly naming the defect: console.error + refusal row +
    // popup, ZERO writes, nothing rolled back.
    const maxUses = resolveRowUses(auto);
    if (maxUses == null) {
        console.error('[illusorySelf] Refusing — automation row carries no usable uses count (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'uses_invalid', why: "the automation row's use count could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} refused: the automation row's use count could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // 1. Get the last attack roll against the player and the attacker name
    const { attackEvent, attackerName: storedAttackerName } = await findAttackRollAgainstTarget(playerName, campaignName);

    if (!attackEvent) {
        // W13=A refusal row (Q14 2026-12-19): this popup-only exit now logs the
        // fleet <feature-slug>_refused row alongside its popup (twin token:
        // psionicStrikeHandler's no_recent_attack). Nothing spent.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack roll against you found. This Reaction can only be used shortly after an attack roll.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `No recent attack roll against you found. ${featureName} can only be used as a Reaction shortly after an attack roll.`,
                automation: auto,
            },
        };
    }

    // Only trigger on a hit
    if (!attackEvent.hit) {
        // W13=A refusal row (Q14 2026-12-19): the miss exit logs too (twin
        // token: psionicStrikeHandler's attack_missed). Nothing spent.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'attack_missed', why: 'the attack already missed — this Reaction has no effect.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `The attack already missed — ${featureName} has no effect.`,
                automation: auto,
            },
        };
    }

    const attackerName = storedAttackerName || 'Unknown creature';

    // 2. Check uses remaining (1 per Short or Long Rest) — maxUses is the
    // validate-first-proven row face from handle() entry (the retired
    // `auto.uses || 1` fabrication is gone; S49 face [a]).
    let currentUses = Number(getRuntimeValue(playerName, USES_KEY, campaignName) ?? 0);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric use counter coerces to NaN through
    // Number(), and `NaN >= maxUses` is FALSE — the exhaustion gate below would
    // be SKIPPED and the counter increment would write NaN+1 into USES_KEY.
    // The default leg is provably finite (?? 0), so non-finite can ONLY be a
    // corrupt stored bucket. Refuse loudly naming the defect with the sibling
    // leg's static popup, ZERO writes, no refusal-log row. Finiteness, not
    // typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[illusorySelf] Refusing activation — stored use counter is not a finite number:', playerName)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} has no uses remaining. Recharges on a Short or Long Rest.`,
                automation: auto,
            },
        };
    }

    if (currentUses >= maxUses) {
        // Check if player can expend a level 2+ spell slot to restore a use
        if (auto.spellSlotRestore) {
            const spellSlot = findLowestAvailableSpellSlot(playerStats, auto.spellSlotRestore.minLevel || 2);
            if (spellSlot) {
                // Spend the spell slot to restore a use
                await setRuntimeValue(playerName, spellSlot.key, spellSlot.stored - 1, campaignName);
                await setRuntimeValue(playerName, USES_KEY, 0, campaignName);
                currentUses = 0;

                await addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: featureName,
                    description: `${playerName} expended a level ${spellSlot.level} spell slot to restore a use of ${featureName}.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[illusorySelf] Error:", e); });
            } else {
                // W13=G12c promotion (G11-a list): press-path exhausted-uses
                // refusals were popup-only; log before the popup (nothing spent).
                logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining_no_slots', why: `no uses remaining and no level ${auto.spellSlotRestore.minLevel || 2}+ spell slot available to restore one (recharges on a Short or Long Rest).` });
                return {
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: featureName,
                        description: `${featureName} has no uses remaining. Recharges on a Short or Long Rest, or expend a level ${auto.spellSlotRestore.minLevel || 2}+ spell slot to restore a use. No spell slots available.`,
                        automation: auto,
                    },
                };
            }
        } else {
            // W13=G12c promotion (G11-a list): sibling exhausted-uses arm.
            logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Short or Long Rest).' });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: featureName,
                    description: `${featureName} has no uses remaining. Recharges on a Short or Long Rest.`,
                    automation: auto,
                },
            };
        }
    }

    // 3+4. Commit tail extracted as a behavior-preserving helper
    // (complexity-ratchet law — the NaN-GATE guard pushed handle() over the
    // ceiling and the baseline is never raised; the #360
    // payWithRagePointOrRefuse/gateSpellThiefUses extraction precedent).
    return commitIllusoryDuplicate({ auto, playerName, campaignName, featureName, attackerName, maxUses, currentUses });
}

// Steps 3+4 of handle(), moved out byte-for-byte: increment the use counter,
// roll back the attack damage via the shared utility, log the miss when nothing
// was healed, and compose the result popup. `currentUses` is the post-gate
// count (the slot-restore arm may have reset it to 0 before arriving here).
async function commitIllusoryDuplicate({ auto, playerName, campaignName, featureName, attackerName, maxUses, currentUses }) {
    // 3. Increment use counter
    await setRuntimeValue(playerName, USES_KEY, currentUses + 1, campaignName);

    // 4. Rollback damage using shared utility
    const healedAmount = await rollbackDamage(attackerName, playerName, campaignName, featureName);

    if (healedAmount === 0) {
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${playerName} used ${featureName} — ${attackerName}'s attack misses due to illusory duplicate.`,
            targetName: attackerName,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[illusorySelf] Error:", e); });
    }

    let description = `Attacker: <b>${attackerName}</b><br/><br/>`;
    description += `You use your Reaction to interpose an illusory duplicate between yourself and the attacker.<br/><br/>`;
    description += `<b>Result:</b> The attack automatically misses.<br/><br/>`;
    if (healedAmount > 0) {
        description += `<b>Damage Negated:</b> ${healedAmount} HP restored.<br/><br/>`;
    }
    description += `<em>The illusion dissipates. Uses remaining: ${maxUses - currentUses - 1} / ${maxUses} (Short or Long Rest).</em>`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — use incremented + attack damage rolled back (committed use); charges the reaction
    };
}

function findLowestAvailableSpellSlot(playerStats, minLevel) {
    const levels = [minLevel, minLevel + 1, minLevel + 2, minLevel + 3, minLevel + 4, minLevel + 5, minLevel + 6, minLevel + 7, minLevel + 8, minLevel + 9];
    for (const level of levels) {
        if (level > 9) break;
        const key = `spell_slots_level_${level}`;
        const max = playerStats.spellAbilities?.[key] ?? 0;
        const current = getRuntimeValue(playerStats.name, key);
        const stored = current != null ? Number(current) : max;
        if (stored > 0) {
            return { level, key, stored };
        }
    }
    return null;
}
