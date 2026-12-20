import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

export function checkDeathWard(creature, _playerComputed, campaignName) {
    const stored = getRuntimeValue(creature.name, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const deathWardBuff = activeBuffs.find(b => b.name === 'Death Ward' && b.effect === 'death_ward');

    if (!deathWardBuff) {
        return { intercepted: false };
    }

    const storedMaxHp = getRuntimeValue(creature.name, 'hitPoints', campaignName);
    if (storedMaxHp == null) {
        console.error(`[applyDamage] Death Ward: hitPoints not found for ${creature.name} in ${campaignName}`);
        throw new Error(`Death Ward: hitPoints not found for ${creature.name}`);
    }
    const maxHp = storedMaxHp;
    const newHp = 1;

    setRuntimeValue(creature.name, 'currentHitPoints', newHp, campaignName);

    const rawConditions = getRuntimeValue(creature.name, 'activeConditions', campaignName);
    const conditions = rawConditions || [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'unconscious');
    setRuntimeValue(creature.name, 'activeConditions', filtered, campaignName);

    setRuntimeValue(creature.name, 'deathSaves', [false, false, false], campaignName);
    setRuntimeValue(creature.name, 'deathFailures', [false, false, false], campaignName);
    setRuntimeValue(creature.name, 'isDead', 0, campaignName);

    const sourceCharacter = deathWardBuff.sourceCharacter || 'unknown';

    // Log-family parity + W11(a) stamp (owner ruling 2026-12-19 BATCH 3,
    // fixpass#831 family extension): the Death Ward 0-HP intercept clears the
    // FULL death bucket (isDead:0, death saves/failures reset, Unconscious
    // strip) and ends the spell, so this rescue is a death→life crossing and
    // the row carries resurrection:true like the Undying Sentinel/Last Stand/
    // Relentless Endurance writers — audit/display-only flag (HpChangeEntry
    // dove/badge face; no logic branch reads it). Literal true is honest: the
    // crossing always lands (newHp ≥ 1, isDead:0 written above).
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
        sourceName: 'Death Ward',
        resurrection: true,
    }).catch((e) => { console.error("[deathWard] Error:", e); });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: sourceCharacter,
        abilityName: 'Death Ward',
        description: `Death Ward protected ${creature.name} from death! They drop to ${newHp} HP instead of 0. The spell ends.`,
    }).catch((e) => { console.error("[deathWard] Error:", e); });

    const newBuffs = activeBuffs.filter(b => !(b.name === 'Death Ward' && b.effect === 'death_ward'));
    setRuntimeValue(creature.name, 'activeBuffs', newBuffs, campaignName);

    if (creature.type === 'player') {
        creature.currentHp = newHp;
    }

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    return {
        intercepted: true,
        finalDamage: 0,
        newHp,
    };
}
