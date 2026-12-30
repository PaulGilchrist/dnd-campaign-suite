import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const PROJECTED_WARD_DAMAGE_KEY = 'projectedWardDamage';

const ARCAN_WARD_KEY = 'arcaneWardHp';
const ARCAN_WARD_ACTIVE_KEY = 'arcaneWardActive';
const ARCAN_WARD_MAX_KEY = 'arcaneWardMax';

async function restoreProjectedTargetHp(targetName, campaignName, absorbed) {
    const targetHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    if (targetHp == null) {
        console.error(`[arcaneWardHandler] currentHitPoints not found for ${targetName}; rollback heal skipped`);
        return;
    }
    const newTargetHp = Math.min(targetHp + absorbed, getRuntimeValue(targetName, 'maxHitPoints', campaignName) ?? targetHp + absorbed);
    await setRuntimeValue(targetName, 'currentHitPoints', newTargetHp, campaignName);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const isActive = getRuntimeValue(playerName, ARCAN_WARD_ACTIVE_KEY, campaignName);
    if (!isActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Arcane Ward is not active. Cast an Abjuration spell with a spell slot to create the ward.`,
                automation: auto,
            },
        };
    }

    if (auto.type === 'arcane_ward_bonus_action') {
        return {
            type: 'modal',
            modalName: 'arcaneWardRestore',
            payload: { action },
        };
    }

    return projectWardAbsorption({ action, auto, playerName, campaignName });
}

// NaN-GATE family (the fixpass⚠#362-filed projected-absorption WRITE leak):
// the validate-first finiteness predicate for the ward buckets, extracted to
// hold projectWardAbsorption at the eslint complexity ceiling (the inline
// family guard is +2; the predicate call is +1). Finiteness, not typeof —
// numeric-string faces coerce finite and pass untouched.
function isCorruptWardBucket(wardHp, maxHp) {
    return !Number.isFinite(wardHp) || !Number.isFinite(maxHp);
}

// NaN-GATE family (the fixpass⚠#366-filed same-lane remainder — the UNGUARDED
// rawDamage face of the projected-absorption WRITE leak): the finiteness
// predicate for the projectedWardDamage record, sibling of isCorruptWardBucket
// in the same predicate lane (module-level to hold projectWardAbsorption at
// the eslint complexity ceiling). Coerces through Number() first, so
// numeric-string faces coerce finite and pass untouched — Finiteness, not
// typeof.
function isCorruptProjectedDamage(rawDamage) {
    return !Number.isFinite(Number(rawDamage));
}

// The remaining-damage prose shared by the absorption log entry and popup,
// extracted (behavior-preserving) to hold projectWardAbsorption at the eslint
// complexity ceiling — the rawDamage guard below costs it +1.
function remainingDamageText(remainingDamage, targetName) {
    return remainingDamage > 0 ? ` ${targetName} takes ${remainingDamage} remaining damage.` : ' All damage absorbed.';
}

// No-fallback law (charter Class A — fixpass#1118 S49 face [d], the #1107
// resolveAutomationRangeFeet family + the #1116 face-[c] collector-guard
// sibling): the retired `auto.range ?? 30` press tail fabricated a 30-ft
// projection range for a row that declared none. Census: BOTH disk rows
// (classes.json + 2024/classes.json Projected Ward) author range 30 numeric,
// and the collector lane now refuses range-less rows before they ever become
// reaction rows — the tail was reachable only from direct-feed lanes (the
// handler's own tests fed range-less rows) — so it is corrupt-only here.
// Validation mirrors the collector guard face-for-face (strict typeof +
// finiteness + positive — the disk rows author a NUMBER). Predicate hoisted
// to the file's isCorruptWardBucket/isCorruptProjectedDamage lane to hold
// projectWardAbsorption at the eslint complexity ceiling.
function isCorruptProjectionRange(range) {
    return typeof range !== 'number' || !Number.isFinite(range) || range <= 0;
}

// Projected Ward: find the most recent damage event on a creature within range
async function projectWardAbsorption({ action, auto, playerName, campaignName }) {
    // No-fallback law (charter Class A — fixpass#1118 S49 face [d]): the row's
    // range face is validated at lane ENTRY — BEFORE the ward-bucket reads,
    // the combat reads and every write (the resolveDreadAmbushRowFaces /
    // searing "before any combat read" placement canon). A corrupt row refuses
    // loudly naming the defect: console.error + refusal row + popup, ZERO
    // writes (no target-HP restore, no ward write, no record consumption).
    if (isCorruptProjectionRange(auto.range)) {
        console.error('[arcaneWardHandler] Refusing ward projection — automation row carries no usable range (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'range_invalid', why: "the automation row's projection range could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} refused: the automation row's projection range could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }

    const wardHp = Number(getRuntimeValue(playerName, ARCAN_WARD_KEY, campaignName) ?? 0);
    const maxHp = Number(getRuntimeValue(playerName, ARCAN_WARD_MAX_KEY, campaignName) ?? 0);
    // Validate-first guard (NaN-GATE family — the fixpass⚠#362-filed projected-
    // absorption WRITE leak): a corrupt arcaneWardHp bucket coerces to NaN
    // through Number(), and Math.min RETURNS NaN with a NaN argument — the
    // restoreProjectedTargetHp call below is UNCONDITIONAL (the absorbed>0 gate
    // sits AFTER it and does NOT protect the write), so NaN would land in the
    // target's currentHitPoints. Both default legs are provably finite (?? 0),
    // so non-finite can ONLY be a corrupt stored bucket. Refuse loudly naming
    // the defect, ZERO writes (no target-HP restore, no ward write, no log
    // rows), static player-facing copy. Finiteness, not typeof.
    if (isCorruptWardBucket(wardHp, maxHp)) {
        console.error('[arcaneWardHandler] Refusing ward absorption — stored ward HP bucket is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'Arcane Ward could not absorb — its stored HP is invalid. No damage was absorbed and no HP was restored.',
                automation: auto,
            },
        };
    }

    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Arcane Ward is active (${wardHp}/${maxHp} HP). No combat context available.`,
                automation: auto,
            },
        };
    }

    // Get the current target from combat context
    const target = getTargetFromAttacker(combatSummary, playerName);
    const targetName = target?.name || null;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Arcane Ward is active (${wardHp}/${maxHp} HP). No target selected.`,
                automation: auto,
            },
        };
    }

    // The validated row range (S49 face [d] — the retired `?? 30` fabrication
    // is gone; the entry guard above refuses a corrupt face before here).
    const wardRange = auto.range;
    const inRange = await isWithinRange(playerName, targetName, wardRange);
    if (!inRange) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: ${targetName} is out of range (${wardRange} ft). Arcane Ward cannot project that far.`,
                automation: auto,
            },
        };
    }

    // Get the most recent single damage hit on the target
    const latestDamage = getRuntimeValue(targetName, PROJECTED_WARD_DAMAGE_KEY, campaignName);
    const rawDamage = latestDamage?.rawDamage;
    if (!rawDamage || rawDamage <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Arcane Ward is active (${wardHp}/${maxHp} HP). No recent damage detected on ${targetName}.`,
                automation: auto,
            },
        };
    }

    // Validate-first guard (NaN-GATE family — the fixpass⚠#366-filed same-lane
    // remainder, the UNGUARDED rawDamage face): the gate above ADMITS corrupt
    // truthy faces ('abc', {}, Infinity — all truthy, `<= 0` false), and
    // Math.min RETURNS NaN with a NaN argument — the restoreProjectedTargetHp
    // call below is UNCONDITIONAL (the absorbed>0 gate sits AFTER it and does
    // NOT protect the write), so NaN would land in the target's
    // currentHitPoints. Infinity cannot reach the HP write (absorbed is
    // bounded by wardHp) but leaks into the log/popup prose as "Infinity
    // remaining damage". A literal NaN is falsy and rides the gate above, so
    // it never reaches this check. Refuse loudly naming the defect, ZERO
    // writes (no target-HP restore, no ward write, no damage-record
    // consumption, no log rows — a corrupt record is not an exhaustion row),
    // static player-facing copy. Finiteness, not typeof.
    if (isCorruptProjectedDamage(rawDamage)) {
        console.error('[arcaneWardHandler] Refusing ward absorption — projectedWardDamage record is not a finite number:', targetName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'Arcane Ward could not absorb — its recorded damage is invalid. No damage was absorbed and no HP was restored.',
                automation: auto,
            },
        };
    }

    const damageAmount = latestDamage.rawDamage;
    const absorbed = Math.min(damageAmount, wardHp);
    const remainingDamage = damageAmount - absorbed;
    const newWardHp = wardHp - absorbed;

    // Restore target's HP by the absorbed amount
    await restoreProjectedTargetHp(targetName, campaignName, absorbed);

    // Reduce ward HP
    if (absorbed > 0) {
        await setRuntimeValue(playerName, ARCAN_WARD_KEY, newWardHp, campaignName);
        // Consume the damage record so the same hit can't be absorbed twice
        await setRuntimeValue(targetName, PROJECTED_WARD_DAMAGE_KEY, null, campaignName);
    }

    // Log the reaction use
    const remainingText = remainingDamageText(remainingDamage, targetName);
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} on ${targetName}. Arcane Ward absorbed ${absorbed} of ${damageAmount} damage (${wardHp} → ${newWardHp} HP).${remainingText}`,
    }).catch((e) => { console.error("[arcaneWardHandler:log-error]", e); });

    // Log ward absorption
    await addEntry(campaignName, {
        type: 'ward_absorbed',
        targetName: targetName,
        damage: absorbed,
        wizardName: playerName,
        remainingWardHp: newWardHp,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[arcaneWardHandler:log-error]", e); });

    let description = `${action.name}: ${targetName} took ${damageAmount} damage. Arcane Ward absorbed ${absorbed} (${wardHp} → ${newWardHp} HP).`;
    description += remainingText;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: description,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — absorption COMMITTED (target HP restored + ward reduced + record consumed); charges the reaction
    };
}

