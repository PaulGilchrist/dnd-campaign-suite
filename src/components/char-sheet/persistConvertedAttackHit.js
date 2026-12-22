// Miss→hit conversions (FT-007 Boon of Combat Prowess, Stroke of Luck attack
// face) apply damage AS A HIT — Done dispatches dice-roll-done {hit:true} —
// but roll-time persistence (attackPostProcessing.storeCampaignLastAttack /
// storeLastAttackRoll) stamped hit:false before the popup existed. Without
// this rewrite every "after you hit a creature" rider (Stunning Strike gate,
// hit-condition riders) reads the stale flag and denies a legitimate hit —
// Homing Strikes has no such split because its bonus folds into finalHit
// BEFORE the store. Mirror the merged re-read/write lane handlePlainDamage /
// monsterJinx use: read the record, spread hit:true + a missConverted marker
// (targetAc/d20 stay honest — the marker explains the flag), one write each.
// Only attack popups (hit === false) qualify — check/save D20 tests carry no
// hit field and must never launder a stale last-attack record.
// convertedNat20 (2024 Stroke of Luck attack face — the d20 face becomes a 20
// = natural 20 = critical hit): also stamp the crit side so riders/consumers
// see the crit the popup announces; the convertedNat20 marker sits beside
// missConverted and explains the honest-original d20/total fields. The Boon
// twin ("hit instead", not a 20) and 5e stroke ("turn the miss into a hit")
// never pass it and stay byte-unchanged.
// #763 follow-on (1, owner ruling 2026-12-19 Q3): EXPORTED — the Precision
// Attack standalone conversion lane (useAttackDamageResolution.js
// resolveMissManeuverStandalone) calls it on a FLIPPED conversion so a
// converted precision hit fixes its stale hit:false last-attack records too
// (the Stunning Strike / cunningStrike sneak-dice gates stop denying a
// legitimate converted hit — the same denial the two lanes above fix).
// Extracted from CharSheet.handlers.js into this useRuntimeState-only leaf
// (2026-12-22, INEFFECTIVE_DYNAMIC_IMPORT cleanup): useAttackDamageResolution.js
// imports it STATICALLY, so CharSheet.handlers.js's damage/heal graph stays out
// of the hook's static graph (the #788 module-graph fence holds — the
// partially-mocked useAttackDamageResolution.*.test.js files never meet the
// registry through this lane) and the seam's former dynamic import — which
// never split a chunk (the module already rode the app bundle) — is gone.
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

export function persistConvertedAttackHit(playerName, campaignName, popupHtml, convertedBy, convertedNat20 = false) {
    if (popupHtml?.hit !== false) return;
    const conversion = { hit: true, missConverted: true, convertedBy };
    if (convertedNat20) Object.assign(conversion, { convertedNat20: true, isCrit: true, isNatural20: true });
    const lastAttack = getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (lastAttack && lastAttack.attackerName === playerName && lastAttack.hit === false) {
        setRuntimeValue('campaign', 'lastAttack', {
            ...lastAttack,
            ...conversion,
        }, campaignName);
    }
    const lastAttackRoll = getRuntimeValue(playerName, 'lastAttackRoll', campaignName);
    if (lastAttackRoll && lastAttackRoll.attackerName === playerName && lastAttackRoll.hit === false) {
        setRuntimeValue(playerName, 'lastAttackRoll', {
            ...lastAttackRoll,
            ...conversion,
        }, campaignName);
    }
}