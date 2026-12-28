import { loadSpellData } from '../../../ui/dataLoader.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveSpellDamageAtLevel } from '../../../rules/core/spellDamageUtils.js';
import { createSaveListener } from '../../common/savePrompt.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { endPsychicVeil } from '../../../rules/features/psychicVeilService.js';
import { resolveAppliedDamage } from '../../../../hooks/combat/handlers/damageHandlerUtils.js';
import { isActionCastingTime } from './warMagicSpellHandler.js';

// CLA-381: once-per-turn latch (CLA-342/CLA-371 family) — stamped at the
// confirm trigger, cleared at round-wrap beside _Slow_Fall_usedRound in
// initiative.jsx + navigationHandlers.js.
const USED_ROUND_KEY = '_War_Magic_usedRound';

function getKnownSpellNames(playerStats) {
    return (playerStats.spells || [])
        .map(s => (typeof s === 'string' ? s : s?.name))
        .filter(Boolean);
}

function refusal(action, playerName, campaignName, reason, token) {
    // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
    // the hand-rolled war_magic_refused row (name: not abilityName:, no machine
    // reason, no 'Nothing spent.') is replaced by the fleet logFeatureRefusal row
    // — popups stay byte-identical; every gate sits BEFORE the once-per-turn latch.
    // The popup clause doubles as the fleet `why` (countercharm refusalMessage
    // precedent); `token` is the machine reason.
    logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: token, why: reason });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} — ${reason}`,
            automation: action.automation,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const spellListKey = auto.spellList || 'wizard_cantrips';
    const playerName = playerStats.name;

    // CLA-381: once-per-turn gate at the row click — refuse before the chooser
    // opens when the attack replacement is already spent this round.
    const currentRound = (await getCombatContext(campaignName))?.round || 1;
    const usedRound = getRuntimeValue(playerName, USED_ROUND_KEY, campaignName)?.round;
    if (usedRound === currentRound) {
        return refusal(action, playerName, campaignName, 'Once per turn — attack already replaced with a cantrip this turn.', 'already_used_this_turn');
    }

    const allSpells = await loadSpellData(playerStats);
    const knownNames = getKnownSpellNames(playerStats);
    // casting_time gate mirrors warMagicSpellHandler.isActionCastingTime
    // (both-edition law): War Magic replaces an ATTACK with a cantrip, so
    // only action-casting cantrips qualify ('1 action', 'Action');
    // bonus-action/reaction tokens never pass. No casting_time on a row is
    // malformed data: excluded and logged loudly (no silent fallback).
    const cantrips = (allSpells || []).filter(s => {
        if (!(s.level === 0 && knownNames.includes(s.name))) return false;
        if (!s.casting_time) {
            console.error(`[warMagicCantripHandler] Cantrip "${s.name}" has no casting_time — excluded from War Magic options (cannot verify it is cast with the Action the feature replaces).`);
            return false;
        }
        return isActionCastingTime(s.casting_time);
    });
    if (!cantrips.length) {
        return refusal(action, playerName, campaignName, 'No known Wizard cantrips available.', 'no_spells_available');
    }

    const optionNames = cantrips.map(s => s.name);
    const optionDetails = {};
    for (const s of cantrips) {
        optionDetails[s.name] = {
            name: s.name,
            level: s.level,
            casting_time: s.casting_time,
            range: s.range || '',
            description: s.description || '',
            damage: s.damage || null,
        };
    }

    return {
        type: 'modal',
        modalName: 'warMagicCantrip',
        payload: {
            action,
            playerStats,
            campaignName,
            options: optionNames,
            optionDetails,
            spellListKey,
        },
    };
}

async function resolveSaveOutcome({ campaignName, action, playerStats, playerName, targetName, spell, formula }) {
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 0)` tail FABRICATED the War Magic cantrip's save
    // DC on a corrupt row (the builder caches spellAbilities.saveDc for EVERY
    // spellcaster — absence is corrupt-only; the tail dropped the
    // spellcasting-ability modifier). Validate-first — BEFORE the
    // endPsychicVeil write below — loud refusal, never a fabricated DC.
    const saveDc = playerStats.spellAbilities?.saveDc;
    if (!saveDc) {
        console.error('[warMagicCantrip] playerStats.spellAbilities.saveDc is missing — refusing the save with zero writes (corrupt character row):', playerName);
        throw new Error('spell save DC is required for war magic cantrip saves');
    }
    // S319 — Psychic Veil's forced-save ender (2024 PHB Soulknife 13): "This
    // invisibility ends early immediately after you deal damage to a creature or
    // you force a creature to make a saving throw." resolveSaveOutcome IS this
    // lane's save-dispatch seam: resolveCantripRollOutcome only reaches it when
    // the cantrip carries a dc (`spell.dc?.dc_type` gate — non-save cantrips
    // route to resolveSpellAttackOutcome and never land here), so this ender is
    // SAVE-gated, never cast-gated (the save-gating proof). The ACT of forcing
    // the throw ends the veil; the save outcome is irrelevant (S316's
    // rider-seam precedent, attackRiderHandler.js:911 — the same law S317
    // wired at the generic cast lane's handleSavePath). endPsychicVeil is keyed
    // on the veil's OWN buff row and is inert (zero writes/logs) for a caster
    // who is not veiled; the Invisibility-SPELL ender at the damage seam
    // (endInvisibilityOnHostileAction) is the wrong family for the veil —
    // correct for the spell — and stays untouched.
    endPsychicVeil(playerName, campaignName, 'target forced a creature to make a saving throw');
    const { promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerName,
        saveType: spell.dc.dc_type,
        saveDc,
        sourceName: `${action.name} — ${spell.name}`,
    });
    let spellDamage = 0;
    let spellRolls = [];
    let outcomeLine = '';
    try {
        const saveResult = await promise;
        const success = saveResult?.success ?? false;
        if (!success) {
            const result = rollExpression(formula);
            spellRolls = result?.rolls || [];
            spellDamage = result?.total || 0;
            if (spell.dc.dc_success === 'half') {
                spellDamage = Math.floor(spellDamage / 2);
            }
        }
        outcomeLine = success ? `${targetName} saved — no damage.` : `${targetName} failed the save.`;
    } catch {
        outcomeLine = 'Save prompt dismissed.';
    }
    return { spellDamage, spellRolls, outcomeLine };
}

