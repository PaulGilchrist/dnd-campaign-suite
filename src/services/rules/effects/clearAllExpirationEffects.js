import { getRuntimeValue, setRuntimeValue, setRuntimeObject, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import utils from '../../ui/utils.js';
import storage from '../../ui/storage.js';
import { getCombatSummary, setCombatSummaryCache } from '../../encounters/combatData.js';
import { removeSummonedCreatures } from '../../combat/summons/summonedCreatureService.js';
import { addEntry } from '../../ui/logService.js';
import { clearExpirationEffects } from './clearExpirationEffects.js';
import { entryDrainsAtSweepSeam, mergeAfterDispatch } from './expirationQueue.js';
import { KEY } from './turnStartEffects.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

// Clear all active buffs (Innate Sorcery, Reckless Attack, etc.)
// Preserve 8-hour duration buffs (Mage Armor, Death Ward) - only ends on long rest
// Computes (does NOT write) the self-store updates: the caller ships them in
// the seam's ONE merged own-bucket write at the end, so no pre-strip
// full-store snapshot of this character's bucket is ever issued (§5 MA-0809 —
// see clearAllExpirationEffects for the ordering law).
// Returns { updates, changed }: `changed` is the actual-change signal for
// the coverRefresh gate — true only when a buff was dropped or a cleared
// flag actually held a value (a rest-state character answers false).
const SELF_BUFF_FLAGS_CLEARED_AT_SEAM = [
    'mantleOfMajestyActive',
    'innerRadianceActive',
    'unbreakableMajestyActive',
    'unbreakableMajestySaveDc',
    // Smite of Protection cover
    'smiteOfProtectionActive',
    // Bulwark of Force cover
    'bulwarkOfForceActive',
    'bulwarkOfForceTargets',
    // Nature's Sanctuary cover
    'naturesSanctuaryActive',
    'naturesSanctuaryCreatures',
    'naturesSanctuaryRange',
];

function buildSelfBuffClearUpdates(characterName) {
    const existingBuffs = getRuntimeValue(characterName, 'activeBuffs') || [];
    const keptBuffs = Array.isArray(existingBuffs) ? existingBuffs.filter(b => b.name === 'Mage Armor' || b.name === 'Death Ward') : [];
    const updates = {
        activeBuffs: keptBuffs,
        mantleOfMajestyActive: null,
        innerRadianceActive: null,
        unbreakableMajestyActive: null,
        unbreakableMajestySaveDc: null,
        smiteOfProtectionActive: null,
        bulwarkOfForceActive: null,
        bulwarkOfForceTargets: null,
        naturesSanctuaryActive: null,
        naturesSanctuaryCreatures: null,
        naturesSanctuaryRange: null,
    };

    let changed = keptBuffs.length !== (Array.isArray(existingBuffs) ? existingBuffs.length : 0)
        || SELF_BUFF_FLAGS_CLEARED_AT_SEAM.some(key => getRuntimeValue(characterName, key) != null);

    // Clear Bait and Switch (Evasive Footwork) AC bonus
    if (getRuntimeValue(characterName, 'baitAndSwitchActive')) {
        changed = true;
        updates.baitAndSwitchActive = null;
        updates.baitAndSwitchBonus = null;
        updates.baitAndSwitchSource = null;
    }

    return { updates, changed };
}

// --- "From me": resolve all effects I have on other targets ---
// Only dispatches each DRAINED entry's cleanup legs (which write the TARGET
// stores); the surviving-class stamp for MY queue is folded into the seam's
// merged own-bucket write so this bucket receives exactly one snapshot —
// issued AFTER every condition strip. Returns { survivingExpirations,
// cleared }: the entries the seam's class ladder does NOT drain (they stay
// armed, in original order) plus whether the seam actually drained any.
function clearMyOutgoingExpirations(characterName, campaignName, seam) {
    const myList = getRuntimeValue(characterName, KEY);
    if (!Array.isArray(myList)) return { survivingExpirations: [], cleared: false };
    const doomed = myList.filter((e) => entryDrainsAtSweepSeam(e, seam));
    for (const entry of doomed) {
        clearExpirationEffects(entry.effects, entry.target, characterName, campaignName, entry);
    }
    // NB-1 reload-merge (lane B, 2026-11-29): a drain leg that arms a NEW
    // clock on my own store mid-dispatch (the FP frightful_presence_immunity
    // grant) must survive this seam's merged own-bucket write — re-read and
    // drop only the swept entries by identity; byte-parity with zero nested
    // writes (expirationQueue mergeAfterDispatch).
    return {
        survivingExpirations: mergeAfterDispatch(getRuntimeValue(characterName, KEY), myList.filter((e) => !doomed.includes(e)), doomed),
        cleared: doomed.length > 0,
    };
}

// --- Scan all runtime stores for "to me" entries ---
// Class-aware (AGENTS.md ladder 2026-11-29): only 'to me' entries whose
// marker class drains at this seam are cleared; unmarked/indeterminate and
// higher classes at lower seams survive untouched. Returns whether any
// entry was actually drained (the seam's incoming-side change signal).
function clearIncomingExpirations(charLower, campaignName, seam) {
    let cleared = false;
    const allKeys = getAllStoreKeys();
    for (const key of allKeys) {
        if (typeof key !== 'string') continue;
        if (key.toLowerCase() === charLower) continue;

        const list = getRuntimeValue(key, KEY);
        if (!Array.isArray(list)) continue;
        if (!list.length) continue;

        const kept = [];
        const doomed = [];
        for (const entry of list) {
            const targetLower = utils.getName(entry.target).toLowerCase();

            // Clear if the effect targets me AND the seam's class drains it
            if (targetLower === charLower && entryDrainsAtSweepSeam(entry, seam)) {
                clearExpirationEffects(entry.effects, entry.target, key, campaignName, entry);
                doomed.push(entry);
                cleared = true;
                continue;
            }

            kept.push(entry);
        }

        // Zero-write byte-parity (sibling law: expirationQueue.js
        // sweepCombatScopedExpirations — "no pendingExpirations list is
        // rewritten when nothing matches"; this file's own
        // removeTargetEffectsIfChanged only-if-changed idiom): zero drained
        // ⇒ this store's queue is unchanged BY CONSTRUCTION. Dispatch legs
        // only fire for doomed entries (:116) and the store loop is
        // synchronous, so nothing can arm a mid-dispatch late arrival on
        // THIS store between the :105 read and the rewrite below — the
        // reload-merge only has something to protect on the drained face.
        // Skipping avoids re-writing (and re-POSTing) an identical queue for
        // EVERY foreign store on every seam.
        if (!doomed.length) continue;

        // NB-1 reload-merge (lane B, 2026-11-29): a drained leg may arm a
        // fresh clock on THIS store mid-dispatch (immunity granted by the FP
        // clock's grant leg); re-read and drop only the swept entries by
        // identity so the late arrival survives the kept-rewrite.
        setRuntimeValue(key, KEY, mergeAfterDispatch(getRuntimeValue(key, KEY), kept, doomed), campaignName);
    }
    return cleared;
}

// Filter campaign targetEffects and write back only when something was removed.
// Returns whether a row was actually removed (the board-side change signal).
function removeTargetEffectsIfChanged(campaignName, predicate) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const cleanedEffects = storedEffects.filter(predicate);
    if (cleanedEffects.length !== storedEffects.length) {
        writeTargetEffectsBucket(cleanedEffects, campaignName);
        return true;
    }
    return false;
}

