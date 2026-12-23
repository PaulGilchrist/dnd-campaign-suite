import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../hooks/runtime/useRuntimeState.js';
import utils from '../../ui/utils.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import storage from '../../ui/storage.js';
import { breakConcentration, cleanupConcentrationEffects, restoreSuppressedConditions } from '../../combat/concentration/concentrationService.js';
import { revertPolymorph } from '../../automation/handlers/spells/polymorphService.js';
import { revertAnimalShapes } from '../../automation/handlers/spells/animalShapesService.js';
import { revertTruePolymorph } from '../../automation/handlers/spells/truePolymorphService.js';
import { revertShapechange } from '../../automation/handlers/spells/shapechangeService.js';
// LANE WW2 (owner dispatch 2026-11-30): the Wind Walk revert/descent machine —
// same shapechange/polymorph service-on-expiry lineage (a maturing clock must
// WRITE form state, which the static clear legs cannot do). windWalkService
// stays barrel-free (raw 'pendingExpirations' writes), so this import adds no
// cycle through the expirations family.
import { completeWindWalkRevert, endWindWalkCloud, finishWindWalkDescent } from '../../automation/handlers/spells/windWalkService.js';
import { addEntry } from '../../ui/logService.js';
import { removeSummonedCreatures } from '../../combat/summons/summonedCreatureService.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

function removeNpcCondition(targetName, conditionName, campaignName) {
    try {
        const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== conditionName.toLowerCase());
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    } catch (_e) { console.error(`[clearExpirationEffects] Failed to remove ${conditionName} from ${targetName}:`, _e); }
}

function removeActiveCondition(targetName, conditionName, campaignName) {
    const condList = Array.isArray(getRuntimeValue(targetName, 'activeConditions')) ? getRuntimeValue(targetName, 'activeConditions') : [];
    const filtered = condList.filter(c => utils.getName(c) !== utils.getName(conditionName));
    setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
}

function removeConditionEverywhere(targetName, conditionName, campaignName) {
    removeActiveCondition(targetName, conditionName, campaignName);
    removeNpcCondition(targetName, conditionName, campaignName);
}

// Atomic per-target condition strip: ONE setRuntimeObject carrying the
// filtered activeConditions AND the activeConditionMeta purge for every
// stripped key (canonical removeCondition hygiene,
// conditionSaveService.js:102-107). Same-endpoint law (§5 MA-0809 /
// Aura-of-Life cleanup below): un-awaited per-key setRuntimeValue calls to
// the /<Name> replace-route snapshot the store at call time and can reorder
// network-side — a write issued before a sibling mutation lands can arrive
// last and resurrect the sibling's key. One merged write makes the strip
// atomic; a meta-only change still rides the same call only when present.
// Filter is the union of the two historical legs (getName-equality plus
// case-insensitive string equality), applied in one pass.
function stripConditionsMerged(targetName, conditionNames, campaignName) {
    const stored = Array.isArray(getRuntimeValue(targetName, 'activeConditions')) ? getRuntimeValue(targetName, 'activeConditions') : [];
    const updates = {
        activeConditions: stored.filter(c => !conditionNames.some(name =>
            utils.getName(c) === utils.getName(name)
            || String(c).toLowerCase() === String(name).toLowerCase())),
    };
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    const remainingMeta = { ...existingMeta };
    let metaChanged = false;
    for (const name of conditionNames) {
        const metaKey = String(name).toLowerCase();
        if (remainingMeta[metaKey]) {
            delete remainingMeta[metaKey];
            metaChanged = true;
        }
    }
    if (metaChanged) updates.activeConditionMeta = remainingMeta;
    setRuntimeObject(targetName, updates, campaignName);
}

// Every condition a fired clock entry's logged strip legs will remove
// (the removeConditionWithExpiryLog-family types only). A save-margin twin
// grant (Thri-Kreen shape: poisoned + paralyzed in ONE entry) must strip as
// one snapshot — the per-leg POST issued before the sibling leg mutates the
// store is itself a stale full-store write in the §5 MA-0809 race family.
function clockStripConditionNames(clock, conditionName) {
    const names = [conditionName];
    if (!clock || !Array.isArray(clock.effects)) return names;
    for (const e of clock.effects) {
        const name = e.type === 'condition' ? e.condition
            : (e.type === 'charmed' || e.type === 'dominated' ? 'charmed'
                : e.type === 'speed_zero' ? 'speed_zero'
                : e.type === 'blinded' ? 'blinded'
                : e.type === 'restrained' ? 'restrained' : null);
        if (name && !names.includes(name)) names.push(name);
    }
    return names;
}

// [2026-11-07 clock-expiry audit] The clock lane stripped conditions in total
// silence — the GM log showed the grant but never the clock-based end, while
// the repeat-save lane already prints `condition removed` rows with a reason
// (sleepService.js:231, frightfulPresenceService.js:191 — same
// type:'condition' action:'removed' addEntry family as logConditionEvent).
// Mirror that copy: exactly ONE removed row per clock leg that actually
// strips an ACTIVE condition; a silent no-op (condition already gone) stays
// silent. Provenance comes from the clock entry shape (expirationQueue
// addExpiration :23 contract): expireOnCreatureName set → round-anchor clock
// (expiryRounds Infinity serializes to null through the JSON store); finite
// expiryRounds → rounds clock. Multi-condition clocks write one row per
// stripped condition — each removal is its own audit event.
function isConditionActive(targetName, conditionName) {
    const stored = getRuntimeValue(targetName, 'activeConditions');
    return Array.isArray(stored)
        && stored.some(c => String(c).toLowerCase() === String(conditionName).toLowerCase());
}

