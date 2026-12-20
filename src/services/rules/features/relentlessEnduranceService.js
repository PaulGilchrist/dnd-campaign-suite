import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

export function checkRelentlessEndurance(creature, playerComputed, campaignName) {
    const rawAllFeatures = playerComputed?.allFeatures;
    if (rawAllFeatures == null || !Array.isArray(rawAllFeatures)) {
        return { intercepted: false };
    }
    const allFeatures = rawAllFeatures;
    let hasRelentlessEndurance = false;

    for (const feature of allFeatures) {
        if (feature?.name === 'Relentless Endurance') {
            hasRelentlessEndurance = true;
            break;
        }
    }

    if (!hasRelentlessEndurance) {
        return { intercepted: false };
    }

    const alreadyUsed = getRuntimeValue(creature.name, 'relentlessEnduranceUsed', campaignName);
    if (alreadyUsed) {
        return { intercepted: false };
    }

    const storedMaxHp = getRuntimeValue(creature.name, 'hitPoints', campaignName);
    if (storedMaxHp == null) {
        console.error(`[applyDamage] Relentless Endurance: hitPoints not found for ${creature.name} in ${campaignName}`);
        throw new Error(`Relentless Endurance: hitPoints not found for ${creature.name}`);
    }
    const maxHp = storedMaxHp;
    const newHp = 1;

    setRuntimeValue(creature.name, 'currentHitPoints', newHp, campaignName);

    setRuntimeValue(creature.name, 'relentlessEnduranceUsed', true, campaignName);

    setRuntimeValue(creature.name, 'deathSaves', [false, false, false], campaignName);
    setRuntimeValue(creature.name, 'deathFailures', [false, false, false], campaignName);
    setRuntimeValue(creature.name, 'isDead', 0, campaignName);

    const rawConditions = getRuntimeValue(creature.name, 'activeConditions', campaignName);
    const conditions = rawConditions || [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'unconscious');
    setRuntimeValue(creature.name, 'activeConditions', filtered, campaignName);

    if (creature.type === 'player') {
        creature.currentHp = newHp;
    }

    // Log-family parity + W11(a) stamp (owner ruling 2026-12-19 BATCH 3,
    // fixpass#831 family extension): the RE 0-HP intercept clears the FULL
    // death bucket (isDead:0, death saves/failures reset, Unconscious strip),
    // so this rescue is a death→life crossing and the row carries
    // resurrection:true like the Undying Sentinel/Last Stand/HoUoM writers —
    // audit/display-only flag (HpChangeEntry dove/badge face; no logic branch
    // reads it). Literal true is honest: the crossing always lands
    // (newHp ≥ 1, isDead:0 written above).
    // Sign stamp (owner ruling 2026-12-20 B3-5, adjudicated sign law from
    // healingRoll.js: isHealing mirrors the delta sign, never claimed beside
    // a non-heal) — mirrors the #831 siblings (undyingSentinel/boonOfRecovery).
    addEntry(campaignName, {
        type: 'hp_change',
        targetName: creature.name,
        delta: newHp,
        currentHp: newHp,
        maxHp: maxHp,
        isHealing: newHp > 0,
        isUnconscious: false,
        sourceName: 'Relentless Endurance',
        resurrection: true,
    }).catch((e) => { console.error("[relentlessEndurance] Error:", e); });

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    return {
        intercepted: true,
        finalDamage: 0,
        newHp,
    };
}