// SP-012: resolve the spell the rest purge log should name — the caster's
// concentration state in combatSummary (still set here; clearAllConcentrations runs
// after this on the rest lanes) — falling back to Flesh to Stone only when its
// tracking keys were actually cleaned.
function resolveRestPurgeSpellName(characterName, campaignName, cleanedTracking) {
    const csCreature = getCombatSummary(campaignName)?.creatures?.find(c => c.name === characterName);
    if (csCreature?.concentration?.spell) return csCreature.concentration.spell;
    return cleanedTracking ? 'Flesh to Stone' : null;
}

// Clean up Flesh to Stone recurring save tracking on rest.
// SP-012: the purge log names the spell actually ending (no name = no log).
function cleanFleshToStoneTracking(characterName, campaignName) {
    let cleanedTracking = false;
    const ftsAllKeys = getAllStoreKeys();
    for (const ftsKey of ftsAllKeys) {
        if (typeof ftsKey !== 'string') continue;
        const ftsValue = getRuntimeValue('campaign', ftsKey, campaignName);
        if (!ftsValue || !ftsKey.startsWith('_fleshToStone_')) continue;
        if (ftsValue.casterName !== characterName) continue;
        const ftsTargetName = ftsKey.replace('_fleshToStone_', '').replace(/_/g, ' ');
        const ftsConditions = getRuntimeValue(ftsTargetName, 'activeConditions', campaignName) || [];
        const ftsFiltered = ftsConditions.filter(c => String(c).toLowerCase() !== 'restrained');
        if (ftsFiltered.length !== ftsConditions.length) {
            setRuntimeValue(ftsTargetName, 'activeConditions', ftsFiltered, campaignName);
        }
        const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const ftsCleanedEffects = allTargetEffects.filter(te => !(te.target === ftsTargetName && te.effect === 'flesh_to_stone' && te.source === characterName));
        // fix#337S #1285: write only when the filter actually removed a row —
        // same length-diff guard shape as revertObjectTransforms below (:196).
        if (ftsCleanedEffects.length !== allTargetEffects.length) {
            writeTargetEffectsBucket(ftsCleanedEffects, campaignName);
        }
        setRuntimeValue('campaign', ftsKey, null, campaignName);
        cleanedTracking = true;
    }
    const spellName = resolveRestPurgeSpellName(characterName, campaignName, cleanedTracking);
    if (!spellName) return cleanedTracking;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: characterName,
        abilityName: spellName,
        description: `Rest; ${spellName} ends.`,
    }).catch((e) => { console.error("[clearAllExpirationEffects:log-error]", e); });
    return cleanedTracking;
}