function capitalizeCondition(conditionName) {
    const name = String(conditionName);
    return name.charAt(0).toUpperCase() + name.slice(1);
}

function conditionExpiryReason(conditionName, clock) {
    const label = capitalizeCondition(conditionName);
    if (clock && clock.expireOnCreatureName) {
        return `${label} ends (round-anchor clock expired at ${clock.expireOnCreatureName}'s turn start)`;
    }
    if (clock && Number.isFinite(clock.expiryRounds)) {
        return `${label} ends (${clock.expiryRounds}-round clock expired)`;
    }
    // No clock entry (or a clock with neither seam resolvable): honest
    // duration-expiry copy mirroring the CLA-096 precedent rows in this file.
    return `${label} ends (duration has expired)`;
}

function removeConditionWithExpiryLog(targetName, conditionName, attackerName, campaignName, clock) {
    // Atomic per-entry strip: the whole fired entry's condition set is
    // removed in ONE merged write (see stripConditionsMerged), then exactly
    // one removed row per condition that was actually active — ledger bytes
    // unchanged, but no mid-sequence stale snapshot of the target bucket can
    // reorder last and resurrect a sibling leg's condition (§5 MA-0809).
    const conditionNames = clockStripConditionNames(clock, conditionName);
    const wasActive = conditionNames.filter(c => isConditionActive(targetName, c));
    stripConditionsMerged(targetName, conditionNames, campaignName);
    for (const stripped of wasActive) {
        addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: capitalizeCondition(stripped),
            reason: conditionExpiryReason(stripped, clock),
            sourceName: attackerName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[clearExpirationEffects:condition-expiry-log-error]', e); });
    }
}

function readBuffs(targetName) {
    return Array.isArray(getRuntimeValue(targetName, 'activeBuffs')) ? getRuntimeValue(targetName, 'activeBuffs') : [];
}

function removeBuffByEffect(targetName, buffEffect, campaignName) {
    const buffs = readBuffs(targetName);
    setRuntimeValue(targetName, 'activeBuffs', buffs.filter(b => b.effect !== buffEffect), campaignName);
}

function removeBuffByName(targetName, buffName, campaignName) {
    const allBuffs = readBuffs(targetName);
    setRuntimeValue(targetName, 'activeBuffs', allBuffs.filter(b => b.name !== buffName), campaignName);
}

// Filter campaign targetEffects and write back only when something was removed.
function removeTargetEffectsIfChanged(campaignName, predicate) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const cleanedEffects = storedEffects.filter(predicate);
    if (cleanedEffects.length !== storedEffects.length) {
        writeTargetEffectsBucket(cleanedEffects, campaignName);
    }
}

function clearKeys(targetName, campaignName, keys) {
    for (const key of keys) {
        setRuntimeValue(targetName, key, null, campaignName);
    }
}

function clearHasteSaveAdvantage(targetName, campaignName) {
    const conditionEffects = getRuntimeValue(targetName, 'conditionEffects') || {};
    const newSaveAdvantageCount = Math.max(0, (conditionEffects.saveAdvantageCount || 1) - 1);
    const newSaveAdvantageAbilities = (conditionEffects.saveAdvantageAbilities || []).filter(a => a !== 'DEX');
    setRuntimeValue(targetName, 'conditionEffects', {
        ...conditionEffects,
        saveAdvantageCount: newSaveAdvantageCount,
        saveAdvantageAbilities: newSaveAdvantageAbilities,
    }, campaignName);
}

const AURA_OF_LIFE_CLEANUP_BUFF_NAME = 'Aura of Life';
const AURA_OF_PURITY_CLEANUP_BUFF_NAME = 'Aura of Purity';
const HOLY_AURA_CLEANUP_BUFF_NAME = 'Holy Aura';

