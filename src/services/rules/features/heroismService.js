import { setRuntimeValue, getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../effects/expirations.js';
import { addEntry } from '../../../services/ui/logService.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { addConcentration } from '../../../services/combat/concentration/concentrationService.js';
import { clauseDurationClock } from '../effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'
import { logFeatureRefusal } from '../../automation/common/refusalLog.js';

const HEROISM_BUFF_NAME = 'Heroism';

// Class A #1082 (the #1078 duration sibling — shieldOfFaithHandler
// resolveShieldOfFaithDuration / refuseMissingShieldOfFaithDuration idiom,
// VERBATIM shape): the validated duration face (null = corrupt/missing — the
// caller refuses loudly, never fabricates). The disk Heroism rows (BOTH
// rulesets) author 'Concentration, up to 1 minute' on the heroism automation,
// and every dispatch lane threads the sheet row (spell.automation.duration), so
// a row without one is corrupt: the retired `spell.automation?.duration ||
// 'Concentration, up to 1 minute'` tails silently fabricated the duration into
// the picker popup AND (via the CharSheet modal lane) the buff row + the
// {10,'combat'} backstop clock.
function resolveHeroismDuration(spell) {
    const duration = spell?.automation?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist: the missing-duration refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1062 idiom
// (refuseMissingAidDuration twin). Returns the refusal popup for the caller.
function refuseMissingHeroismDuration(action, playerStats, campaignName) {
    console.error('[heroismService] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action);
    logFeatureRefusal(campaignName, {
        featureName: HEROISM_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name || HEROISM_BUFF_NAME,
            description: `${HEROISM_BUFF_NAME} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

export function handle(heroismAction, playerStats, campaignName, _mapName) {
    const spell = heroismAction.spell || {};

    // Class A #1082: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), so the fabricated duration
    // never launders onto the picker popup the modal lane re-threads (the
    // #1078 idiom).
    const duration = resolveHeroismDuration(spell);
    if (!duration) return refuseMissingHeroismDuration(heroismAction, playerStats, campaignName);

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];
    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'heroism_target_selection',
            name: heroismAction.name || 'Heroism',
            creatureTargets,
            range: spell.range || 'Touch',
            duration,
        },
    };
}

function isHeroismTe(te) {
    return te.effect === 'heroism' && te.source === HEROISM_BUFF_NAME;
}

// #1373(c) fix: dedup and merge against the TARGET's stored turnStartEffects,
// never the caster's passed playerStats (pre-fix the caster-local array was
// written onto the target key, clobbering the target's own entries).
function addHeroismTurnStartEffect(targetName, tempHpAmount, campaignName) {
    const storedEffects = getRuntimeValue(targetName, 'turnStartEffects', campaignName) || [];
    const turnStartEffects = Array.isArray(storedEffects) ? storedEffects : [];
    if (turnStartEffects.some(e => e.type === 'heroism_temp_hp')) return;
    setRuntimeValue(targetName, 'turnStartEffects', [...turnStartEffects, {
        type: 'heroism_temp_hp',
        name: HEROISM_BUFF_NAME,
        tempHpAmount: tempHpAmount,
    }], campaignName);
}

// #1373(a) fix (fix#27 accumulate pattern): ONE merged write — the fresh te
// is appended to the FILTERED base, so a re-cast can never resurrect the
// stale te onto the store. #1373(b): the filter is scoped to this
// target+source (fix#93). Owner ruling #21 (2026-12-20): the
// wisdom_save_advantage companion te is RETIRED — neither edition's Heroism
// grants a save advantage (temp HP + Frightened immunity only; the app's own
// spells.json rows agree), so only the 'heroism' marker te is stamped.
function syncHeroismTargetEffects(targetName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? storedEffects : [];
    const filteredEffects = effects.filter(te => !(isHeroismTe(te) && te.target === targetName));
    writeTargetEffectsBucket([
        ...filteredEffects,
        {
            target: targetName,
            effect: 'heroism',
            source: HEROISM_BUFF_NAME,
            duration: 'concentration',
        },
    ], campaignName);
}

async function applyHeroismToTarget({ targetName, campaignName, casterName, duration, tempHpAmount, combatSummary, dc }) {
    const storedBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const buffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    const existingHeroismIndex = buffs.findIndex(b => b.name === HEROISM_BUFF_NAME);
    if (existingHeroismIndex >= 0) {
        buffs.splice(existingHeroismIndex, 1);
    }

    buffs.push({
        name: HEROISM_BUFF_NAME,
        effect: 'heroism',
        duration,
        sourceCharacter: casterName,
        tempHpAmount: tempHpAmount,
        conditionImmunity: ['Frightened'],
    });
    setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);

    addHeroismTurnStartEffect(targetName, tempHpAmount, campaignName);
    syncHeroismTargetEffects(targetName, campaignName);

    // G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): the
    // authored `duration` threaded to this lane (5e 'Up to 1 minute' / 2024
    // 'Concentration, up to 1 minute', concentration:true) is PARSED by the
    // canonical law parser at 1 round = 6 seconds ⇒ {rounds:10, until:'combat'}.
    // BACKSTOP ONLY — CONCENTRATION remains the primary ender
    // (clearPendingExpirations, concentrationService.js:289, untouched); when it
    // breaks the temp-HP buff reverts via remove_heroism_buff; first seam wins.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'remove_heroism_buff', buffName: HEROISM_BUFF_NAME },
    ], campaignName, ...clauseDurationClock(duration) });

    if (combatSummary) {
        addConcentration(combatSummary, casterName, 'Heroism', dc, targetName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: HEROISM_BUFF_NAME,
        description: `${casterName} cast ${HEROISM_BUFF_NAME} on ${targetName}. Target is immune to Frightened and gains ${tempHpAmount} temp HP per turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[heroism] Error logging:", e); });
}

function hasValidHeroismTargets(targetNames) {
    return Array.isArray(targetNames) && targetNames.length > 0;
}

function resolveHeroismTempHpAmount(spell, playerStats) {
    const spellcastingAbilityMod = playerStats.spellAbilities?.modifier || 0;
    const tempHpExpression = spell.automation?.tempHpExpression || 'spellcasting_ability_modifier';
    return tempHpExpression === 'spellcasting_ability_modifier' ? spellcastingAbilityMod : 0;
}

function heroismPopupDescription(targetNames, casterName, tempHpAmount) {
    if (targetNames.length === 1) {
        return `${targetNames[0]} gained Heroism from ${casterName}'s cast: immune to Frightened, ${tempHpAmount} temp HP at start of each turn.`;
    }
    return `${targetNames.length} targets gained Heroism: ${targetNames.join(', ')}.`;
}

export async function applyHeroism(heroismAction, playerStats, campaignName, _mapName, targetNames) {
    if (!hasValidHeroismTargets(targetNames)) {
        return null;
    }

    const spell = heroismAction.spell || {};
    const casterName = playerStats.name;

    // Class A #1082: validate-first — the fabricated duration never launders
    // into the buff row / {10,'combat'} backstop clock (the #1078 idiom; the
    // disk rows author the duration, so this face only ever fired on corrupt
    // rows). ZERO writes on refusal (no buff row, no clock, no log cast row).
    const duration = resolveHeroismDuration(spell);
    if (!duration) return refuseMissingHeroismDuration(heroismAction, playerStats, campaignName);

    const tempHpAmount = resolveHeroismTempHpAmount(spell, playerStats);

    const combatSummary = getCombatSummary(campaignName);
    const dc = playerStats.spellAbilities?.saveDc || (8 + (playerStats.proficiency || 0));

    for (const targetName of targetNames) {
        await applyHeroismToTarget({ targetName, campaignName, casterName, duration, tempHpAmount, combatSummary, dc });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: heroismAction.name || 'Heroism',
            description: heroismPopupDescription(targetNames, casterName, tempHpAmount),
            automation: heroismAction.automation || {},
        },
    };
}

export function removeHeroismBuff(targetName, campaignName) {
    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const filtered = activeBuffs.filter(b => b.name !== HEROISM_BUFF_NAME);
    if (filtered.length !== activeBuffs.length) {
        setRuntimeValue(targetName, 'activeBuffs', filtered, campaignName);
    }

    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? storedEffects : [];
    // #1373(b) fix: the filter strips the Heroism te row. NOT target-scoped by
    // design: the concentration-break caller (concentrationService.js:410)
    // passes the CASTER's name — one break ends Heroism on every sustained
    // target. (The former wisdom_save_advantage companion key is RETIRED —
    // owner ruling #21, 2026-12-20: neither edition's Heroism grants a save
    // advantage; the key's stamp, census handler and registry entry are gone.)
    const filteredEffects = effects.filter(te => !isHeroismTe(te));
    if (filteredEffects.length !== effects.length) {
        writeTargetEffectsBucket(filteredEffects, campaignName);
    }
}

export function isHeroismActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === HEROISM_BUFF_NAME && b.effect === 'heroism');
}