async function resolveSpellAttackOutcome({ campaignName, playerStats, playerName, targetName, targetAc, spell, formula, spellDamageType }) {
    const toHit = playerStats.spellAbilities?.toHit ?? 0;
    const d20 = rollD20();
    const totalAttack = d20 + toHit;
    // fixpass⚠#310 (PP39 tri-state): a nullish AC makes the verdict null — the
    // damage gate below is null-exact (no damage rolls on an unconfirmed hit).
    // A natural 1 stays a definitive MISS (rules auto-miss, AC-independent).
    const hit = d20 === 1 ? false : (targetAc != null ? totalAttack >= targetAc : null);
    let spellDamage = 0;
    let spellRolls = [];
    if (hit) {
        const result = rollExpression(formula);
        spellRolls = result?.rolls || [];
        spellDamage = result?.total || 0;
    }
    addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'attack',
        name: `${spell.name} (${targetName})`,
        rolls: [d20],
        total: totalAttack,
        bonus: toHit,
        isNatural20: d20 === 20,
        isNatural1: d20 === 1,
        targetName,
        targetAc,
        damageType: spellDamageType,
        hit,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[warMagicCantripHandler:attack-roll-log-error]", e); });
    // fixpass⚠#310 (PP75): the line shows exactly what the verdict used — a
    // null verdict (AC unknown) renders the repo's null faces ('—' + 'N/A';
    // autoRerollHandler/shadowyDodgeHandler/gloriousDefenseHandler idiom),
    // never a fabricated AC or a MISS claim.
    const outcomeLine = `${d20} + ${toHit} = ${totalAttack} vs AC ${targetAc != null ? targetAc : '—'} — ${hit == null ? 'N/A' : hit ? 'HIT' : 'MISS'}.`;
    return { spellDamage, spellRolls, outcomeLine };
}

