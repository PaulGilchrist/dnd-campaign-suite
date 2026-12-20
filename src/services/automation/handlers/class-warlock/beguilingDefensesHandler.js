import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { infoPopup } from '../../common/infoPopup.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';

const USES_KEY = 'beguilingDefensesUses';
const PACT_SLOT_KEY = 'warlockPactMagic';

// Uses gate (1 per Long Rest): a Pact Magic slot can restore a use.
// Returns { popup } to refuse, or { currentUses, maxUses } to proceed.
async function gateBeguilingUses(auto, playerName, featureName, campaignName) {
    const maxUses = auto.uses || 1;
    const currentUses = Number(getRuntimeValue(playerName, USES_KEY, campaignName) ?? 0);

    // Validate-first guard (fixpass#842 census NaN-GATE TIER-2 FENCE W lane 6 —
    // the damageReductionHandler:179-182 twin, same provably-finite default
    // leg): the `?? 0` null leg is provably finite, so a non-finite currentUses
    // can ONLY be a corrupt stored bucket (BARE form). The base
    // `currentUses < maxUses` gate is fail-CLOSED on NaN (NaN < 1 is FALSE →
    // falls to the exhaustion leg), BUT the Pact Magic branch below would spend
    // a slot on a corrupt counter and hand the caller a proceed result whose
    // `currentUses + 1` write lands on the hole. Refuse loudly naming the
    // defect, ZERO writes (no slot spend, no uses write), no log row (developer
    // guard — a corrupt store is NOT an exhaustion face). Finiteness, not
    // typeof. The fail-closed base below stays byte-identical for honest faces.
    if (!Number.isFinite(currentUses)) {
        console.error('[beguilingDefensesHandler] Refusing Beguiling Defenses activation — stored beguilingDefensesUses is not a finite number:', playerName);
        return { popup: infoPopup(featureName, `${featureName} could not be used — its stored ${USES_KEY} counter is invalid. Nothing was spent.`, auto) };
    }

    if (currentUses < maxUses) return { currentUses, maxUses };

    if (!auto.pactMagicRecharge) {
        return { popup: infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Long Rest.`, auto) };
    }

    const currentPactSlots = Number(getRuntimeValue(playerName, PACT_SLOT_KEY, campaignName) ?? 0);
    if (currentPactSlots <= 0) {
        return { popup: infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Long Rest, or expend a Pact Magic spell slot to restore a use. No Pact Magic slots available.`, auto) };
    }

    // Spend one Pact Magic slot to restore a use
    await setRuntimeValue(playerName, PACT_SLOT_KEY, currentPactSlots - 1, campaignName);
    await setRuntimeValue(playerName, USES_KEY, 0, campaignName);
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} expended a Pact Magic spell slot to restore a use of ${featureName}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
    return { currentUses: 0, maxUses };
}

