import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { loadSpells } from '../../../ui/dataLoader.js';

const REACTION_TIMES = new Set(['Reaction', '1 Reaction']);

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const storedUses = getRuntimeValue(playerName, 'divineInterventionUses', campaignName);
    const currentUses = storedUses != null ? Number(storedUses) : (playerStats._trackedResources?.divineInterventionUses?.current ?? 1);

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 (c) defense-in-depth —
    // census lane 4; the onSpellSelected confirm-lane guard below is the landed
    // twin, same read shape, same BARE form): pre-fix the ENTRY gate was
    // fail-open — `NaN <= 0` is FALSE, so the spell-select modal OPENED over a
    // corrupt counter (the bounded face: a modal that opens when it shouldn't;
    // the confirm guard is the backstop that refuses the spend with zero
    // writes). The default leg is provably finite (tracked current ?? 1 — the
    // landed confirm-guard ruling), so non-finite can ONLY be a corrupt stored
    // bucket. FAILS CLOSED: loud console.error + defect-naming popup, ZERO
    // writes, no refusal-log row (a corrupt store is NOT an exhaustion face).
    // The modal-entry leak dies HERE; the confirm guard stays as backstop.
    // Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[divineIntervention] Refusing entry — stored divineInterventionUses is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its stored divineInterventionUses counter is invalid. Nothing was spent.`,
            },
        };
    }

    if (currentUses <= 0) {
        const wishCooldown = getRuntimeValue(playerName, '_divineInterventionWishCooldown', campaignName);
        const cooldownRemaining = wishCooldown != null ? Number(wishCooldown) : 0;
        const desc = cooldownRemaining > 0
            ? `Divine Intervention (Wish) is on cooldown. ${cooldownRemaining} long rest${cooldownRemaining > 1 ? 's' : ''} remaining.`
            : 'Divine Intervention is expended. It recharges after a Long Rest.';
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: desc,
            },
        };
    }

    const isGreater = auto.upgradeTo === 'wish' || playerStats.level >= 20;
    const allSpells = await loadSpells(playerStats.rules || '2024');
    const eligibleSpells = allSpells.filter(s => {
        if (isGreater) {
            return s.name === 'Wish';
        }
        if (!s.classes || !s.classes.includes('Cleric')) return false;
        if (s.level > 5) return false;
        if (REACTION_TIMES.has(s.casting_time)) return false;
        return true;
    });

    return {
        type: 'modal',
        modalName: 'divineIntervention',
        payload: {
            featureName: action.name,
            isGreater,
            eligibleSpells,
            playerStats,
            campaignName,
        },
    };
}

export async function onSpellSelected(action, playerStats, campaignName, selectedSpell) {
    const playerName = playerStats.name;
    const auto = action.automation;

    const storedUses = getRuntimeValue(playerName, 'divineInterventionUses', campaignName);
    const currentUses = storedUses != null ? Number(storedUses) : (playerStats._trackedResources?.divineInterventionUses?.current ?? 1);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric divineInterventionUses bucket coerces
    // to NaN through Number(), and `NaN <= 0` is FALSE — the gate below would
    // PASS and the spend would write NaN−1 into the bucket. The default leg is
    // provably finite (tracked current ?? 1), so non-finite can ONLY be a
    // corrupt stored bucket. Refuse loudly naming the defect with this leg's
    // own refusal (null), ZERO writes, no refusal-log row. Finiteness, not
    // typeof. The handle() modal leg re-reads here on confirm, so this guard
    // is the write-lane choke point.
    if (!Number.isFinite(currentUses)) {
        console.error('[divineIntervention] Refusing spend — stored divineInterventionUses is not a finite number:', playerName)
        return null;
    }

    if (currentUses <= 0) return null;

    const isGreater = auto.upgradeTo === 'wish' || playerStats.level >= 20;
    let newUses = currentUses - 1;
    let rechargeMessage = 'until you finish a Long Rest.';

    if (isGreater && selectedSpell.name === 'Wish') {
        const d4Roll = Math.floor(Math.random() * 4) + 1;
        const d4Roll2 = Math.floor(Math.random() * 4) + 1;
        const cooldown = d4Roll + d4Roll2;
        setRuntimeValue(playerName, '_divineInterventionWishCooldown', cooldown, campaignName, true);
        newUses = -1;
        rechargeMessage = `until you finish ${cooldown} Long Rests.`;
    }

    setRuntimeValue(playerName, 'divineInterventionUses', newUses, campaignName, true);

    return {
        type: 'spell_selected',
        spell: selectedSpell,
        skipSlotCost: true,
        skipMaterialComponents: true,
        rechargeMessage,
        name: action.name,
    };
}
