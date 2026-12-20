import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

function getBardicInspirationMax(playerStats) {
    const charisma = playerStats.abilities?.find(a => a.name === 'Charisma');
    // W1(a) minimum-1 floor (owner ruling SESSION 20; the sibling maxGD/maxWP
    // seed floors in trackedResources.js and C5's short-rest re-seed floor in
    // restRules-shortRest.js addFontOfInspirationUpdates — same
    // Math.max(bonus || 0, 1) shape): BI's max is "Charisma modifier (minimum
    // of once)" (both rulesets' Bardic Inspiration text). Un-floored, a CHA≤10
    // bard read "already at maximum (0/0)" and could NEVER spend a Font of
    // Inspiration slot — fail-closed (honest direction), but not RAW's
    // "minimum of once". Read-time only: the floor never writes state.
    return Math.max(charisma?.bonus || 0, 1);
}

function findLowestAvailableSpellSlot(playerStats) {
    const levels = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    for (const level of levels) {
        const key = `spell_slots_level_${level}`;
        const current = getRuntimeValue(playerStats.name, key);
        const max = playerStats.spellAbilities?.[key] ?? 0;
        const stored = current != null ? Number(current) : max;
        if (stored > 0) {
            return { level, key };
        }
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Font of Inspiration';

    const biMax = getBardicInspirationMax(playerStats);
    const biCurrent = getRuntimeValue(playerName, 'bardicInspirationUses');
    const biStored = biCurrent != null ? Number(biCurrent) : biMax;

    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom): a
    // non-numeric bardicInspirationUses bucket coerces to NaN through Number(),
    // and `NaN >= biMax` is FALSE — the at-maximum gate below would PASS and the
    // regain write at the end of this handler would store NaN+1. (Coupled leak
    // in the SAME :73-74 write batch as the slotStored guard below — the slot
    // spend and the BI regain commit together, found in the full trace of the
    // cited :59-61 site; an Infinity biStored is already refused by `>= biMax`,
    // so this arm catches the NaN face.) The default leg is provably finite
    // (W1(a)-floored charisma bonus, coerced), so non-finite can ONLY be a
    // corrupt stored bucket. Refuse loudly, ZERO writes. Finiteness, not typeof.
    if (!Number.isFinite(biStored)) {
        console.error('[fontOfInspirationHandler] Refusing regain — stored bardicInspirationUses is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: stored Bardic Inspiration uses are invalid — nothing was expended.`,
                automation: auto,
            },
        };
    }

    if (biStored >= biMax) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: Bardic Inspiration uses are already at maximum (${biMax}/${biMax}).`,
                automation: auto,
            },
        };
    }

    const spellSlot = findLowestAvailableSpellSlot(playerStats);
    if (!spellSlot) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No spell slots available to expend.`,
                automation: auto,
            },
        };
    }

    const currentSlot = getRuntimeValue(playerName, spellSlot.key);
    const slotMax = playerStats.spellAbilities?.[spellSlot.key] ?? 0;
    const slotStored = currentSlot != null ? Number(currentSlot) : slotMax;

    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // warMagicSpellHandler expendSpellSlot #360 precedent — same slot-counter
    // shape): `findLowestAvailableSpellSlot`'s `stored > 0` select filter BLOCKS
    // a NaN bucket (NaN > 0 is FALSE) but PASSES Infinity — and `Infinity <= 0`
    // below is also FALSE, so an infinite stored slot would spend Infinity−1
    // into the key (a non-finite spellAbilities data default leaks the same way).
    // The default leg is provably finite (slot table ?? 0), so non-finite comes
    // from a corrupt stored bucket or corrupt slot data. Refuse loudly with the
    // gate's own popup, ZERO writes. Finiteness, not typeof.
    if (!Number.isFinite(slotStored)) {
        console.error('[fontOfInspirationHandler] Refusing slot spend — stored spell-slot counter is not a finite number:', playerName, spellSlot.key);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No spell slots of level ${spellSlot.level} available.`,
                automation: auto,
            },
        };
    }

    if (slotStored <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No spell slots of level ${spellSlot.level} available.`,
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, spellSlot.key, slotStored - 1, campaignName);
    await setRuntimeValue(playerName, 'bardicInspirationUses', biStored + 1, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName}: expended a level ${spellSlot.level} spell slot to regain 1 Bardic Inspiration use.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[fontOfInspiration] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automation: auto,
            description: `${featureName}: Expended a level ${spellSlot.level} spell slot. Bardic Inspiration uses: ${biStored + 1}/${biMax}.`,
        },
    };
}