function cleanPrismaticSprayTarget(psTargetName, isIndigo, characterName, campaignName) {
    const psConditions = getRuntimeValue(psTargetName, 'activeConditions', campaignName) || [];
    const psFiltered = psConditions.filter(c => String(c).toLowerCase() !== (isIndigo ? 'restrained' : 'blinded'));
    if (psFiltered.length !== psConditions.length) {
        setRuntimeValue(psTargetName, 'activeConditions', psFiltered, campaignName);
    }
    const psTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const psEffectKey = isIndigo ? 'prismatic_spray_indigo' : 'prismatic_spray_violet';
    const psCleanedEffects = psTargetEffects.filter(te => !(te.target === psTargetName && te.effect === psEffectKey && te.source === characterName));
    writeTargetEffectsBucket(psCleanedEffects, campaignName);
}

// Clean up Prismatic Spray recurring save tracking on rest.
function cleanPrismaticSprayTracking(characterName, campaignName) {
    let cleaned = false; // fix#337S #1285/#1286: log only when a purge actually lands (SP-012 no-name-no-log principle)
    const psAllKeys = getAllStoreKeys();
    for (const psKey of psAllKeys) {
        if (typeof psKey !== 'string') continue;
        const psValue = getRuntimeValue('campaign', psKey, campaignName);
        if (!psValue) continue;
        const isIndigo = psKey.startsWith('_prismaticSprayIndigo_');
        const isViolet = psKey.startsWith('_prismaticSprayViolet_');
        if (!isIndigo && !isViolet) continue;
        if (psValue.casterName !== characterName) continue;
        cleaned = true;
        const psTargetName = psKey.replace(/^_prismaticSpray(?:Indigo|Violet)_/, '').replace(/_/g, ' ');
        if (isIndigo) {
            cleanPrismaticSprayTarget(psTargetName, true, characterName, campaignName);
        }
        if (isViolet) {
            cleanPrismaticSprayTarget(psTargetName, false, characterName, campaignName);
        }
        setRuntimeValue('campaign', psKey, null, campaignName);
    }
    if (!cleaned) return false;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: characterName,
        abilityName: 'Prismatic Spray',
        description: 'Rest; Prismatic Spray Indigo/Violet effects end.',
    }).catch((e) => { console.error("[clearAllExpirationEffects:log-error]", e); });
    return true;
}

// Remove object transforms on short/long rest or initiative roll.
// Returns whether a transform (or its object_transform board row) was cleared.
function revertObjectTransforms(characterName, campaignName) {
    const csForExpire = getCombatSummary(campaignName);
    if (!csForExpire?.creatures) return false;
    let reverted = false;
    const objectCreatures = csForExpire.creatures.filter(c => c.polymorphObject && c.polymorphSource === characterName);
    if (objectCreatures.length > 0) {
        reverted = true;
        for (const creature of objectCreatures) {
            const original = creature.polymorphOriginal || {};
            if (original.maxHp !== undefined) creature.maxHp = original.maxHp;
            if (original.ac !== undefined) creature.ac = original.ac;
            if (original.speed !== undefined) creature.speed = original.speed;
            delete creature.polymorphObject;
            delete creature.objectType;
            const activeConditions = getRuntimeValue(creature.name, 'activeConditions') || [];
            const filteredConds = activeConditions.filter(c => String(c).toLowerCase() !== 'incapacitated');
            if (filteredConds.length !== activeConditions.length) {
                setRuntimeValue(creature.name, 'activeConditions', filteredConds, campaignName);
            }
        }
        storage.set('combatSummary', csForExpire, campaignName);
        setCombatSummaryCache(csForExpire, campaignName);
    }
    // Clear object_transform targetEffects for this caster
    const allObjEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const filteredObjEffects = allObjEffects.filter(te => !(te.effect === 'object_transform' && te.source === characterName));
    if (filteredObjEffects.length !== allObjEffects.length) {
        writeTargetEffectsBucket(filteredObjEffects, campaignName);
        reverted = true;
    }
    return reverted;
}