// Extra cleanup keyed by buffName, run after the buff itself is removed
// from remove_active_buff expirations.
const ACTIVE_BUFF_NAME_CLEANUP = {
    'Reckless Attack': (targetName, campaignName) => removeTargetEffectsIfChanged(campaignName, te => !(te.effect === 'reckless_attack' && te.target === targetName)),
    'Haste': clearHasteSaveAdvantage,
    // BUG CLA-198: stop the recurring radiant tick when the
    // 1-minute transformation buff expires.
    'Inner Radiance': (targetName, campaignName) => setRuntimeValue(targetName, 'innerRadianceActive', null, campaignName),
    // BUG CLA-402: drop the telepathic bond anchor when the Awakened Mind buff expires.
    'Awakened Mind': (targetName, campaignName) => setRuntimeValue(targetName, 'awakenedMindTarget', null, campaignName),
    'Barkskin': (targetName, campaignName) => removeTargetEffectsIfChanged(campaignName, te => te.effect !== 'barkskin'),
    // SP-008: when the Aura of Life buff expires, strip the aura_of_life te
    // badge, the HP-max protection flag and the turn-start heal entry in the
    // same pass — before this leg the te badge persisted after the buff was
    // purged ("badge lies"). Per-target keys go out as ONE merged write
    // (§39: un-awaited per-key setRuntimeValue calls to the same endpoint
    // reorder network-side and can resurrect a purged key).
    'Aura of Life': (targetName, campaignName, attackerName) => {
        removeTargetEffectsIfChanged(campaignName, te => !(te.effect === 'aura_of_life' && te.target === targetName && te.source === attackerName));
        const buffs = Array.isArray(getRuntimeValue(targetName, 'activeBuffs')) ? getRuntimeValue(targetName, 'activeBuffs') : [];
        const turnEffects = Array.isArray(getRuntimeValue(targetName, 'turnStartEffects', campaignName)) ? getRuntimeValue(targetName, 'turnStartEffects', campaignName) : [];
        setRuntimeObject(targetName, {
            activeBuffs: buffs.filter(b => b.name !== AURA_OF_LIFE_CLEANUP_BUFF_NAME),
            auraOfLifeHpMaxProtected: false,
            turnStartEffects: turnEffects.filter(e => e.type !== 'aura_of_life_turn_start_heal'),
        }, campaignName);
    },
    // SP-008 family (#1189/S170 — Class C family extension of the entry above
    // to its identical instance): when the Aura of Purity buff expires, strip
    // the aura_of_purity te badge and the conditions save-advantage key in the
    // same pass — before this leg the te (+ the key) persisted after the buff
    // was purged ("badge lies"; the key is the cast lane's second enforcement
    // face). TWO removal paths, one shape: the CONCENTRATION seam is the first
    // (clearAuraOfPurityBuffs opens with removeTargetEffectsByEffect — #1180);
    // this clock-driven expiry is the SECOND. The conditions key clears to [] —
    // the purity lane's own clear value at that seam. Per-target keys go out as
    // ONE merged write (§39: un-awaited per-key setRuntimeValue calls to the
    // same endpoint reorder network-side and can resurrect a purged key).
    'Aura of Purity': (targetName, campaignName, attackerName) => {
        removeTargetEffectsIfChanged(campaignName, te => !(te.effect === 'aura_of_purity' && te.target === targetName && te.source === attackerName));
        const buffs = Array.isArray(getRuntimeValue(targetName, 'activeBuffs')) ? getRuntimeValue(targetName, 'activeBuffs') : [];
        setRuntimeObject(targetName, {
            activeBuffs: buffs.filter(b => b.name !== AURA_OF_PURITY_CLEANUP_BUFF_NAME),
            auraOfPuritySaveAdvantageConditions: [],
        }, campaignName);
    },
    // SP-008 family (#1196/S177 — Class C family extension of the entries above
    // to its identical instance, #1191 follow-on 2): when the Holy Aura buff
    // expires (the rounds:10 'combat'-backstop clock maturity OR a sweep seam
    // drains it), strip the holy_aura te badge AND drop this target from the
    // caster's holyAuraTargets roster in the same pass — before this leg the
    // te persisted after the buff was purged ("badge lies"). The roster is the
    // lane's namesake enforcement key (the handler's own HOLY_AURA_TARGETS_KEY
    // — isHolyAuraActive / the fiend-undead blind lane chain it, and the
    // holy_aura_active condition modifier matches it roster-side), so its
    // per-target faithful clear at THIS seam is dropping THIS target. The
    // save-DC key is PER-CAST (one value for the whole cast) — deliberately
    // NOT cleared here: a surviving target's blind lane still reads it, and it
    // goes inert once this target's te dies (the blind lane is te-gated first)
    // and re-stamps on the next cast. Per-target keys go out as ONE merged
    // write (§39: un-awaited per-key setRuntimeValue calls to the same
    // endpoint reorder network-side and can resurrect a purged key); the
    // roster drop is the caster-side leg (different store, dirty-guarded —
    // zero writes when the roster lacks this target).
    'Holy Aura': (targetName, campaignName, attackerName) => {
        removeTargetEffectsIfChanged(campaignName, te => !(te.effect === 'holy_aura' && te.target === targetName && te.source === attackerName));
        const buffs = Array.isArray(getRuntimeValue(targetName, 'activeBuffs')) ? getRuntimeValue(targetName, 'activeBuffs') : [];
        setRuntimeObject(targetName, {
            activeBuffs: buffs.filter(b => b.name !== HOLY_AURA_CLEANUP_BUFF_NAME),
        }, campaignName);
        const roster = getRuntimeValue(attackerName, 'holyAuraTargets', campaignName);
        if (Array.isArray(roster) && roster.includes(targetName)) {
            setRuntimeValue(attackerName, 'holyAuraTargets', roster.filter(t => t !== targetName), campaignName);
        }
    },
};

function handleRemoveActiveBuff(effect, targetName, attackerName, campaignName) {
    removeBuffByName(targetName, effect.buffName, campaignName);
    const cleanup = ACTIVE_BUFF_NAME_CLEANUP[effect.buffName];
    if (cleanup) {
        cleanup(targetName, campaignName, attackerName);
    }
}

function handleStunned(effect, targetName, _attackerName, campaignName) {
    if (effect.condition === 'speed_halved') {
        setRuntimeValue(targetName, `stunned_speedHalved`, null, campaignName);
    } else if (effect.condition === 'stunned') {
        removeActiveCondition(targetName, 'stunned', campaignName);
    }
}

function handleAdvantageOnTarget(_effect, targetName, attackerName, campaignName) {
    const advKey = `_advantageOn_${targetName}`;
    const storedAdv = getRuntimeValue(attackerName, advKey);
    if (!Array.isArray(storedAdv)) return;
    if (storedAdv.includes(targetName)) {
        setRuntimeValue(attackerName, advKey, storedAdv.filter(tn => tn !== targetName), campaignName);
    }
}

function handleFlySpeedEqualsWalkSpeed(_effect, targetName, _attackerName, campaignName) {
    const buffs = readBuffs(targetName);
    const conditions = Array.isArray(getRuntimeValue(targetName, 'activeConditions')) ? getRuntimeValue(targetName, 'activeConditions') : [];
    const conditionSet = new Set(conditions);
    if (conditionSet.has('incapacitated')) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: targetName,
            abilityName: 'Draconic Flight',
            description: `${targetName}'s spectral wings dissolve due to the Incapacitated condition.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[expirations] Error:", e); });
    }
    const filtered = buffs.filter(b => b.effect !== 'fly_speed_equals_walk_speed');
    if (filtered.length !== buffs.length && !conditionSet.has('incapacitated')) {
        // CLA-096: the rounds-clock expiry previously cleared the buff in
        // silence — log the duration end too (every automation logs).
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: targetName,
            abilityName: 'Draconic Flight',
            description: `${targetName}'s spectral wings dissolve — Draconic Flight's duration has expired.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[expirations] Error:", e); });
    }
    setRuntimeValue(
        targetName,
        'activeBuffs',
        filtered,
        campaignName
    );
}

