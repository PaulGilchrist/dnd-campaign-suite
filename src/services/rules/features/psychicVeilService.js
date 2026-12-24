import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../automation/common/buffToggle.js';
import { addEntry } from '../../ui/logService.js';

// S316 — the veil buff row's identity (the row toggleBuff stamps from the
// disk feature name; re-stated per the S311/S314 restatement idiom — the
// grant lane carries its own copy in buffHandler.js).
const PSYCHIC_VEIL_BUFF_NAME = 'Psychic Veil';

/**
 * S316 — Psychic Veil's OWN ender (2024 PHB Soulknife 13): "This invisibility
 * ends early immediately after you deal damage to a creature or you force a
 * creature to make a saving throw." Mirrors the Invisibility spell ender
 * (invisibilityService.endInvisibility) in shape — keyed gate, validate-first
 * conditions read (the fix#349 ordering law), change-gated strips, honest end
 * row — but keyed on the VEIL'S OWN buff row and NEVER on the
 * `_activeInvisibility_` spell latch: the veil is not the Invisibility spell,
 * and its ender family is damage DEALT / forced save / dismiss / its 1 hour —
 * NOT attack roll / cast / initiative (the 2024 text replaced the 2014 UA's
 * "ends if you make an attack"; see the grant-side de-arm in
 * buffHandler.applyInvisibilityToggle). The grant never arms the spell latch
 * for this feature, so there is no stale latch for this ender to retire.
 * Inert (zero writes, zero logs) when the veil buff row is not standing —
 * the latch-gated idiom: a second end call after the row is gone is a no-op.
 */
export function endPsychicVeil(targetName, campaignName, reason) {
    const activeBuffs = getActiveBuffs(targetName, campaignName);
    if (!activeBuffs.some(b => b && b.name === PSYCHIC_VEIL_BUFF_NAME)) return;

    const filteredBuffs = activeBuffs.filter(b => !(b && b.name === PSYCHIC_VEIL_BUFF_NAME));

    // fix#349 validate-first (invisibilityService.js:31-35): the conditions
    // read is validated BEFORE the first store write — an abort mutates
    // nothing. The former `|| []` coercion silently read a corrupt/missing
    // store as "no conditions" (no-fallback law, charter Class A).
    const conditions = (() => {
        const x = getRuntimeValue(targetName, 'activeConditions', campaignName);
        if (x == null) { console.error('[psychicVeilService] Missing array:', x); throw new Error('Expected array, got ' + x); }
        return x;
    })();
    const condFiltered = conditions.filter(c => String(c).toLowerCase() !== 'invisible');

    setRuntimeValue(targetName, 'activeBuffs', filteredBuffs, campaignName);
    if (condFiltered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', condFiltered, campaignName);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: PSYCHIC_VEIL_BUFF_NAME,
        description: `Psychic Veil ends for ${targetName}: ${reason}.`,
    }).catch((e) => { console.error('[psychicVeilService:log-error]', e); });
}