/**
 * Clear the sweep-class-drained expiration effects for a creature (called on
 * rest / initiative roll).
 *
 * SEAM = the boundary being crossed ('newCombat' | 'shortRest' | 'longRest',
 * default 'newCombat' — the most conservative class set). OWNER DURATION LAW
 * (AGENTS.md ladder, restated 2026-11-29): the pendingExpirations lanes here
 * (own outgoing queue + incoming 'to me' entries in every other store) drain
 * ONLY entries whose marker class includes the seam — 'combat' at all three,
 * 'rest' at rests only, 'longRest' at a long rest only, and UNMARKED /
 * INDETERMINATE entries at NO seam (day-scale immunities like the 14400-round
 * gaze/Frightful-Presence clocks and creature-anchored holds persist across
 * combats precisely because no seam nukes them; manual GM action owns them).
 * Entries the seam does not class-match stay armed and ride back into the
 * merged self write. The non-queue purges below (self buffs/flags, rest
 * tracking, Otto's, Sanctuary, summons, object transforms) are the separate
 * per-creature-seam owner ruling (2026-11-10) and are unchanged by the
 * duration ladder.
 *
 * Write-order law (§5 / MA-0809, bug-sheet-initiative-seam-resurrects-rider-conditions):
 * every setRuntimeValue/setRuntimeObject POSTs a full REPLACE snapshot of the
 * character's change-data bucket, captured AT CALL TIME, and same-endpoint
 * requests can reorder network-side. The condition strips (incoming clocks
 * targeting this creature, plus any self-targeted clock in its own queue)
 * therefore run FIRST, so every snapshot issued of this bucket afterwards
 * already carries the stripped state — no pre-strip snapshot can win the
 * last-write race and resurrect purged conditions (the log claimed removal
 * while the settled bucket kept them). Mirrors the clean Short Rest lane,
 * where the atomic batch already strips conditions before this seam's writes.
 * All remaining OWN-bucket changes (8-hour-preserved buffs, cover/majesty/
 * sanctuary flags, the class-survivor queue remainder) ride ONE merged
 * setRuntimeObject as this bucket's FINAL write.
 */
export function clearAllExpirationEffects(characterName, campaignName, seam = 'newCombat') {
    if (!characterName || !campaignName) return;

    const charLower = characterName.toLowerCase();

    const { survivingExpirations, cleared: outgoingCleared } = clearMyOutgoingExpirations(characterName, campaignName, seam);
    const incomingCleared = clearIncomingExpirations(charLower, campaignName, seam);

    const { updates: selfBuffUpdates, changed: selfBuffsChanged } = buildSelfBuffClearUpdates(characterName);
    setRuntimeObject(characterName, {
        ...selfBuffUpdates,
        [KEY]: survivingExpirations,
    }, campaignName);

    const fleshToStoneCleared = cleanFleshToStoneTracking(characterName, campaignName);
    const prismaticSprayCleared = cleanPrismaticSprayTracking(characterName, campaignName);

    // Clean up Otto's Irresistible Dance spell badges on rest / initiative roll.
    // Conditions (Charmed, Speed 0) are already removed by the expiration scan above.
    const ottosCleared = removeTargetEffectsIfChanged(campaignName, te =>
        !(te.effect === 'ottos_irresistible_dance' && (te.source === characterName || te.target === characterName))
    );

    // Clean up Sanctuary involving this creature (cast by them or placed on
    // them) on short/long rest or initiative roll. Per-creature seam law
    // (owner ruling 2026-11-10): another creature's Sanctuary survives this
    // actor's seam — the old predicate wiped the effect board-wide.
    const sanctuaryCleared = removeTargetEffectsIfChanged(campaignName, te =>
        !(te.effect === 'sanctuary'
            && (utils.getName(te.target).toLowerCase() === charLower
                || utils.getName(te.source).toLowerCase() === charLower))
    );

    // Remove spell-summoned creatures on short/long rest or initiative roll
    const summonsCleared = removeSummonedCreatures(characterName, campaignName);

    const transformsReverted = revertObjectTransforms(characterName, campaignName);

    // Force cover badge refresh on all clients — ONLY when this seam actually
    // cleared something (removeTargetEffectsIfChanged only-if-changed
    // convention, backlog 2026-12-03 run AF): an unconditional bump baked the
    // top-level `coverRefresh` campaign key even on a pure no-op seam, and
    // every bump echoes a campaign-bucket POST + SSE fan-out to all clients.
    if (outgoingCleared || incomingCleared || selfBuffsChanged || fleshToStoneCleared
        || prismaticSprayCleared || ottosCleared || sanctuaryCleared || summonsCleared
        || transformsReverted) {
        const refreshCount = getRuntimeValue('campaign', 'coverRefresh') || 0;
        setRuntimeValue('campaign', 'coverRefresh', refreshCount + 1, campaignName);
    }
}