function handleRemoveFaerieFire(_effect, targetName, _attackerName, campaignName) {
    removeTargetEffectsIfChanged(campaignName, te => !(te.effect === 'faerie_fire' && te.target === targetName));
    const allBuffs = readBuffs(targetName);
    const filteredBuffs = allBuffs.filter(b => b.name !== 'Faerie Fire');
    if (filteredBuffs.length !== allBuffs.length) {
        setRuntimeValue(targetName, 'activeBuffs', filteredBuffs, campaignName);
    }
}

function handleWrathOfTheSeaEnd(_effect, targetName, _attackerName, campaignName) {
    setRuntimeValue(targetName, 'wrathOfTheSeaActive', false, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'Wrath of the Sea',
        description: `${targetName}'s Wrath of the Sea emanation ended (10-minute duration expired).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[clearExpirationEffects:wrath-of-the-sea-end-log-error]', e); });
}

function handleRemoveNaturesSanctuary(_effect, targetName, _attackerName, campaignName) {
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: "Nature's Sanctuary",
        description: `${targetName}'s Nature's Sanctuary expires as the 1 minute elapses. The spectral trees and vines dissolve.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[expirations] Error:", e); });
    clearKeys(targetName, campaignName, [
        'naturesSanctuaryActive',
        'naturesSanctuaryMoves',
        'naturesSanctuaryRange',
        'naturesSanctuaryResistance',
        'naturesSanctuaryCreatures',
    ]);
}

// Custom cleanup for Feign Death: remove the buff and all associated conditions
function handleRemoveFeignDeathBuff(effect, targetName, _attackerName, campaignName) {
    removeBuffByName(targetName, effect.buffName, campaignName);
    for (const cond of ['blinded', 'incapacitated', 'speed_zero']) {
        removeConditionEverywhere(targetName, cond, campaignName);
    }
}

function handleAvengingAngelAura(_effect, targetName, attackerName, campaignName) {
    const auraTargets = getRuntimeValue(attackerName, 'avengingAngelAuraTargets', campaignName);
    if (!Array.isArray(auraTargets)) {
        console.error('expirations: expected avengingAngelAuraTargets to be an array for', attackerName);
        throw new Error('Missing array: avengingAngelAuraTargets for ' + attackerName);
    }
    setRuntimeValue(
        attackerName,
        'avengingAngelAuraTargets',
        auraTargets.filter(t => t !== targetName),
        campaignName
    );
}

// Reduce max-HP buff increase and current HP back down on buff expiry.
function revertHpMaxIncrease(targetName, hpKey, campaignName) {
    const storedIncrease = getRuntimeValue(targetName, hpKey, campaignName);
    const rawIncrease = Number(storedIncrease);
    const currentIncrease = rawIncrease || 0;
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern) — face 1:
    // a corrupt hpKey bucket. The guard checks the UNFOLDED coercion: the `|| 0` fold
    // would silently swallow NaN/'abc'/{}  into 0 (the absent-bucket path — fail-closed
    // but SILENT, and coercion hides the defect), while Infinity survives the fold
    // (truthy) and `Infinity <= 0` is FALSE — the gate would PASS and the revert would
    // then ZERO a finite currentHitPoints bucket (Math.max(0, finite − Infinity) = 0):
    // a corrupt-driven HP write. Guarding the unfolded value makes ALL FOUR corrupt
    // faces ('abc'/{} /NaN/Infinity) loud refusals. Two-operand:
    // the absent face (storedIncrease == null → rawIncrease 0 → gate fails closed) is
    // the legitimate no-increase shape. Refuse loudly naming the defect, ZERO writes
    // (the corrupt bucket stays for the GM — no silent repair, no half-reverted
    // state), no W13=A refusal row. Finite faces (numeric strings included) untouched.
    if (storedIncrease != null && !Number.isFinite(rawIncrease)) {
        console.error('[clearExpirationEffects] Refusing HP-max revert — stored increase bucket is not a finite number:', targetName, hpKey, storedIncrease);
        return;
    }
    if (currentIncrease <= 0) return;
    const storedCurrentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    if (storedCurrentHp != null) {
        const currentHp = Number(storedCurrentHp);
        // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern) — face 2:
        // a corrupt currentHitPoints bucket coerces to NaN/Infinity through the bare
        // Number() (the `!= null` check only catches null); Math.max(0, NaN − increase)
        // RETURNS NaN → NaN written to currentHitPoints. Single-operand: a present
        // non-finite bucket can ONLY be corrupt (no default leg exists here). Refuse
        // loudly naming the defect and skip the WHOLE revert (the hpKey reset rides the
        // same leg — zero writes, no half-reverted state; the corrupt buckets are GM
        // territory), no W13=A refusal row. Finite faces untouched.
        if (!Number.isFinite(currentHp)) {
            console.error('[clearExpirationEffects] Refusing HP-max revert — stored currentHitPoints bucket is not a finite number:', targetName, storedCurrentHp);
            return;
        }
        const newCurrentHp = Math.max(0, currentHp - currentIncrease);
        setRuntimeValue(targetName, 'currentHitPoints', newCurrentHp, campaignName);
    }
    setRuntimeValue(targetName, hpKey, 0, campaignName);
}