export async function onAbjurationSpellCast(action, playerStats, spellName, spellSlotLevel, campaignName) {
    const playerName = playerStats.name;
    // Class A (no-fallback law) + family direct-row shape (the trackedResources.js
    // resolveArcaneWardMax twin — the SAME ward-max INT face at load time): the `|| 0`
    // tail FABRICATED a 0 INT term into the ward-pool seed (maxHp = level*2 + intMod →
    // the active/max/hp writes below). Non-finite can ONLY be a corrupt/missing
    // Intelligence row. The guard sits at the CREATE branch's consumption point — the
    // restore leg never consumes intMod (no over-refusal there). Zero writes on the
    // corrupt face (no active/max/hp seed, no log rows, NO refusal-log row — a corrupt
    // row is not an exhaustion face). Rules-true 0/negative INT is finite and folds
    // unchanged.
    const intMod = Number(playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus);
    const wizardLevel = playerStats.level;

    const spellSlotLevelNum = Number(spellSlotLevel) || 1;
    const restoreAmount = spellSlotLevelNum * 2;

    // Check if ward is already active
    let isActive = getRuntimeValue(playerName, ARCAN_WARD_ACTIVE_KEY, campaignName);

    if (!isActive) {
        // Validate-first guard — see the intMod header (corrupt face).
        if (!Number.isFinite(intMod)) {
            console.error('[arcaneWardHandler] Refusing ward creation — the Intelligence modifier is missing or corrupt:', playerName, playerStats.abilities);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Arcane Ward',
                    description: 'Arcane Ward could not be created — its Intelligence modifier is invalid. No ward was created.',
                    automation: action.automation,
                },
            };
        }
        // Validate-first guard — the LEVEL face of the same corrupt-row family (the
        // intMod guard above owns the INT face): the ward-pool seed (maxHp =
        // wizardLevel * 2 + intMod) consumes playerStats.level BARE — a missing/null
        // level NaNs the whole seed (a NaN ward committed to the active/max/hp
        // runtime writes + the log's "Ward HP: NaN"), and the census proved level CAN
        // be missing (the UPLOAD lane persists level-less characters with no level
        // validation). Refuse loudly, ZERO writes (no active/max/hp seed, no log
        // rows, NO refusal-log row — a corrupt row is not an exhaustion face).
        // Rules-true finite levels fold unchanged. The RESTORE leg never consumes
        // level — deliberately NOT guarded here (no over-refusal).
        if (!Number.isFinite(wizardLevel)) {
            console.error('[arcaneWardHandler] Refusing ward creation — the wizard level is missing or corrupt:', playerName, playerStats.level);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Arcane Ward',
                    description: 'Arcane Ward could not be created — its level is invalid. No ward was created.',
                    automation: action.automation,
                },
            };
        }
        // Create new ward
        const maxHp = wizardLevel * 2 + intMod;
        await setRuntimeValue(playerName, ARCAN_WARD_ACTIVE_KEY, true, campaignName);
        await setRuntimeValue(playerName, ARCAN_WARD_MAX_KEY, maxHp, campaignName);
        await setRuntimeValue(playerName, ARCAN_WARD_KEY, maxHp, campaignName);

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Arcane Ward',
            description: `${playerName} created Arcane Ward by casting ${spellName} (level ${spellSlotLevelNum}). Ward HP: ${maxHp}.`,
        }).catch(e => {
                            console.error(`[automation] Failed to log entry:`, e);
                            throw e;
        })

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Arcane Ward',
                description: `Arcane Ward created by casting ${spellName}! Ward HP: ${maxHp}/${maxHp}. Regains ${restoreAmount} HP when you cast an Abjuration spell with a spell slot.`,
                automation: action.automation,
            },
        };
    }

    // Ward already active — restore HP
    const currentHp = Number(getRuntimeValue(playerName, ARCAN_WARD_KEY, campaignName) ?? 0);
    const maxHp = Number(getRuntimeValue(playerName, ARCAN_WARD_MAX_KEY, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom): a
    // non-numeric arcaneWardHp / arcaneWardMax bucket coerces to NaN through
    // Number(), and Math.min RETURNS NaN with a NaN argument — the ward write
    // below would store NaN. Both default legs are provably finite (?? 0), so
    // non-finite can ONLY be a corrupt stored bucket. Refuse loudly naming the
    // defect, ZERO writes (no ward write, no log rows), static player-facing
    // copy. Finiteness, not typeof.
    if (!Number.isFinite(currentHp) || !Number.isFinite(maxHp)) {
        console.error('[arcaneWardHandler] Refusing ward restore — stored ward HP bucket is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Arcane Ward',
                description: 'Arcane Ward could not be restored — its stored HP is invalid. No HP was restored.',
                automation: action.automation,
            },
        };
    }
    const newHp = Math.min(maxHp, currentHp + restoreAmount);

    await setRuntimeValue(playerName, ARCAN_WARD_KEY, newHp, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Arcane Ward',
        description: `${playerName} cast ${spellName} (level ${spellSlotLevelNum}). Arcane Ward restored ${restoreAmount} HP (${currentHp} → ${newHp}/${maxHp}).`,
    }).catch(e => {
                        console.error(`[automation] Failed to log entry:`, e);
                        throw e;
    })

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Arcane Ward',
            description: `Arcane Ward restored ${restoreAmount} HP (${currentHp} → ${newHp}/${maxHp}) by casting ${spellName}.`,
            automation: action.automation,
        },
    };
}
