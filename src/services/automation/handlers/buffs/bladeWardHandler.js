import { toggleBuff } from '../../common/buffToggle.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 FACET 3 (owner ruling D3=B-then-A 2026-11-29 — the handlers' concentration
// stamps were the defect; the DISK rows are textbook-true):
//   5e   public/data/spells.json Blade Ward duration '1 round', concentration FALSE
//        — "Until the end of your next turn, you have resistance…"
//   2024 public/data/2024/spells.json duration 'Concentration, up to 1 minute',
//        concentration TRUE
// The caster's rules field selects (playerStats.rules || '5e', rulesFactory.js:27
// idiom, precedent prayerOfHealingService.js:54 / forcecageService.js:19).
//  5e  ⇒ ZERO concentration semantics: no addConcentration call here (the
//        cast-time registration lane is data-gated on spell.concentration and
//        writes nothing for a false row) and the te stamps the authored '1 round'
//        non-concentrating byte. The clock IS the ender: rounds:2 is the house
//        'until the end of your next turn' idiom (MassFear saveProcessing.js:741/
//        1083, weaponMasteryHandler.js:143 — appliedRound+2 matures two round-
//        seams later, the engine's nearest boundary to that authored seam); sub-
//        minute ⇒ class 1, NO sweep marker (sweepClassForRounds(2) is undefined —
//        no sweep seam may drain it early). No turn-lane elsewhere clears the
//        Blade Ward te/buff, so this clock is the determinate clearer.
//  2024 ⇒ concentration as today (cast lane registers it off the TRUE row;
//        break machinery clears buff+te via concentrationService's bane clear)
//        PLUS the fix#32-Hex backstop clock from the authored minute: canonical
//        parser ×10 ⇒ {rounds:10, until:'combat'}. BACKSTOP ONLY — whichever
//        seam/clock hits first ends it.
// Both clocks carry the FULL revert arm (buff AND the self-source bane_penalty
// te; enemy-cast Bane te rows carry a foreign source and are never matched).
const BLADE_WARD_AUTHORED_5E = '1 round';
const BLADE_WARD_AUTHORED_2024 = 'Concentration, up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)
const BLADE_WARD_CLOCK_5E = { rounds: 2 };

export async function handle(action, playerStats, campaignName, _mapName) {
    if (!playerStats) {
        console.error('[bladeWard] Missing playerStats — spell cast context was null');
        return { type: 'popup', payload: { type: 'automation_info', name: action?.name || 'Blade Ward', description: 'Failed to execute Blade Ward' } };
    }
    const auto = action.automation;
    const playerName = playerStats.name;
    const buffName = action.name;

    const { wasActive } = toggleBuff(
        playerName,
        buffName,
        { ...auto, effect: 'blade_ward' },
        campaignName
    );

    if (!wasActive) {
        // FACET 3 (D3): per-ruleset clock + te bytes (see file-header law block).
        const is2024Ruleset = (playerStats.rules || '5e') === '2024';
        const clock = is2024Ruleset ? clauseDurationClock(BLADE_WARD_AUTHORED_2024) : BLADE_WARD_CLOCK_5E;
        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'remove_active_buff', buffName },
            { type: 'remove_target_effect', effectKey: 'bane_penalty', source: playerName, target: playerName },
        ], campaignName, ...clock });

        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const effects = Array.isArray(storedEffects) ? [...storedEffects] : [];
        const bladeWardEffect = {
            target: playerName,
            effect: 'bane_penalty',
            source: playerName,
            displayLabel: 'Blade Ward',
            // D3: the pre-fix blanket 'concentration' stamp was FALSE for the
            // 5e row (concentration:false, '1 round'); 5e now rides the authored
            // non-concentrating byte, 2024 keeps the concentration stamp.
            duration: is2024Ruleset ? 'concentration' : BLADE_WARD_AUTHORED_5E,
        };
        const existingIndex = effects.findIndex(
            te => te.target === playerName && te.effect === 'bane_penalty' && te.source === playerName
        );
        if (existingIndex >= 0) {
            effects[existingIndex] = bladeWardEffect;
        } else {
            effects.push(bladeWardEffect);
        }
        writeTargetEffectsBucket(effects, campaignName, true);

        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            abilityName: buffName,
            description: `${buffName} activated — attackers subtract 1d4 from attack rolls against you`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[bladeWard] Error logging activation:', e); });
    } else {
        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const filtered = storedEffects.filter(te => !(te.target === playerName && te.effect === 'bane_penalty' && te.source === playerName));
        if (filtered.length !== storedEffects.length) {
            writeTargetEffectsBucket(filtered, campaignName, true);
        }
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: buffName,
            automationType: auto.type,
            description: wasActive
                ? `${buffName} expired`
                : `${buffName} activated — attackers subtract 1d4 from attack rolls against you`,
            automation: auto,
        },
    };
}