function handleRemoveHeroismBuff(effect, targetName, _attackerName, campaignName) {
    removeBuffByName(targetName, effect.buffName, campaignName);
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    writeTargetEffectsBucket(storedEffects.filter(te => !((te.effect === 'heroism' || te.effect === 'wisdom_save_advantage') && te.source === effect.buffName)), campaignName);
}

// FT-082: optional option scoping so multi-rider sources
// (e.g. Slasher Hamstring vs other riders from the same
// holder) are not collateral-removed.
function handleRemoveTargetEffect(effect, _targetName, _attackerName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    writeTargetEffectsBucket(storedEffects.filter(te => {
            if (te.effect !== effect.effectKey) return true;
            if (te.source !== effect.source) return true;
            if (effect.target && te.target !== effect.target) return true;
            if (effect.option && te.option !== effect.option) return true;
            return false;
        }), campaignName);
}

function handleHurlThroughHellReturn(effect, targetName, _attackerName, campaignName) {
    removeConditionEverywhere(targetName, 'incapacitated', campaignName);
    removeTargetEffectsIfChanged(campaignName, te => !(te.effect === 'incapacitated' && te.source === effect.source && te.target === targetName));
    addEntry(campaignName, {
        type: 'condition',
        action: 'ended',
        characterName: targetName,
        condition: 'Incapacitated',
        source: effect.source,
        description: `${targetName} returns to the space it previously occupied — the ${effect.source} effect ends.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[expirations] Error:", e); });
}

// SP-114: summon duration clock expiry — the summoned creatures disappear
// and the caster's matching concentration record is cleared.
function handleRemoveSummonedCreatures(effect, targetName, _attackerName, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (cs) {
        const casterCreature = cs.creatures.find(c => c.name === targetName);
        if (casterCreature?.concentration && (!effect.spell || casterCreature.concentration.spell === effect.spell)) {
            casterCreature.concentration = null;
            storage.set('combatSummary', cs, campaignName);
        }
    }
    removeSummonedCreatures(targetName, campaignName);
    addEntry(campaignName, {
        type: 'summons',
        characterName: targetName,
        summonName: effect.spell || 'Summon',
        description: `${effect.spell || 'Summon'} ends — summoned creatures disappear.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[clearExpirationEffects:summon-expire-log-error]', e); });
}

// SP-020 B5: Calm Emotions 1-minute concentration clock expiry — strip the
// caster's calm_emotions/indifferent targetEffects, restore suppressed
// conditions, drop the immunity buffs and release the caster's concentration.
// Idempotent: a concentration break sweeps the te and the clock together
// (clearPendingExpirations), so this leg no-ops when the te is already gone.
function handleCalmEmotionsEnd(effect, targetName, attackerName, campaignName) {
    const casterName = effect.source || attackerName;
    const cs = getCombatSummary(campaignName);
    if (cs?.creatures) {
        const casterCreature = cs.creatures.find(c => c.name === casterName);
        if (casterCreature?.concentration && casterCreature.concentration.spell === 'Calm Emotions') {
            casterCreature.concentration = null;
            storage.set('combatSummary', cs, campaignName);
        }
    }
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const owned = storedEffects.filter(te =>
        te.source === casterName && (te.effect === 'calm_emotions' || te.effect === 'indifferent'));
    if (owned.length === 0) return;
    for (const te of owned) {
        restoreSuppressedConditions(te, campaignName);
        if (te.effect !== 'calm_emotions' || !te.target) continue;
        const buffs = readBuffs(te.target);
        const filtered = buffs.filter(b => !(b.name === 'Calm Emotions' && b.sourceCharacter === casterName));
        if (filtered.length !== buffs.length) {
            setRuntimeValue(te.target, 'activeBuffs', filtered, campaignName);
        }
    }
    writeTargetEffectsBucket(storedEffects.filter(te => !owned.includes(te)), campaignName);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'calm_emotions_ended',
        characterName: casterName,
        description: `Calm Emotions ends — its authored 1 minute matured (10 rounds at 1 round = 6 seconds), or an earlier seam drained it (a new combat, a rest, or concentration loss); immunity lifts, suppressed conditions resume, and Indifferent attitudes return to normal.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[clearExpirationEffects:calm_emotions_end]', e); });
}

function handleBreakConcentration(_effect, targetName, _attackerName, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (!cs) return;
    const brokenSpell = breakConcentration(cs, targetName);
    if (brokenSpell) {
        cleanupConcentrationEffects(targetName, brokenSpell, campaignName);
        storage.set('combatSummary', cs, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }
}

// Rally (Fighter superiority maneuver): the anchor clock armed by
// executeRallyChoice (combatSuperiorityUtils.js) fires at the maneuver
// holder's next turn start and clears the granted temp HP here. A silent
// no-op when the temp HP was already spent (mirrors the absent-condition
// silence in removeConditionWithExpiryLog); otherwise one tempHp write +
// one audit row (every automation logs).
function handleRallyClear(_effect, targetName, attackerName, campaignName) {
    const tempHp = Number(getRuntimeValue(targetName, 'tempHp', campaignName) || 0);
    if (tempHp <= 0) return;
    setRuntimeValue(targetName, 'tempHp', 0, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'Rally',
        sourceName: attackerName,
        description: `${targetName}'s Rally temporary hit points end (${attackerName}'s maneuver duration expired) — ${tempHp} temp HP lost.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[clearExpirationEffects:rally-clear-log-error]', e); });
}

function handleBaitAndSwitchClear(_effect, targetName, _attackerName, campaignName) {
    const wasActive = getRuntimeValue(targetName, 'baitAndSwitchActive');
    if (wasActive) {
        clearKeys(targetName, campaignName, ['baitAndSwitchActive', 'baitAndSwitchBonus', 'baitAndSwitchSource']);
    }
}

function handleRemoveSmiteOfProtection(_effect, targetName, _attackerName, campaignName) {
    setRuntimeValue(targetName, 'smiteOfProtectionActive', null, campaignName);
    const refreshCount = getRuntimeValue('campaign', 'coverRefresh') || 0;
    setRuntimeValue('campaign', 'coverRefresh', refreshCount + 1, campaignName);
}

function handleClearSilenceZone(effect, targetName, _attackerName, campaignName) {
    const casterName = effect.casterName || targetName;
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    if (!Array.isArray(targetEffects)) return;

    const silencedTargetsList = targetEffects.filter(
        te => te.effect === 'silenced' && te.source === casterName
    );

    for (const te of silencedTargetsList) {
        const storedConditions = getRuntimeValue(te.target, 'activeConditions', campaignName) || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== 'deafened');
        if (filtered.length !== conditions.length) {
            setRuntimeValue(te.target, 'activeConditions', filtered, campaignName);
        }
    }

    const cleaned = targetEffects.filter(
        te => !(te.effect === 'silenced' && te.source === casterName)
    );
    if (cleaned.length !== targetEffects.length) {
        writeTargetEffectsBucket(cleaned, campaignName);
    }
}

