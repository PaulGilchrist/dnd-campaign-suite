import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';

// 10 minutes × 10 rounds/minute — expirationQueue round-based pattern
// (naturesSanctuaryHandler precedent: 1 minute = 10 rounds).
const SACRED_WEAPON_ROUNDS = 100;

const LIGHT_TEXT = 'Your melee weapon sheds bright light in a 20-foot radius and dim light for an additional 20 feet.';

function getMaxCharges(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    // B5-13 no-fallback guard (fixpass#1259): the retired `?? 2` default
    // FABRICATED 2 Channel Divinity uses on any row that authors none — levels
    // the book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd)
    // received a fake grant. Absent authorship is a corrupt row, not a grant:
    // loud console.error + honest refusal (max 0 → the exhaustion gate refuses
    // with no_channel_divinity_charges, zero writes). Never fabricate.
    if (authoredCharges == null) {
        console.error('[sacredWeaponHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredCharges;
}

function getRemainingCharges(playerStats, campaignName) {
    const stored = getRuntimeValue(playerStats.name, 'channelDivinityCharges', campaignName);
    return stored != null ? Number(stored) : getMaxCharges(playerStats);
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const wasActive = activeBuffs.some(b => b.name === action.name);

    if (wasActive) {
        const newBuffs = activeBuffs.filter(b => b.name !== action.name);
        await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

        // Drop the queued 10-minute expiry so it cannot kill a future re-activation.
        const expirations = getRuntimeValue(playerName, KEY, campaignName);
        if (Array.isArray(expirations) && expirations.length) {
            const kept = expirations.filter(e => !(e.effects || []).some(ef => ef.type === 'remove_active_buff' && ef.buffName === action.name));
            if (kept.length !== expirations.length) {
                setRuntimeValue(playerName, KEY, kept, campaignName);
            }
        }

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} ended ${action.name}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[sacredWeaponHandler] End log error:', e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} ended`,
                automation: auto,
            },
        };
    }

    const currentCharges = getRemainingCharges(playerStats, campaignName);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): getRemainingCharges coerces a non-numeric
    // channelDivinityCharges bucket to NaN through Number(), and `NaN <= 0` is
    // FALSE — the gate below would PASS and the spend would write NaN−1 into
    // the bucket. The default leg is provably finite (authored charges,
    // guarded to 0 when absent — fixpass#1259), so non-finite can ONLY be a
    // corrupt stored bucket.
    // Refuse loudly naming the defect with the leg's own popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a uses-exhausted row).
    // Finiteness, not typeof.
    if (!Number.isFinite(currentCharges)) {
        console.error('[sacredWeaponHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerName)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): sacred_weapon_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, 'channelDivinityCharges', currentCharges - 1, campaignName);

    const options = auto.options || [];
    if (options.length > 0) {
        return {
            type: 'modal',
            modalName: 'sacredWeaponDamageType',
            payload: {
                action,
                playerStats,
                campaignName,
            },
        };
    }

    return activateSacredWeapon(action, playerStats, campaignName, null);
}

// CLA-301: refund the charge spent by handle() when the picker modal is cancelled.
export async function cancelSacredWeapon(action, playerStats, campaignName) {
    const playerName = playerStats.name;
    const stored = getRuntimeValue(playerName, 'channelDivinityCharges', campaignName);
    if (stored == null) return;
    const max = getMaxCharges(playerStats);
    // NaN-GATE guard (fixpass#18 idiom, healingPoolHandler run2#360 precedent):
    // a corrupt bucket coerces to NaN through Number(), and Math.min(max,
    // NaN + 1) RETURNS NaN (Math.min with a NaN argument is NaN) into the
    // refund write. Refuse the refund loudly, ZERO writes. Finiteness, not
    // typeof. The max leg is provably finite (authored charges, guarded to 0 when absent — fixpass#1259).
    const refunded = Number(stored) + 1;
    if (!Number.isFinite(refunded)) {
        console.error('[sacredWeaponHandler] Refusing charge refund — stored channelDivinityCharges is not a finite number:', playerName)
        return;
    }
    await setRuntimeValue(playerName, 'channelDivinityCharges', Math.min(max, refunded), campaignName);
}

export async function applyDamageTypeChoice(action, playerStats, campaignName, chosenOptionName) {
    return activateSacredWeapon(action, playerStats, campaignName, chosenOptionName);
}

async function activateSacredWeapon(action, playerStats, campaignName, chosenOptionName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const chosen = chosenOptionName
        ? (auto.options || []).find(o => o.name === chosenOptionName)
        : null;

    // G5 (owner ruling W4=A-fallback-kill 2026-11-30): the old `|| '10_minutes'`
    // code-side fallback is DELETED. Owner book-verified 2024 PHB p.113 = 10
    // minutes and the disk row (public/data/2024/classes.json:7563) ALWAYS
    // authors "duration": "10_minutes" — the byte is the single authority. If
    // the byte is ever absent we go LOUD (G4 idiom) and stamp honestly
    // (undefined) rather than invent a duration (no-fallbacks law).
    if (!auto.duration) {
        console.error(`[sacredWeaponHandler] Missing disk automation.duration byte on ${action.name} — buff stamped with NO duration (2024/classes.json always authors '10_minutes'; investigate the row)`);
    }

    const buff = {
        name: action.name,
        effect: 'sacred_weapon',
        duration: auto.duration,
        damageTypeChoice: chosen?.damageType || null,
    };

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const newBuffs = [...activeBuffs.filter(b => b.name !== action.name), buff];
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    // OWNER RULING D7 (2026-11-29): the 100-round clock carries the sweep
    // class DERIVED via sweepClassForRounds(100) ⇒ 'combat' — a new
    // initiative roll or a rest prunes a stale buff across encounters, at
    // worst whichever-first with the 100-round maturity. The toggle-off leg
    // in handle() stays the primary user-facing ender (it also cancels this
    // clock so it can never kill a future re-activation).
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_active_buff', buffName: action.name },
    ], campaignName, rounds: SACRED_WEAPON_ROUNDS, until: sweepClassForRounds(SACRED_WEAPON_ROUNDS) });

    const chaMod = Math.max(1, getAbilityModifier(playerStats.abilities, 'CHA'));
    const charges = getRemainingCharges(playerStats, campaignName);
    const max = getMaxCharges(playerStats);
    const damageText = chosen?.damageType === 'Radiant'
        ? 'hits deal Radiant damage'
        : 'hits deal the weapon\u0027s normal damage type';

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} (Channel Divinity) \u2014 imbued weapon with positive energy for 10 minutes: +${chaMod} to attack rolls (min +1), ${damageText}. ${LIGHT_TEXT} Channel Divinity: ${charges}/${max}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[sacredWeaponHandler] Activation log error:', e); });

    const damageTypeText = chosen
        ? ` Damage type set to ${chosen.damageType}.`
        : '';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated for 10 minutes. ${LIGHT_TEXT} Add your Charisma modifier to attack rolls (minimum +1).${damageTypeText} Channel Divinity: ${charges}/${max}.`,
            automation: auto,
        },
    };
}
