import { useEffect, useState } from 'react';
import { getRuntimeValue, addStorageChangeListener } from '../runtime/useRuntimeState.js';
import { getKnownManeuvers as readKnownManeuvers } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js';

const SELECTION_KEY = 'BattleMasterManeuvers_selection';

export { SELECTION_KEY };

export function isBattleMaster(character) {
    return character?.class?.subclass?.name === 'Battle Master';
}

// Serial of all Battle Master maneuver selections — changes only when a selection changes
export function battleMasterSelectionSerial(characters, campaignName) {
    return (characters || [])
        .filter(isBattleMaster)
        .map(c => `${c.name}:${JSON.stringify(getRuntimeValue(c.name, SELECTION_KEY, campaignName) || [])}`)
        .join('|');
}

// Bumps a version counter whenever any Battle Master's maneuver selection changes in the runtime store
export function useBattleMasterSelectionVersion(characters, campaignName) {
    const [version, setVersion] = useState(0);
    useEffect(() => {
        if (!campaignName || !characters || characters.length === 0) return undefined;
        const battleMasters = characters.filter(isBattleMaster);
        if (battleMasters.length === 0) return undefined;
        let serial = battleMasterSelectionSerial(characters, campaignName);
        const cleanups = battleMasters.map(c => addStorageChangeListener(c.name, () => {
            const nextSerial = battleMasterSelectionSerial(characters, campaignName);
            if (nextSerial !== serial) {
                serial = nextSerial;
                setVersion(v => v + 1);
            }
        }));
        return () => cleanups.forEach(fn => fn());
    }, [characters, campaignName]);
    return version;
}

// battleMaster twin-surface convergence (gated :136 ruling — CONVERGE): the
// deprecated getSuperiorityDice (hardcoded flat-4 defaultMax — the exact flat-4
// the FS-010 comment in combatSuperiorityUtils.js explicitly deprecated) and
// the getKnownManeuvers twin lookup are RETIRED here; no-legacy bars keeping
// either as a fallback. The ONE canonical reader (stored ?? getMaxSuperiorityDice
// level table) lives in combatSuperiorityUtils.js and drives the skill-check
// gate via targetResolution.js. This name-scoped seam only survives for
// attackPostProcessing.js's holder gate (characterName scope) and DELEGATES to
// the canonical reader — there is no second lookup in this module.
export function getKnownManeuvers(characterName, campaignName) {
    return readKnownManeuvers({ name: characterName }, campaignName);
}