// Handler factories — each produces a uniform (effect, targetName, attackerName, campaignName, clock) handler.
const clearFlagKeys = (keys) => (_effect, targetName, _attackerName, campaignName) => clearKeys(targetName, campaignName, keys);
const clearConditionEverywhere = (conditionName) => (_effect, targetName, attackerName, campaignName, clock) => removeConditionWithExpiryLog(targetName, conditionName, attackerName, campaignName, clock);
const endFlagAndClearBuff = (flagKey, buffEffect) => (_effect, targetName, _attackerName, campaignName) => {
    setRuntimeValue(targetName, flagKey, false, campaignName);
    removeBuffByEffect(targetName, buffEffect, campaignName);
};
const revertHpBuff = (defaultHpKey) => (effect, targetName, _attackerName, campaignName) => {
    removeBuffByName(targetName, effect.buffName, campaignName);
    revertHpMaxIncrease(targetName, effect.hpKey || defaultHpKey, campaignName);
};

// Expiration type → cleanup handler. Each handler performs exactly the
// runtime reads/writes, log entries, and SSE posts its original switch
// case did, in the same order. Unknown types are LOUD-skipped (see
// reportUnknownExpirationEffect) — the entry still evicts, never silently.
// NB-1 (lane B, 2026-11-29) — delegated leg registry. Some expiration legs
// must route through a producer-side service that already depends on this
// module (transitively via expirationQueue), so a static
// clearExpirationEffects → service import would close an ESM cycle that
// breaks importActual-style queue mocks (ma1577 witness). The service instead
// registers its leg at module init; only the service's own producers ever
// arm such legs, so a fire with no registration is a wiring hole → LOUD.
const DELEGATED_EXPIRY_LEG_HANDLERS = {};
export function registerExpiryLegHandler(type, handler) {
    DELEGATED_EXPIRY_LEG_HANDLERS[type] = handler;
}