// 4. Heal warlock for half the attack damage; logs the hp_change entry.
async function applyBeguilingHeal({ cs, halfDamage, playerName, playerStats, campaignName, featureName, attackerName }) {
    let healedAmount = 0;
    if (cs && halfDamage > 0) {
        const healResult = await applyHealingToTarget(cs, playerName, halfDamage, campaignName);
        healedAmount = healResult?.actualHeal ?? 0;
    }
    if (healedAmount > 0) {
        const currentHp = getRuntimeValue(playerName, 'currentHitPoints', campaignName) ?? playerStats.computedStats?.currentHp ?? 0;
        const maxHp = getRuntimeValue(playerName, 'hitPoints', campaignName) ?? playerStats.computedStats?.maxHp ?? 0;
        await addEntry(campaignName, {
            type: 'hp_change',
            targetName: playerName,
            delta: healedAmount,
            currentHp,
            maxHp,
            isHealing: true,
            sourceName: featureName,
            note: `Halved damage from ${attackerName}'s attack`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
    }
    return healedAmount;
}

// 5. Resolve attacker from combat context
function resolveBeguilingAttackerName(cs, playerName, attackerName) {
    if (!cs) return attackerName;
    const attackerCreature = cs.creatures?.find(c =>
        c.targetName === playerName || c.name === attackerName
    );
    return attackerCreature ? attackerCreature.name : attackerName;
}

// Save-result listener: stamps lastAttack with the save outcome, then applies
// psychic retaliation (failed) or logs the success.
function buildBeguilingSaveHandler({ promptId, cs, halfDamage, campaignName, playerName, targetName, saveDc, saveType, featureName, characters }) {
    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-result', handleSaveResult);

        const { success, total, roll, bonus } = event.detail;

        const existing = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        if (existing) {
            await setRuntimeValue('campaign', 'lastAttack', {
                ...existing,
                saveResult: success ? 'success' : 'failure',
                saveDc,
                saveType,
                saveRoll: roll,
                saveBonus: bonus,
                saveTotal: total,
                timestamp: Date.now(),
            }, campaignName);
        }

        if (!success) {
            // Apply psychic damage to attacker equal to halved damage
            let psychicDamage = 0;
            if (cs && halfDamage > 0) {
                await applyDamageToTarget(cs, targetName, halfDamage, ['Psychic'], { campaignName, characters: characters || [], ignoreResistance: false, attackerName: playerName });
                psychicDamage = halfDamage;
            }
            addEntry(campaignName, {
                type: 'roll',
                characterName: playerName,
                rollType: 'damage',
                name: featureName + ' Psychic Retaliation',
                targetName,
                damageType: 'Psychic',
                formula: `${halfDamage}`,
                total: psychicDamage,
                saveResult: 'failure',
                saveDc,
                saveType: 'WIS',
                saveRoll: roll,
                saveBonus: bonus,
                description: `${targetName} failed ${saveType} save (DC ${saveDc}) against ${featureName}. Takes ${psychicDamage} Psychic damage.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
        } else {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                targetName,
                saveDc,
                saveType,
                success: true,
                saveRoll: roll,
                saveBonus: bonus,
                description: `${targetName} succeeded on ${saveType} save (DC ${saveDc}) — no Psychic damage from ${featureName}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });
        }
    };
    return handleSaveResult;
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Beguiling Defenses';

    // 1. Get the last attack roll against the player
    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    if (!attackEvent || attackResult.targetName !== playerName) {
        return infoPopup(featureName, `No recent attack roll against you found. ${featureName} can only be used as a Reaction shortly after an attack roll.`, auto);
    }

    const attackerName = attackResult.attackerName || 'Attacker';
    const totalDamage = attackResult.totalDamage || 0;
    const halfDamage = Math.floor(totalDamage / 2);
    const damageTypesLabel = (attackEvent.damageTypes || []).length > 0 ? attackEvent.damageTypes.join(', ') : 'unknown';

    // 2. Check uses remaining (1 per Long Rest)
    const useGate = await gateBeguilingUses(auto, playerName, featureName, campaignName);
    if (useGate.popup) return useGate.popup;
    const { currentUses, maxUses } = useGate;

    // 3. Increment use counter
    await setRuntimeValue(playerName, USES_KEY, currentUses + 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const healedAmount = await applyBeguilingHeal({ cs, halfDamage, playerName, playerStats, campaignName, featureName, attackerName });

    const targetName = resolveBeguilingAttackerName(cs, playerName, attackerName);

    // 6. Build save DC and create save listener for the attacker
    const saveDc = buildSaveDc(auto, playerStats);
    const saveType = auto.saveType || 'WIS';

    const { promptId } = createSaveListener(campaignName, {
        targetName,
        saveType,
        saveDc,
    });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} activated ${featureName} against ${attackerName}. Attack dealt ${totalDamage} damage (${damageTypesLabel}). Damage halved — ${playerName} healed for ${healedAmount} HP. ${targetName} must make ${saveType} save (DC ${saveDc}) or take ${halfDamage} Psychic damage.`,
        targetName,
        promptId,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[beguilingDefenses] Error:", e); });

    const handleSaveResult = buildBeguilingSaveHandler({ promptId, cs, halfDamage, campaignName, playerName, targetName, saveDc, saveType, featureName, characters: _characters });

    window.addEventListener('save-result', handleSaveResult);

    // 7. Build the popup description
    let description = `Attacker: <b>${targetName}</b><br/>`;
    description += `Attack dealt <b>${totalDamage}</b> damage (${damageTypesLabel}).<br/>`;
    description += `<b>Damage Halved:</b> You heal for <b>${halfDamage}</b> HP (half of ${totalDamage}).<br/><br/>`;
    description += `<b>Psychic Retaliation:</b> ${targetName} must make a <b>${saveType}</b> saving throw (DC ${saveDc}). On a failure, they take <b>${halfDamage} Psychic damage</b>.<br/><br/>`;
    description += `<em>Uses remaining: ${maxUses - currentUses - 1} / ${maxUses} (Long Rest).</em>`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
            saveType,
            saveDc,
            damageType: 'Psychic',
            targetName,
        },
    };
}
