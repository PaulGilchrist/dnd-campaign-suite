import * as concentrationRules from './concentrationRules.js'
import { computeAuraBonus } from '../auras/auraOfProtection.js'
import { getCreatureSaveBonus } from '../conditions/conditionSaveService.js'
import { getRuntimeValue, setRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js'
import { hasStarryDragonConstellation } from '../starryFormConstellation.js'
import storage from '../../../services/ui/storage.js'
import { getCombatSummary } from '../../encounters/combatData.js'
import { clearExpirationEffects } from '../../rules/effects/expirations.js'
import utils from '../../ui/utils.js'
import { logConditionEvent } from '../../encounters/combatLoggingService.js'
import { addEntry } from '../../ui/logService.js'
import { clearFleshToStonePrompt } from '../conditions/savePromptService.js'
import { removeHeroismBuff } from '../../rules/features/heroismService.js'
import { removeSummonedCreatures } from '../summons/summonedCreatureService.js'
import { revertTruePolymorph } from '../../automation/handlers/spells/truePolymorphService.js'
import { writeTargetEffectsBucket } from '../conditions/targetEffectsBucket.js'

async function rollConcentrationSave({ creature, concentration, characters, campaignNpcs, campaignName, mapName, getName, disadvantage = false, advantage = false }) {
    const saveBonus = await getCreatureSaveBonus(creature, 'con', characters, campaignNpcs, getName)
    const aura = await computeAuraBonus({ targetName: creature.name, characters, campaignName, activeMapName: mapName, allCreatures: getCombatSummary(campaignName)?.creatures })
    const auraBonus = aura.bonus
    const effectiveSaveBonus = saveBonus + auraBonus
    const dragonConstellationActive = hasStarryDragonConstellation(creature, characters)
    const { roll: r1, success, rawRolls } = concentrationRules.rollConcentrationSave(effectiveSaveBonus, concentration.dc, dragonConstellationActive, disadvantage, advantage)
    const bonusDetail = auraBonus > 0 ? `(+${auraBonus} aura${aura.sourceName ? ' from ' + aura.sourceName : ''})` : undefined
    const displayRolls = !disadvantage && Array.isArray(rawRolls) && rawRolls.length > 0 ? rawRolls : [r1]
    return { roll: r1, success, bonus: effectiveSaveBonus, bonusDetail, starryDragonFloor: dragonConstellationActive, displayRolls }
}

function breakConcentration(combatSummary, creatureName) {
    const creature = combatSummary.creatures.find(c => c.name === creatureName)
    if (!creature || !creature.concentration) return null
    const spell = creature.concentration.spell
    creature.concentration = concentrationRules.breakConcentration(creature.concentration)
    return spell
}

function clearAllConcentrations(campaignName, restingCreatureName) {
    const cs = getCombatSummary(campaignName);
    const creatures = cs?.creatures || [];
    let changed = false;
    for (const creature of creatures) {
        if (creature.name === restingCreatureName && creature.concentration) {
            const spellName = creature.concentration.spell;
            creature.concentration = null;
            changed = true;
            cleanupConcentrationEffects(creature.name, spellName, campaignName);
        }
    }
    if (changed && cs) {
        storage.set('combatSummary', cs, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    // Also clear concentration-duration targetEffects from the resting creature
    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const filteredEffects = allTargetEffects.filter(te => !(te.source === restingCreatureName && te.duration === 'concentration'));
    if (filteredEffects.length !== allTargetEffects.length) {
        writeTargetEffectsBucket(filteredEffects, campaignName, true);
    }
}

// SP-014: some producers stamp the caster on te.caster instead of te.source
// (beaconOfHopeHandler.js:103-110) — match either channel.
function removeTargetEffectsByEffect(effectKey, source, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const filtered = storedEffects.filter(te => !(te.effect === effectKey && (te.source === source || te.caster === source)));
    if (filtered.length !== storedEffects.length) {
        writeTargetEffectsBucket(filtered, campaignName, true);
    }
}

function clearRayOfEnfeeblementEffects(campaignName, casterName) {
    removeTargetEffectsByEffect('ray_of_enfeeble_debuff', casterName, campaignName);
}

// CLA-107: hex tes stamp duration:'hex_duration' so the generic
// duration==='concentration' sweep misses them — purge both hex keys by
// caster explicitly on every concentration-break lane (CLA-005/SP-035 purge
// precedent, clearRayOfEnfeeblementEffects byte-shape). Removal is logged;
// zero matching tes = zero write, zero log.
function clearHexEffects(campaignName, casterName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || []
    const cleared = storedEffects.filter(te =>
        ['hex_ability_check_disadvantage', 'hex_save_disadvantage'].includes(te.effect) && te.source === casterName)
    if (cleared.length === 0) return
    writeTargetEffectsBucket(storedEffects.filter(te => !cleared.includes(te)), campaignName, true)
    const targets = [...new Set(cleared.map(te => te.target))]
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'hex_effects_cleared',
        characterName: casterName,
        description: `Hex ends (concentration lost) — check/save disadvantage cleared on ${targets.join(', ')}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[concentrationService:hex-cleared]', e); })
}

function addConcentration(combatSummary, creatureName, spellName, dc, target = null) {
    const creature = combatSummary.creatures.find(c => c.name === creatureName)
    if (!creature) return
    creature.concentration = {
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        spell: spellName.trim(),
        dc,
        target,
    }
}

function buildConcentrationPopup({ roll, bonus, bonusDetail, spellName, dc, success, starryDragonFloor, displayRolls }) {
    return {
        type: 'd20',
        rollType: 'condition-save',
        name: 'Concentration',
        rolls: displayRolls || [roll],
        bonus,
        bonusDetail,
        targetName: null,
        targetAc: null,
        hit: undefined,
        condition: spellName,
        dc,
        success,
        ...(starryDragonFloor ? { starryDragonFloor } : {}),
    }
}

const INVISIBILITY_FLAG_PREFIXES = ['_activeInvisibility_', '_activeGreaterInvisibility_'];

// Spell-specific per-creature runtime value cleanups, keyed by spell name.
const SPELL_RUNTIME_CLEANERS = {
    'Resistance': (creature, campaignName) => {
        if (getRuntimeValue(creature.name, 'resistanceChosenDamageType', campaignName)) {
            setRuntimeValue(creature.name, 'resistanceChosenDamageType', null, campaignName);
            setRuntimeValue(creature.name, 'resistanceUsedThisTurn', false, campaignName);
        }
    },
    'Protection from Energy': (creature, campaignName) => {
        if (getRuntimeValue(creature.name, 'protectionFromEnergyDamageType', campaignName)) {
            setRuntimeValue(creature.name, 'protectionFromEnergyDamageType', null, campaignName);
        }
    },
    'Stone Skin': (creature, campaignName) => {
        if (getRuntimeValue(creature.name, 'stoneSkinDamageTypes', campaignName)) {
            setRuntimeValue(creature.name, 'stoneSkinDamageTypes', null, campaignName);
        }
    },
    // SP-128: Expeditious Retreat — on ANY break (save fail, remove effect,
    // replaced concentration, rest) the Dash bonus-action grant dies: clear
    // the sheet-row flag, the per-turn Dash latch, the turn-start re-offer
    // entry, and any lingering turn-scoped Dash speed_boost buff. The
    // dash_bonus_action te itself rides the generic caster-concentration te
    // sweep (clearCasterConcentrationTargetEffects, duration 'concentration').
    'Expeditious Retreat': (creature, campaignName) => {
        const name = creature.name
        if (getRuntimeValue(name, 'expeditiousRetreatActive', campaignName)) {
            setRuntimeValue(name, 'expeditiousRetreatActive', null, campaignName)
        }
        if (getRuntimeValue(name, '_Expeditious_Retreat_dash_usedRound', campaignName) != null) {
            setRuntimeValue(name, '_Expeditious_Retreat_dash_usedRound', null, campaignName)
        }
        const offers = getRuntimeValue(name, 'turnStartEffects', campaignName)
        if (Array.isArray(offers) && offers.some(e => e && e.type === 'expeditious_retreat_dash_offer')) {
            setRuntimeValue(name, 'turnStartEffects', offers.filter(e => !e || e.type !== 'expeditious_retreat_dash_offer'), campaignName)
        }
        const buffs = getRuntimeValue(name, 'activeBuffs', campaignName) || []
        if (Array.isArray(buffs) && buffs.some(b => b && b.name === 'Dash (Expeditious Retreat)')) {
            setRuntimeValue(name, 'activeBuffs', buffs.filter(b => !(b && b.name === 'Dash (Expeditious Retreat)')), campaignName)
        }
    },
};

function revertObjectTransforms(casterName, campaignName) {
    const objectTransformEffects = (getRuntimeValue('campaign', 'targetEffects') || []).filter(te =>
        te.source === casterName && te.duration === 'concentration' && te.effect === 'object_transform'
    );
    for (const te of objectTransformEffects) {
        const target = Array.isArray(te.target) ? te.target[0] : te.target;
        if (target) {
            revertTruePolymorph(target, campaignName);
        }
    }
}

function clearCasterInvisibilityFlags(targetName, casterName, campaignName) {
    for (const prefix of INVISIBILITY_FLAG_PREFIXES) {
        const flagKey = `${prefix}${targetName}`;
        if (getRuntimeValue('campaign', flagKey, campaignName) !== casterName) continue;
        const campaignData = getRuntimeValue('campaign', '', campaignName) || {};
        const rest = Object.fromEntries(Object.entries(campaignData).filter(([k]) => k !== flagKey));
        setRuntimeValue('campaign', '', rest, campaignName);
    }
}

function restoreSuppressedConditions(effect, campaignName) {
    if (effect.effect !== 'calm_emotions' || effect.mode !== 'immunity') return;
    if (!Array.isArray(effect.suppressedConditions) || effect.suppressedConditions.length === 0 || !effect.target) return;
    const storedConditions = getRuntimeValue(effect.target, 'activeConditions') || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const lowerConditions = conditions.map(c => String(c).toLowerCase());
    const restored = [...conditions];
    for (const suppressedCond of effect.suppressedConditions) {
        const lowerSuppressed = String(suppressedCond).toLowerCase();
        if (!lowerConditions.includes(lowerSuppressed)) {
            restored.push(suppressedCond);
            lowerConditions.push(lowerSuppressed);
        }
    }
    if (restored.length !== conditions.length) {
        // #990-fix(a): ONE merged write per effect-target (house §39 canon — fix#27 twin
        // useInitiativeEffects.js:178-184, producer canon calmEmotionsHandler.js:190-194): the old loop wrote
        // per condition from a single stale snapshot, so with multi-missing suppressedConditions the LAST write
        // dropped the earlier restore. Zero writes when nothing missing (#1512 dirty-guard parity).
        setRuntimeValue(effect.target, 'activeConditions', restored, campaignName);
    }
}

function removeCalmEmotionsBuffs(casterName, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (!cs?.creatures) return;
    for (const creature of cs.creatures) {
        const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || [];
        // #990-fix(c): caster-scoped — the Calm Emotions buff stamps sourceCharacter (calmEmotionsHandler.js:186)
        // and the expiration consumer scopes identically (clearExpirationEffects.js:322). The old name-only filter
        // stripped ANOTHER caster's live Calm buff whenever any caster broke concentration.
        const filtered = buffs.filter(b => !(b.name === 'Calm Emotions' && b.sourceCharacter === casterName));
        if (filtered.length !== buffs.length) {
            setRuntimeValue(creature.name, 'activeBuffs', filtered, campaignName);
        }
    }
}

function removeConditionIfNoSourceRemains(target, condition, remaining, casterName, campaignName) {
    const stillHasCondition = remaining.some(te => te.target === target && te.condition === condition);
    if (stillHasCondition) return;
    const condList = getRuntimeValue(target, 'activeConditions') || [];
    const filtered = condList.filter(c => utils.getName(c) !== utils.getName(condition));
    if (filtered.length === condList.length) return;
    setRuntimeValue(target, 'activeConditions', filtered, campaignName);
    logConditionEvent({ campaignName, action: 'removed', creatureName: target, conditionLabel: condition, dc: 'Concentration lost by ' + casterName });
}

function clearCasterConcentrationTargetEffects(casterName, campaignName) {
    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || []
    const casterEffects = targetEffects.filter(te => te.source === casterName && te.duration === 'concentration')
    if (casterEffects.length === 0) return

    const remaining = targetEffects.filter(te => !(te.source === casterName && te.duration === 'concentration'))
    writeTargetEffectsBucket(remaining, campaignName, true)

    for (const effect of casterEffects) {
        if (effect.target) {
            clearCasterInvisibilityFlags(effect.target, casterName, campaignName);
        }
    }

    // Calm Emotions: restore suppressed conditions for immunity-mode effects
    for (const effect of casterEffects) {
        restoreSuppressedConditions(effect, campaignName);
    }

    // Remove this caster's "Calm Emotions" activeBuffs from the roster (#990-fix(c))
    removeCalmEmotionsBuffs(casterName, campaignName);

    for (const effect of casterEffects) {
        if (effect.condition) {
            removeConditionIfNoSourceRemains(effect.target, effect.condition, remaining, casterName, campaignName)
        }
        if (effect.conditions) {
            for (const cond of effect.conditions) {
                removeConditionIfNoSourceRemains(effect.target, cond, remaining, casterName, campaignName)
            }
        }
    }
}

function clearPendingExpirations(casterName, campaignName) {
    const expirations = getRuntimeValue(casterName, 'pendingExpirations') || []
    if (!Array.isArray(expirations) || expirations.length === 0) return
    for (const entry of expirations) {
        clearExpirationEffects(entry.effects, entry.target, casterName, campaignName, entry)
    }
    setRuntimeValue(casterName, 'pendingExpirations', [], campaignName)
}

function clearAuraOfLifeBuffs(cs, casterName, campaignName) {
    if (!cs?.creatures) return;
    for (const creature of cs.creatures) {
        const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || [];
        const filtered = buffs.filter(b => !(b.name === 'Aura of Life' && b.sourceCharacter === casterName));
        if (filtered.length !== buffs.length) {
            setRuntimeValue(creature.name, 'activeBuffs', filtered, campaignName);
            setRuntimeValue(creature.name, 'auraOfLifeHpMaxProtected', false, campaignName);
        }
    }
}

function clearAuraOfPurityBuffs(casterName, campaignName) {
    // S109 (fixpass #1180, owner ruling 29=A — Class C family extension): the
    // aura te JOINS THE SIBLING-CLEANER SHAPE — clearProtectionFromPoison and
    // clearFaerieFire each remove their own te by caster (removeTargetEffectsByEffect,
    // dual-channel source||caster per SP-014) BEFORE the buff sweep; this lane
    // cleared buff+key but left the te, and NO expiry lane removed it: the generic
    // duration sweep drains only the CAST-lane row (registerTargetEffect stamps
    // duration 'concentration'), while the manual-add te carries NO clock (#905 —
    // B5-13 never fabricates one). Same caster-scoped dirty-guarded helper as the
    // siblings — zero matching rows = zero writes; an unattributed manual te stays
    // the GM's badge-× removal.
    removeTargetEffectsByEffect('aura_of_purity', casterName, campaignName);
    const cs = getCombatSummary(campaignName);
    if (!cs?.creatures) return;
    for (const creature of cs.creatures) {
        const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || [];
        const filtered = buffs.filter(b => !(b.name === 'Aura of Purity' && b.sourceCharacter === casterName));
        if (filtered.length !== buffs.length) {
            setRuntimeValue(creature.name, 'activeBuffs', filtered, campaignName);
        }
        // S172 (fixpass #1193 — Class C family extension of #990-fix(c)'s caster-scoped buff
        // leg and #1180's caster-scoped te leg): the conditions-key clear was UNCONDITIONAL —
        // ANY caster's concentration break (even a NON-purity caster's: cleanupConcentrationEffects
        // dispatches this lane for every spell, never consulting spellName) wiped EVERY roster
        // creature's key, killing the save-advantage leg of an aura still concentrating (the
        // enforcement gate is isAuraOfPurityActive(buff row) && key-includes —
        // conditionSaveService rollConditionSave). The key carries no caster stamp (flat
        // condition list — the handler lane is a different fence), so the scoping signal is the
        // creature's SURVIVING purity buff rows: clear ONLY when this caster's own strip leaves
        // NO 'Aura of Purity' buff behind (aura dead -> the enforcement gate is off and the
        // stored list is a dead record). A surviving row — a foreign caster's cast row (the
        // second caster adds NO row: the handler's name-only existingAura gate), or a manual-add
        // row — means the aura is STILL LIVE for the enforcement gate, so its key must survive
        // this break. Liveness (not pre-strip ownership) is the only faithful channel here:
        // cleanupBuffsByName (:392) strips this caster's own purity rows BEFORE this lane runs
        // whenever the broken spell IS 'Aura of Purity' (the normal break path), so the owner's
        // own row is already gone at read time — the SURVIVORS are what prove the aura dead.
        if (!filtered.some(b => b.name === 'Aura of Purity')) {
            const savedConditions = getRuntimeValue(creature.name, 'auraOfPuritySaveAdvantageConditions', campaignName);
            if (savedConditions && savedConditions.length > 0) {
                setRuntimeValue(creature.name, 'auraOfPuritySaveAdvantageConditions', [], campaignName);
            }
        }
    }
}

function clearChosenDamageTypesForSpell(cs, spellName, campaignName) {
    const cleanCreature = SPELL_RUNTIME_CLEANERS[spellName];
    if (!cleanCreature || !cs?.creatures) return;
    for (const creature of cs.creatures) {
        cleanCreature(creature, campaignName);
    }
}

function clearProtectionFromPoison(cs, casterName, campaignName) {
    removeTargetEffectsByEffect('protection_from_poison', casterName, campaignName);
    if (!cs?.creatures) return;
    for (const creature of cs.creatures) {
        const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || [];
        const filtered = buffs.filter(b => !(b.name === 'Protection from Poison' && b.sourceCharacter === casterName));
        if (filtered.length !== buffs.length) {
            setRuntimeValue(creature.name, 'activeBuffs', filtered, campaignName);
        }
    }
}

function clearFaerieFire(cs, casterName, campaignName) {
    removeTargetEffectsByEffect('faerie_fire', casterName, campaignName);
    // Also clean up activeBuffs on targets that had faerie_fire from this caster
    if (!cs?.creatures) return;
    for (const creature of cs.creatures) {
        const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || [];
        const filteredBuffs = buffs.filter(b => !(b.name === 'Faerie Fire' && b.source === casterName));
        if (filteredBuffs.length !== buffs.length) {
            setRuntimeValue(creature.name, 'activeBuffs', filteredBuffs, campaignName);
        }
    }
}

function clearTashasHideousLaughter(casterName, campaignName) {
    const allLaughterEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const isCasterLaughter = te => te.effect === 'tashas_hideous_laughter' && te.source === casterName;
    const filteredLaughterEffects = allLaughterEffects.filter(te => !isCasterLaughter(te));
    if (filteredLaughterEffects.length === allLaughterEffects.length) return;
    for (const te of allLaughterEffects) {
        if (!isCasterLaughter(te) || !te.target) continue;
        const condList = getRuntimeValue(te.target, 'activeConditions', campaignName) || [];
        const filteredConds = condList.filter(c => {
            const lower = String(c).toLowerCase();
            return lower !== 'prone' && lower !== 'incapacitated';
        });
        if (filteredConds.length !== condList.length) {
            setRuntimeValue(te.target, 'activeConditions', filteredConds, campaignName);
            logConditionEvent({ campaignName, action: 'removed', creatureName: te.target, conditionLabel: 'Prone, Incapacitated', dc: 'Concentration lost by ' + casterName });
        }
    }
    writeTargetEffectsBucket(filteredLaughterEffects, campaignName, true);
}

async function cleanupConcentrationEffects(casterName, spellName, campaignName) {
    removeSummonedCreatures(casterName, campaignName);

    // Revert creature-into-object transforms when concentration breaks
    revertObjectTransforms(casterName, campaignName);

    clearCasterConcentrationTargetEffects(casterName, campaignName);

    // CLA-107: purge hex_ability_check/hex_save disadvantage tes BEFORE the
    // expiration sweep so the hex end is logged (the armed clock leg would
    // otherwise consume the same entries silently).
    clearHexEffects(campaignName, casterName)

    clearPendingExpirations(casterName, campaignName);

    cleanupBuffsByName(casterName, spellName, campaignName);

    const cs = getCombatSummary(campaignName);

    // Clear aura_of_life buffs and HP protection from all creatures
    clearAuraOfLifeBuffs(cs, casterName, campaignName);

    // Clear aura_of_purity buffs and save advantage conditions from all creatures
    clearAuraOfPurityBuffs(casterName, campaignName);

    clearRayOfEnfeeblementEffects(campaignName, casterName)

    // Clean up Flesh to Stone recurring save tracking when concentration breaks
    cleanupFleshToStoneEffects(casterName, campaignName)

    // Clean up Heroism buff and effects when concentration breaks
    removeHeroismBuff(casterName, campaignName)

    // Clean up Resistance / Protection from Energy / Stone Skin runtime values from targets
    clearChosenDamageTypesForSpell(cs, spellName, campaignName);

    // Clean up Protection from Poison targetEffects and activeBuffs when concentration breaks
    clearProtectionFromPoison(cs, casterName, campaignName);

    // Clean up Holy Aura buffs and targets when concentration breaks
    cleanupHolyAuraEffects(casterName, campaignName)

    // Clean up Resilient Sphere targetEffects for this caster
    removeTargetEffectsByEffect('resilient_sphere', casterName, campaignName);

    // Clean up Beacon of Hope targetEffects for this caster (te stores caster, not source)
    removeTargetEffectsByEffect('beacon_of_hope', casterName, campaignName);

    // Clean up Faerie Fire targetEffects and activeBuffs for this caster
    clearFaerieFire(cs, casterName, campaignName);

    // Clean up Tasha's Hideous Laughter targetEffects and conditions for this caster
    clearTashasHideousLaughter(casterName, campaignName);

    // SP-011: generic break-name emitter — the log names the spell that was actually
    // concentrated (previously hardcoded "Flesh to Stone", wrong for Bane SP-011 /
    // Banishment SP-012 surfaces). Byte shape of the entry is preserved.
    if (spellName) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: spellName,
            description: `Concentration broken; ${spellName} ends.`,
        }).catch((e) => { console.error("[concentrationService:log-error]", e); });
    }
}

function cleanupHolyAuraEffects(casterName, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (cs?.creatures) {
        for (const creature of cs.creatures) {
            const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || [];
            const filtered = buffs.filter(b => !(b.name === 'Holy Aura' && b.sourceCharacter === casterName));
            if (filtered.length !== buffs.length) {
                setRuntimeValue(creature.name, 'activeBuffs', filtered, campaignName);
            }
        }
    }
    // Clean up targetEffects for Holy Aura badges
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const filteredEffects = storedEffects.filter(te => !(te.effect === 'holy_aura' && te.source === casterName));
    if (filteredEffects.length !== storedEffects.length) {
        writeTargetEffectsBucket(filteredEffects, campaignName);
    }
    // #990-fix(d): dirty-guarded — pre-fix these two caster keys were reset on EVERY concentration break
    // regardless of spell (T13 churn capture: two writes on a caster holding neither key). Dirty arm pinned T9.
    const savedHolyTargets = getRuntimeValue(casterName, 'holyAuraTargets', campaignName);
    if (savedHolyTargets && savedHolyTargets.length !== 0) {
        setRuntimeValue(casterName, 'holyAuraTargets', [], campaignName);
    }
    const savedHolySaveDc = getRuntimeValue(casterName, 'holyAuraSaveDc', campaignName);
    if (savedHolySaveDc != null) {
        setRuntimeValue(casterName, 'holyAuraSaveDc', null, campaignName);
    }
}

function cleanupFleshToStoneEffects(casterName, campaignName) {
    const allKeys = getAllStoreKeys();
    for (const key of allKeys) {
        if (typeof key !== 'string') continue;
        const value = getRuntimeValue('campaign', key, campaignName);
        if (!value || !key.startsWith('_fleshToStone_')) continue;
        if (value.casterName !== casterName) continue;
        const targetName = key.replace('_fleshToStone_', '').replace(/_/g, ' ');
        const conditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== 'restrained');
        if (filtered.length !== conditions.length) {
            setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
        }
        const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const cleanedEffects = allTargetEffects.filter(te => !(te.target === targetName && te.effect === 'flesh_to_stone' && te.source === casterName));
        // #990-fix(d): write-only-if-changed — the generic concentration sweep can drain the te before this lane
        // re-reads, so the pre-fix unconditional write re-broadcast an unchanged array (#934 write-once parity;
        // churn captured pre-fix T12, dirty leg still writes once).
        if (cleanedEffects.length !== allTargetEffects.length) {
            writeTargetEffectsBucket(cleanedEffects, campaignName);
        }
        setRuntimeValue('campaign', key, null, campaignName);
        clearFleshToStonePrompt(campaignName, targetName);
    }
}

function cleanupBuffsByName(casterName, buffName, campaignName) {
    const cs = getCombatSummary(campaignName)
    if (!cs || !cs.creatures) {
        return
    }
    // Buff attribution is dual-channel by producer census: sourceCharacter (buffToggle.js:24,
    // calmEmotionsHandler.js:186, aidHandler.js:102...) and source (faerieFireHandler.js:56).
    const attributedToOther = b => {
        const stamped = b.sourceCharacter || b.source
        return !!stamped && stamped !== casterName
    }
    for (const creature of cs.creatures) {
        const buffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName) || []
        if (!Array.isArray(buffs)) continue
        // #990-fix(b): the sole caller (:381) already passed casterName but the filter ignored it — name-only
        // matching stripped another caster's same-named buff (cross-caster strip). Same-name rows now die only
        // when unattributed or caster-matched: unattributed stays name-keyed because the Hunter's Mark/Hex
        // concentration-row producer stamps NO source (spellPreparationService.js:801), so a strict source
        // requirement would leak the caster's own rows.
        const filtered = buffs.filter(b => b.name !== buffName || attributedToOther(b))
        if (filtered.length !== buffs.length) {
            setRuntimeValue(creature.name, 'activeBuffs', filtered, campaignName)
        }
    }
}

export {
    rollConcentrationSave,
    breakConcentration,
    clearAllConcentrations,
    clearRayOfEnfeeblementEffects,
    addConcentration,
    buildConcentrationPopup,
    cleanupConcentrationEffects,
    // SP-020: reused by the calm_emotions_end expiration handler.
    restoreSuppressedConditions,
}
