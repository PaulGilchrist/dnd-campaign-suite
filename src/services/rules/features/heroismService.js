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

// §45-hoist → S66/#1119 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// applyHeroism runs AFTER the gated confirm lane pays the slot (useConfirmableFlow
// createConfirmHandler → prepareSpellCast BEFORE applyFn), so the W13=A refusal
// row (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is TRUE
// only BEFORE a spend) would be a FALSE claim here. Loud console.error + honest
// popup carrying NO spend claim + ZERO writes (no buff row, no per-turn queue,
// no clock, no log) — the #1153 post-spend reference shape. Shared by handle()
// (the picker lane) + applyHeroism() (the post-spend confirm lane); both call
// sites take the console-only shape (one row class → one shape).
function refuseMissingHeroismDuration(action) {
    console.error('[heroismService] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name || HEROISM_BUFF_NAME,
            description: `${HEROISM_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Heroism rows (BOTH rulesets) author range 'Touch'
// top-level, and every dispatch lane threads the sheet row (action.spell.range),
// so a row without one is corrupt: the retired `spell.range || 'Touch'` tail
// silently fabricated the range onto the picker popup. Owner adjudication
// lineage (#1092 S16, 2026-12-22): the row is the sole author — the handler
// must never author ANY range (a book-true default is still a fabrication; the
// corrupt-only face refuses).
function resolveHeroismRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1092 refuseMissingDeathWardRange twin (PRE-SPEND W13=A shape — true here:
// the picker lane pays after handle()). S64 note (fixpass#1175): this comment
// once called refuseMissingHeroismDuration "this file's ... wiring" — #1157
// re-shaped that guard to the POST-SPEND doctrine (console-only, NO W13=A row,
// "— zero writes." popup tail; the confirm lane pays the slot before applyFn),
// so the two are no longer the same wiring. Returns the refusal popup for the
// caller. (applyHeroism does NOT consume range — the buff row carries no range
// field — so the range face lives on handle()/the picker only.)
function refuseMissingHeroismRange(heroismAction, playerStats, campaignName) {
    console.error('[heroismService] Spell row carries no range — refusing the cast with zero writes (never fabricate):', heroismAction.spell);
    logFeatureRefusal(campaignName, {
        featureName: HEROISM_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: heroismAction.name || HEROISM_BUFF_NAME,
            description: `${HEROISM_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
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
    if (!duration) return refuseMissingHeroismDuration(heroismAction);

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveHeroismRange(spell);
    if (!range) return refuseMissingHeroismRange(heroismAction, playerStats, campaignName);

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];
    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'heroism_target_selection',
            name: heroismAction.name || 'Heroism',
            creatureTargets,
            range,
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

// Class A #1131 (S46): the validated temp-HP expression (null =
// corrupt/missing — resolveHeroismTempHpAmount refuses, never fabricates the
// grant). Shape twin of resolveHeroismDuration above (non-empty authored
// string); the disk rows' authorship + the fabrication census live on
// resolveHeroismTempHpAmount.
function resolveHeroismTempHpExpression(spell) {
    const tempHpExpression = spell?.automation?.tempHpExpression;
    return typeof tempHpExpression === 'string' && tempHpExpression.trim() !== '' ? tempHpExpression : null;
}

// §45-hoist: the missing-tempHpExpression refusal — the console-only data-hole
// family shape (B3-1/A5: a corrupt row is a developer/data issue —
// refusalLog.js:7-8 keeps data-hole guards off the W13=A rows; applyHeroism
// runs POST-SPEND on the gated confirm lane — useConfirmableFlow
// createConfirmHandler consumes the slot via prepareSpellCast BEFORE applyFn —
// where "Nothing spent." would be a false claim). Returns null — the caller
// refuses with zero writes (no buff row, no per-turn queue, no clock, no log).
function refuseMissingHeroismTempHpExpression(heroismAction) {
    console.error(`[heroismService] Spell row carries no tempHpExpression — refusing the cast with zero writes (never fabricate the temp-HP grant):`, heroismAction.spell);
    return null;
}

function resolveHeroismTempHpAmount(spell, playerStats) {
    // Class A #1131 (S46 — the #1082 duration-guard twin on the tempHpExpression
    // face): validate-first — null = corrupt/missing expression (the caller
    // refuses loudly, never fabricates the grant). The disk Heroism rows (BOTH
    // rulesets) author tempHpExpression 'spellcasting_ability_modifier' on the
    // heroism automation, so a row without one is corrupt-only: the retired
    // `|| 'spellcasting_ability_modifier'` tail FABRICATED the temp-HP grant
    // onto the buff row + the per-turn heroism_temp_hp queue + the cast log (a
    // book-true default is still a fabrication — the Death Ward lesson).
    const tempHpExpression = resolveHeroismTempHpExpression(spell);
    if (!tempHpExpression) return null;
    const spellcastingAbilityMod = playerStats.spellAbilities?.modifier || 0;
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
    if (!duration) return refuseMissingHeroismDuration(heroismAction);

    // Class A #1131 (S46): validate-first — the fabricated temp-HP grant never
    // launders onto the buff row / per-turn heroism_temp_hp queue / cast log
    // (ZERO writes on refusal; `== null` — a legal 0 amount flows through).
    const tempHpAmount = resolveHeroismTempHpAmount(spell, playerStats);
    if (tempHpAmount == null) return refuseMissingHeroismTempHpExpression(heroismAction);

    const combatSummary = getCombatSummary(campaignName);
    // Class A (gated item 2 — spell/concentration DC formula family): the
    // retired `|| (8 + (proficiency || 0))` tail FABRICATED Heroism's
    // concentration DC on a corrupt row (the builder caches
    // spellAbilities.saveDc for EVERY spellcaster — absence is corrupt-only;
    // the book defines the concentration DC as the spell's save DC = 8 + PB +
    // spellcasting-ability mod — the tail dropped the ability modifier AND
    // fabricated the PB). Validate-first: loud refusal with ZERO writes (the
    // #1131 idiom above) — never a fabricated DC.
    const dc = playerStats.spellAbilities?.saveDc;
    if (!dc) {
        console.error('[heroismService] playerStats.spellAbilities.saveDc is missing — refusing the cast with zero writes (never fabricate a concentration DC, corrupt character row):', casterName);
        return null;
    }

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