const EXPIRATION_HANDLERS = {
    'stunned': handleStunned,
    'advantage_on_target': handleAdvantageOnTarget,
    'fly_speed_equals_walk_speed': handleFlySpeedEqualsWalkSpeed,
    'fly_speed_20_hover': (_effect, targetName, _attackerName, campaignName) => removeBuffByEffect(targetName, 'fly_speed_20_hover', campaignName),
    // CLA-099: the 1-hour rounds clock must clear the active flag too and log
    // the expiry (every automation logs) — previously this handler was a silent
    // buff strip with zero runtime producers calling it.
    'dragon_wings': (_effect, targetName, _attackerName, campaignName) => {
        setRuntimeValue(targetName, 'dragonWingsActive', false, campaignName);
        const wingsBuffs = readBuffs(targetName);
        removeBuffByEffect(targetName, 'dragon_wings', campaignName);
        if (wingsBuffs.some(b => b.effect === 'dragon_wings')) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: targetName,
                abilityName: 'Dragon Wings',
                description: `${targetName}'s draconic wings dissolve — Dragon Wings' duration has expired.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[expirations] Error:", e); });
        }
    },
    'ice_walk': (_effect, targetName, _attackerName, campaignName) => removeBuffByEffect(targetName, 'ice_walk', campaignName),
    'speed_boost': (_effect, targetName, _attackerName, campaignName) => removeBuffByEffect(targetName, 'speed_boost', campaignName),
    'remove_active_buff': handleRemoveActiveBuff,
    'remove_faerie_fire': handleRemoveFaerieFire,
    'peerless_athlete_end': endFlagAndClearBuff('peerlessAthleteActive', 'peerless_athlete'),
    'wrath_of_the_sea_end': handleWrathOfTheSeaEnd,
    'large_form_end': endFlagAndClearBuff('largeFormActive', 'large_form'),
    'remove_bardic_inspiration': clearFlagKeys(['bardicInspirationDie', 'bardicInspirationGrantedBy', 'bardicInspirationCombatOptions']),
    'inspiring_movement_no_oa': clearFlagKeys(['inspiringMovementNoOA']),
    'inspiring_movement_granted': clearFlagKeys(['inspiringMovementGranted']),
    'maneuvering_step_granted': clearFlagKeys(['maneuveringStepGranted', 'maneuveringStepNoOA', 'maneuveringStepNoOASource']),
    'remove_natures_sanctuary': handleRemoveNaturesSanctuary,
    'remove_bulwark_of_force': clearFlagKeys(['bulwarkOfForceActive', 'bulwarkOfForceTargets']),
    'unbreakable_majesty': clearFlagKeys(['unbreakableMajestyActive', 'unbreakableMajestySaveDc']),
    'remove_cosmic_omen': clearFlagKeys(['cosmicOmenEffect']),
    'condition': (effect, targetName, attackerName, campaignName, clock) => removeConditionWithExpiryLog(targetName, effect.condition, attackerName, campaignName, clock),
    'polymorph': (_effect, targetName, _attackerName, campaignName) => revertPolymorph(targetName, campaignName),
    // LANE WW2 clock legs (windWalkService is the single converger — the
    // revert/descent drains at count maturity OR any sweep seam all run these
    // same functions; W-RULE-2 rest-clean endings are the same legs).
    'wind_walk_cloud_end': (effect, targetName, attackerName, campaignName, clock) => endWindWalkCloud(effect, targetName, attackerName, campaignName, clock),
    'wind_walk_revert_end': (effect, targetName, attackerName, campaignName, clock) => completeWindWalkRevert(effect, targetName, attackerName, campaignName, clock),
    'wind_walk_descent_end': (effect, targetName, attackerName, campaignName) => finishWindWalkDescent(effect, targetName, attackerName, campaignName),
    'animal_shapes': (_effect, targetName, _attackerName, campaignName) => revertAnimalShapes(targetName, campaignName),
    'true_polymorph': (_effect, targetName, _attackerName, campaignName) => revertTruePolymorph(targetName, campaignName),
    'shapechange': (_effect, targetName, _attackerName, campaignName) => revertShapechange(targetName, campaignName),
    'charmed': clearConditionEverywhere('charmed'),
    'dominated': clearConditionEverywhere('charmed'),
    // fixpass#23 follow-on (2026-12-15): the save_only fail clocks ride the
    // RESOLVED effects shape — Color Spray {type:'blinded'}, Entangle/Arms of
    // Hadar {type:'restrained'} — so these condition-name types need registry
    // entries of their own (the charmed/speed_zero idiom). Pre-fix the
    // turn-anchor seam loud-skipped them (reportUnknownExpirationEffect) and
    // the applied condition persisted until some other seam cleared it.
    'blinded': clearConditionEverywhere('blinded'),
    'restrained': clearConditionEverywhere('restrained'),
    'speed_zero': clearConditionEverywhere('speed_zero'),
    'remove_feign_death_buff': handleRemoveFeignDeathBuff,
    'avenging_angel_aura': handleAvengingAngelAura,
    'remove_heroes_feast_buff': revertHpBuff('heroesFeastHpMaxIncrease'),
    'remove_aid_buff': revertHpBuff('aidHpMaxIncrease'),
    'remove_heroism_buff': handleRemoveHeroismBuff,
    'remove_target_effect': handleRemoveTargetEffect,
    'hurl_through_hell_return': handleHurlThroughHellReturn,
    'remove_summoned_creatures': handleRemoveSummonedCreatures,
    'break_concentration': handleBreakConcentration,
    'remove_regenerate_buff': clearFlagKeys(['regenerateActive', 'regenerateSource']),
    'calm_emotions_end': handleCalmEmotionsEnd,
    'aura_of_life_hp_protection_end': (_effect, targetName, _attackerName, campaignName) => setRuntimeValue(targetName, 'auraOfLifeHpMaxProtected', false, campaignName),
    'bait_and_switch_clear': handleBaitAndSwitchClear,
    'rally_clear': handleRallyClear,
    'clear_runtime_value': (effect, _targetName, _attackerName, campaignName) => setRuntimeValue(effect.creatureName, effect.key, null, campaignName),
    'remove_smite_of_protection': handleRemoveSmiteOfProtection,
    'clear_silence_zone': handleClearSilenceZone,
    // SP-056 WIRE IT (owner decision 2026-11-19): the Grease/Sleet Storm zone
    // clocks are consumed here. Nulling the caster's zone tracking key ends the
    // expireStaleEffects recurring turn-start sweeps (both lanes gate on its
    // saveDc). Grease additionally sweeps the `grease` zone tes written at cast
    // so no ghost badges stand after expiry (clear_silence_zone precedent —
    // one type sweeps its own lane's tes); the `sleet_storm` tes keep their
    // existing concentration-break sweep lane.
    'remove_grease_area': (effect, targetName, _attackerName, campaignName) => {
        setRuntimeValue(targetName, effect.greaseKey, null, campaignName);
        const zoneEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        if (!Array.isArray(zoneEffects)) return;
        const cleaned = zoneEffects.filter(te => !(te.effect === 'grease' && te.source === targetName));
        if (cleaned.length !== zoneEffects.length) {
            writeTargetEffectsBucket(cleaned, campaignName);
        }
    },
    'remove_sleet_storm_area': (effect, targetName, _attackerName, campaignName) => {
        setRuntimeValue(targetName, effect.sleetKey, null, campaignName);
    },
    // MA-0102: Weakening Breath auto-success — RAW "After 1 minute, it
    // succeeds automatically"; under the OWNER DURATION LAW (2026-11-29) the
    // authored minute stores FINITE at 1 round = 6 seconds ⇒ 10 rounds + the
    // until:'combat' sweep marker (fix#33 conversion): this leg fires when the
    // count matures at a round seam OR when sweepCombatScopedExpirations drains
    // it earlier at a new initiative roll / short rest / long rest —
    // whichever seam hits first. The retired Infinity sentinel is gone.
    // #1295-fix: AND-triple per fix#44 house shape (banishmentHandler.js:108,
    // handleRemoveTargetEffect) — the expiry payload carries source
    // (weakeningBreathService.js:49), so the clock strips ONLY its own dragon's
    // te; a second dragon's weakening_breath te on the same target survives its
    // sibling's clock (pre-fix: collateral strip). Null canon (#1517): strict
    // === — both-null legacy twins still expire together; one-sided-null rows
    // survive (conservative: badge stands, no cross-source strip). Disk census:
    // zero weakening_breath rows in public/campaigns — no legacy null data.
    'weakening_breath_auto_success': (effect, targetName, attackerName, campaignName) => {
        const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
        const filtered = effects.filter(te => !(te.effect === effect.effectKey && te.target === targetName && te.source === effect.source));
        if (filtered.length !== effects.length) {
            writeTargetEffectsBucket(filtered, campaignName);
        }
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'weakening_breath_auto_success',
            characterName: targetName,
            sourceName: attackerName,
            abilityName: 'Weakening Breath',
            description: `${targetName} has suffered ${attackerName}'s Weakening Breath past its authored 1 minute (10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier) — the repeat save succeeds automatically; the effect ends.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[clearExpirationEffects:weakening_breath_auto_success]', e); });
    },
    // MA-0048 / NB-1 (lane B, 2026-11-29): Frightful Presence effect-end
    // grants the 24h immunity through
    // frightfulPresenceService.grantFrightfulPresenceImmunity — the SINGLE
    // canonical emitter (immunity te + FINITE 14400-round clock carrying the
    // DAY-SCALE until:'longRest' marker + #1368(c) re-grant dedup + granted
    // log) — instead of the former inline te-only write, which was an
    // ACCIDENTAL class-5 hold for a day-scale authored immunity ("te stands
    // until admin clear" — an AGENTS.md Duration-policy violation: authored
    // ≥24h drains at a long rest). The mid-expiry nested-addExpiration race
    // this file's old comment avoided is FIXED: every queue writer now
    // reload-merges via expirationQueue mergeAfterDispatch, so a clock armed
    // from a drain leg survives the caller's stale-snapshot rewrite.
    // The emitter is DELEGATED via registerExpiryLegHandler (below), NOT a
    // static import: frightfulPresenceService already reaches this module
    // through expirationQueue, so a clearExpirationEffects → service edge
    // closes that cycle and breaks importActual-style queue mocks (ma1577
    // witness). Only the service's own producers ever arm an
    // immunity_grant leg, so the registration is loaded wherever this leg
    // can fire; an unregistered fire is a wiring hole: LOUD, never silent.
    'frightful_presence_immunity_grant': (_effect, targetName, attackerName, campaignName) => {
        const grant = DELEGATED_EXPIRY_LEG_HANDLERS.frightful_presence_immunity_grant;
        if (!grant) {
            console.error('[clearExpirationEffects] frightful_presence_immunity_grant fired with no registered grant leg (frightfulPresenceService not loaded?) — refusing to silently skip the 24h immunity', { targetName, attackerName, campaignName });
            throw new Error('frightful_presence_immunity_grant leg is unregistered — the FP service must load before its clocks drain');
        }
        grant({ campaignName, attackerName, targetName, reason: `${attackerName}'s Frightful Presence effect ended` });
    },
};