async function applyCantripDamage({ cs, campaignName, playerName, targetName, spellDamage, spellRolls, spellDamageType, formula, characters, selectedSpellName }) {
    if (spellDamage <= 0) return spellDamage;
    const applyResult = await applyDamageToTarget(cs, targetName, spellDamage, [spellDamageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
    // fixpass#660 (??-raw face — the #628/#646/#652 family law): the old
    // `applyResult?.finalDamage ?? spellDamage` claimed the RAW rolled total on
    // an engine REFUSAL (null applyResult) or an INTERCEPTED row (finalDamage
    // absent — damageDealt carries the applied amount), fabricating the damage
    // log row, the invisibility break, and the popup 'Dealt N damage' claim.
    // Honest read: resolveAppliedDamage — null on refusal (loud engine
    // contract), damageDealt on intercept, the applied number otherwise; the
    // `> 0` gate below claims nothing on a refusal (null > 0 is false).
    const finalDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);
    if (finalDamage > 0) {
        endInvisibilityOnHostileAction(playerName, campaignName);
        addEntry(campaignName, {
            type: 'roll',
            characterName: playerName,
            rollType: 'damage',
            name: `${selectedSpellName} (${targetName})`,
            formula,
            rolls: spellRolls,
            total: finalDamage,
            damageType: spellDamageType,
            targetName,
            finalDamage,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[warMagicCantripHandler:damage-log-error]", e); });
    }
    return finalDamage;
}

async function resolveCantripRollOutcome(ctx) {
    const { spell, formula } = ctx;
    if (!spell.damage || !formula) return { spellDamage: 0, spellRolls: [], outcomeLine: '' };

    const outcome = spell.dc?.dc_type
        // Save-for-half cantrip: target rolls the save.
        ? await resolveSaveOutcome({ campaignName: ctx.campaignName, action: ctx.action, playerStats: ctx.playerStats, playerName: ctx.playerName, targetName: ctx.targetName, spell, formula })
        // Spell attack roll against the target's AC.
        : await resolveSpellAttackOutcome({ campaignName: ctx.campaignName, playerStats: ctx.playerStats, playerName: ctx.playerName, targetName: ctx.targetName, targetAc: ctx.targetAc, spell, formula, spellDamageType: ctx.spellDamageType });

    const spellDamage = await applyCantripDamage({
        cs: ctx.cs, campaignName: ctx.campaignName, playerName: ctx.playerName, targetName: ctx.targetName,
        spellDamage: outcome.spellDamage, spellRolls: outcome.spellRolls, spellDamageType: ctx.spellDamageType,
        formula, characters: ctx.characters, selectedSpellName: ctx.selectedSpellName,
    });
    return { spellDamage, spellRolls: outcome.spellRolls, outcomeLine: outcome.outcomeLine };
}

// CLA-381: mirrors warMagicSpellHandler.confirmWarMagicSpell minus the spell
// slot payment — arms the card target, range-checks, rolls the cantrip
// (spell attack or save), applies damage (lastAttack + hp_change via
// applyDamageToTarget), and latches once per turn.
function resolveCantripCardTarget(cs, playerName) {
    // Target: the creature set on the caster's initiative card.
    if (!cs) return null;
    const target = getTargetFromAttacker(cs, playerName);
    return target && target.name ? target.name : null;
}

function resolveCantripDamageContext(cs, spell, playerStats, targetName, campaignName) {
    const spellDamageType = (spell.damage && spell.damage.damage_type) || 'Force';
    const formula = resolveSpellDamageAtLevel(spell, playerStats.level || 1);
    const creatures = cs && cs.creatures ? cs.creatures : [];
    const targetCreature = creatures.find(c => c.name === targetName);
    // fixpass⚠#310 (PP39 tri-state + PP48 legal-0): the `|| 10` FABRICATED an
    // AC of 10 — not a rules default for any creature — and swallowed a legal
    // ac: 0. Player rows carry no ac on the combat summary (the character
    // record is the player-AC source — targetAcComputation.js), so the nullish
    // face is reachable when a card arms an ally; resolveSpellAttackOutcome's
    // verdict tri-states on it.
    const targetAc = targetCreature?.ac ?? null;
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    return { spellDamageType, formula, targetAc, characters };
}

function buildCantripDamageLine(spellDamage, spellDamageType, spell) {
    if (spellDamage > 0) return ` Dealt <b>${spellDamage}</b> ${spellDamageType} damage.`;
    return spell.damage ? ' No damage dealt.' : '';
}

export async function confirmWarMagicCantrip(action, playerStats, campaignName, selectedSpellName) {
    if (!selectedSpellName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No cantrip selected.',
            },
        };
    }

    const playerName = playerStats.name;

    const allSpells = await loadSpellData(playerStats);
    const spell = (allSpells || []).find(s => s.name === selectedSpellName && s.level === 0);
    if (!spell) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Cantrip "${selectedSpellName}" not found.`,
            },
        };
    }

    // Known-cantrip gate (defense-in-depth alongside the chooser filter).
    if (!getKnownSpellNames(playerStats).includes(selectedSpellName)) {
        return refusal(action, playerName, campaignName, `${selectedSpellName} is not a cantrip you have prepared.`, 'not_a_prepared_cantrip');
    }

    // casting_time law gate mirrors the chooser filter (defense-in-depth):
    // War Magic replaces the Attack action, so a non-action cantrip is an
    // illegal choice — refuse BEFORE latching the once-per-turn use.
    if (!isActionCastingTime(spell.casting_time ?? '')) {
        return refusal(action, playerName, campaignName, `${selectedSpellName} casts as ${spell.casting_time || 'unknown casting time'} — War Magic replaces the Attack action, so only action-casting cantrips qualify.`, 'non_action_casting_time');
    }

    const currentRound = (await getCombatContext(campaignName))?.round || 1;
    const usedRound = getRuntimeValue(playerName, USED_ROUND_KEY, campaignName)?.round;
    if (usedRound === currentRound) {
        return refusal(action, playerName, campaignName, 'Once per turn — attack already replaced with a cantrip this turn.', 'already_used_this_turn');
    }

    const cs = getCombatSummary(campaignName);
    const targetName = resolveCantripCardTarget(cs, playerName);
    if (!targetName) {
        return refusal(action, playerName, campaignName, 'requires a target — set the Target dropdown on your initiative card first.', 'no_armed_target');
    }

    const inRange = await isWithinRange(playerName, targetName, rangeToFeet(spell.range));
    if (!inRange) {
        return refusal(action, playerName, campaignName, `${targetName} is out of range for ${selectedSpellName} (${spell.range}).`, 'out_of_range');
    }

    // CLA-371 lesson: serialize the latch — awaited stamp at the TRIGGER,
    // before resolution, so a second same-round click reads the stamped round.
    // W11(a): canonical markOncePerTurn writer ({ round, activeCreature }).
    await markOncePerTurn(action.name, USED_ROUND_KEY, playerStats, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${action.name}: Replaced attack with cantrip "${selectedSpellName}"`,
    }).catch((e) => { console.error("[warMagicCantripHandler:log-error]", e); });

    const { spellDamageType, formula, targetAc, characters } = resolveCantripDamageContext(cs, spell, playerStats, targetName, campaignName);

    const { spellDamage, outcomeLine } = await resolveCantripRollOutcome({
        cs, campaignName, action, playerStats, playerName, targetName, targetAc, spell, formula, spellDamageType, characters, selectedSpellName,
    });

    const damageLine = buildCantripDamageLine(spellDamage, spellDamageType, spell);
    const popupDescription =
        `<b>${action.name}</b>: Cast <b>${selectedSpellName}</b> at <b>${targetName}</b>. ` +
        outcomeLine +
        damageLine +
        '<br/>No spell slot consumed (cantrip).';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: 'war_magic_cantrip',
            description: popupDescription,
            automation: action.automation,
        },
    };
}
