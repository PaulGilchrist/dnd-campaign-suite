import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { rollD20, rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

function resolveAttackText(hit, damageTotal) {
    // fixpass⚠#310 (PP39/PP75): a null verdict (target AC unknown) renders the
    // repo's null faces — 'N/A' + the existing 'no damage' fact — never a MISS
    // claim. The 'missed' wording stays reserved for a confirmed miss.
    if (hit == null) return { hitText: 'N/A', damageText: ' no damage' };
    const hitText = hit ? 'HIT' : 'MISS';
    const damageText = hit ? ` dealt ${damageTotal} Bludgeoning damage` : ' missed — no damage';
    return { hitText, damageText };
}

function resolveAbilityBonus(playerStats, abilityName) {
    const ability = (playerStats.abilities || []).find(a => a.name === abilityName);
    return ability ? ability.bonus : 0;
}

// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` is DELETED.
// The Agile Strikes die rides the ACTION METADATA (the granting lanes
// construct it from the character's resolved class-data die —
// bardicInspirationHandler/reactionBonusHandler), so there is no class-data
// key to dual-read here; the read is VALIDATE-FIRST (B5-13 / charter Class
// A, the #935 shape): Number-normalized + finite-and-positive, else loud
// console.error + null. The host refuses honestly (popup, ZERO writes — a
// missing/corrupt die is NOT a feature row). Never a fabricated flat d6.
// Finiteness, not typeof. File-local resolver per the fleet idiom; extracted
// to stay at the complexity ratchet.
function resolveAgileStrikeDie(rawMetadataDie, playerStats) {
    const die = Number(rawMetadataDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[agileStrikeHandler] Refusing Agile Strikes — action metadata carries no valid bardicDie:', playerStats.name, rawMetadataDie);
        return null;
    }
    return die;
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const auto = action.automation || action;
    const bardicDie = resolveAgileStrikeDie(auto.bardicDie, playerStats);
    if (bardicDie === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: the Bardic Inspiration die is missing or corrupt — the strike could not be made. Nothing changed.`,
                automation: auto,
            },
        };
    }
    const dieStr = `1d${bardicDie}`;

    const cs = await getCombatContext(campaignName);
    if (!cs) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No combat context available.',
                automation: auto,
            },
        };
    }

    const target = getTargetFromAttacker(cs, playerStats.name);
    const targetName = target?.name || null;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No target selected for Agile Strikes. Select an enemy target and try again.',
                automation: auto,
            },
        };
    }

    const dexMod = resolveAbilityBonus(playerStats, 'Dexterity');
    const prof = playerStats.proficiency || 0;
    const hitBonus = dexMod + prof;

    const d20 = rollD20();
    const total = d20 + hitBonus;
    // fixpass⚠#310 (PP39 tri-state + PP48 legal-0): the `|| 15` variant default
    // FABRICATED an AC of 15 — not a rules default for any creature — and
    // swallowed a legal ac: 0. Player rows carry no ac on the combat summary
    // (the character record is the player-AC source — targetAcComputation.js);
    // a nullish AC makes the verdict null (the damage gate below is null-exact),
    // never a fabricated one.
    const targetAc = target.ac ?? null;
    const hit = targetAc != null ? total >= targetAc : null;
    // fixpass⚠#310 (PP75): the display shows exactly what the verdict used —
    // a nullish AC renders the repo's null face ('—').
    const acLabel = targetAc != null ? targetAc : '—';

    const damageRoll = rollExpression(dieStr);
    const damageTotal = (damageRoll?.total || 0) + dexMod;

    if (hit) {
        const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
        applyDamageToTarget(cs, targetName, damageTotal, ['Bludgeoning'], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerStats.name });
    }

    const { hitText, damageText } = resolveAttackText(hit, damageTotal);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} used ${action.name} on ${targetName}: d20(${d20}) + ${hitBonus} = ${total} vs AC ${acLabel} → ${hitText}. BI die (${dieStr}) + ${dexMod} = ${damageTotal}.${damageText}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[agileStrikeHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${playerStats.name} made an Unarmed Strike against ${targetName}: d20(${d20}) + ${hitBonus} = ${total} vs AC ${acLabel} → ${hitText}. BI die (${dieStr}) + ${dexMod} = ${damageTotal}.${damageText}`,
            automation: auto,
        },
    };
}