// ASLAN-1 loud-skip leg (2026-11-30): an effects[] item whose type has no
// EXPIRATION_HANDLERS entry (misspelled/retired producer, or a malformed
// non-object item like a bare string 'poisoned') used to evaporate in total
// silence — the clock evicted, the cleanup never ran, zero trace. One LOUD
// tagged console.error per unknown item, naming the type and carrying the
// full effect item plus carrier identity (target/attacker/campaign + the
// clock's expireOnCreatureName) so the producer is traceable. The SKIP
// behavior is unchanged — the entry still counts/evicts; ONLY the silence
// is fixed. Known handlers drain byte-identically.
function reportUnknownExpirationEffect(effect, targetName, attackerName, campaignName, clock) {
    const type = effect && typeof effect === 'object' ? effect.type : undefined;
    console.error(
        `[clearExpirationEffects:no-handler] effects[] item has no EXPIRATION_HANDLERS entry for type ${JSON.stringify(type)} — skipped with zero cleanup (misspelled or retired type, or a malformed non-object effect item)`,
        {
            type,
            targetName,
            attackerName,
            campaignName,
            expireOnCreatureName: clock ? clock.expireOnCreatureName : undefined,
            effect,
        },
    );
}

/**
 * Clear expiration effects from a target when an expiration entry is removed.
 * This is the large switch that handles all effect type cleanup.
 * `clock` is the pendingExpirations entry being fired
 * ({ target, effects, appliedRound, expiryRounds, expireOnCreatureName }):
 * the condition-stripping legs use its shape to log round-anchor vs
 * rounds-clock provenance in the `condition removed` row.
 */
export function clearExpirationEffects(effects, targetName, attackerName, campaignName, clock) {
    if (!effects || !Array.isArray(effects)) return;

    for (const effect of effects) {
        const type = effect && typeof effect === 'object' ? effect.type : undefined;
        // Own-property lookup only: a raw table read would let 'constructor'
        // and friends resolve through Object.prototype and "fire" a bogus
        // handler instead of being reported as unknown.
        const handler = typeof type === 'string' && Object.hasOwn(EXPIRATION_HANDLERS, type)
            ? EXPIRATION_HANDLERS[type]
            : null;
        if (handler) {
            handler(effect, targetName, attackerName, campaignName, clock);
        } else {
            reportUnknownExpirationEffect(effect, targetName, attackerName, campaignName, clock);
        }
    }
}
