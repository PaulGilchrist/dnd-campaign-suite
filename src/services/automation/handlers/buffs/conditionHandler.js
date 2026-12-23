import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import * as mapsService from '../../../maps/mapsService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { buildSaveDc } from '../../../automation/common/savePrompt.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { sweepClassForRounds } from '../../../rules/effects/expirationQueue.js';

function buildConditionAutoDefaults(auto) {
    const isChannelDivinity = auto.resourceCost === 'channel_divinity' || /channel divinity/i.test(String(auto.cost || ''));
    const gatedByChannelDivinityCharges = isChannelDivinity || auto.type === 'channel_divinity';
    const autoWithDefaults = {
        ...auto,
        // ?? not ||: an authored numeric saveDc: 0 must ride through to
        // buildSaveDc as 0 (savePrompt.js contract — numeric saveDc returns
        // as-is, never a truthiness demotion); only null/undefined take the
        // declared 'ability' default.
        saveDc: auto.saveDc ?? 'ability',
        saveAbility: auto.saveAbility || (isChannelDivinity ? 'CHA' : 'WIS'),
    };
    return { gatedByChannelDivinityCharges, autoWithDefaults };
}

async function resolveAttackerMapPosition(campaignName, _mapName, playerName) {
    if (!_mapName) return { mapData: null, attackerPos: null };
    try {
        const mapData = await mapsService.loadMapData(campaignName, _mapName);
        const attackerPlayer = mapData?.players?.find(p => p.name === playerName);
        return {
            mapData,
            attackerPos: attackerPlayer ? { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY } : null,
        };
    } catch (error) {
        console.warn('[conditionHandler] Attacker position unavailable:', error);
        return { mapData: null, attackerPos: null };
    }
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const { gatedByChannelDivinityCharges, autoWithDefaults } = buildConditionAutoDefaults(auto);
    const saveDc = buildSaveDc(autoWithDefaults, playerStats);
    const conditionName = auto.condition || 'frightened';
    const additionalCondition = auto.additionalCondition || null;
    const saveType = auto.saveType || 'WIS';
    const rangeFeet = rangeToFeet(auto.range) || 60;

    const chaMod = getAbilityModifier(playerStats.abilities, 'CHA');
    // CLA-303: RAW Turn Undead targets all chosen undead in range — data opts out
    // of the Abjure-Foes CHA cap via maxTargets:"all".
    const maxTargets = auto.maxTargets === 'all' ? Infinity : Math.max(1, chaMod);
    const maxTargetsText = Number.isFinite(maxTargets) ? maxTargets : 'all';

    const currentCharges = resolveChannelDivinityCharges(playerStats);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): the private resolver coerces a non-numeric
    // channelDivinityCharges bucket to NaN through Number(), and `NaN <= 0` is
    // FALSE — the gate below would PASS and the modal payload would carry NaN
    // into SetConditionModal's confirm spend. Guarded by gatedByChannelDivinity-
    // Charges (a non-CD condition never spends charges — currentCharges rides
    // null in its payload). The default leg is provably finite (authored
    // charges, guarded to 0 when absent — fixpass#1259), so non-finite can ONLY
    // be a corrupt stored bucket.
    // Refuse loudly naming the defect, ZERO writes, no refusal-log row. Finiteness,
    // not typeof.
    if (gatedByChannelDivinityCharges && !Number.isFinite(currentCharges)) {
        console.error('[conditionHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name);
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

    if (gatedByChannelDivinityCharges && currentCharges <= 0) {
        // W13=A refusal row (popup kept): <feature-slug>_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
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

    const cs = await getCombatContext(campaignName);
    const durationRounds = resolveDurationRounds(auto);

    const { mapData, attackerPos } = await resolveAttackerMapPosition(campaignName, _mapName, playerStats.name);

    let monsters = [];
    try {
        monsters = await loadMonsters();
    } catch (error) { console.error('[conditionHandler] Monsters unavailable:', error); }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} activated — ${saveType} save DC ${saveDc}, up to ${maxTargetsText} targets within ${rangeFeet} ft.`,
     }).catch((e) => { console.error("[conditionHandler:log-error]", e); });

    return {
        type: 'modal',
        modalName: 'setCondition',
        payload: {
            combatSummary: cs,
            attackerName: playerStats.name,
            attackerPos,
            saveDc,
            campaignName,
            mapData,
            monsters,
            channelDivinityCharges: gatedByChannelDivinityCharges ? currentCharges : null,
            featureName: action.name,
            conditionName,
            additionalCondition,
            saveType,
            rangeFeet,
            maxTargets,
            durationRounds,
            expirationUntil: resolveExpirationUntil(durationRounds),
         },
     };
}

function resolveChannelDivinityCharges(playerStats) {
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges');
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    // B5-13 no-fallback guard (fixpass#1259): the retired `?? 2` default
    // FABRICATED 2 Channel Divinity uses on any row that authors none — levels
    // the book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd)
    // received a fake grant. Absent authorship is a corrupt row, not a grant:
    // loud console.error + honest absence (max 0 → the exhaustion gate refuses
    // with no_channel_divinity_charges, zero writes). Never fabricate.
    if (authoredCharges == null) {
        console.error('[conditionHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
    }
    const maxCharges = authoredCharges == null ? 0 : authoredCharges;
    return storedCharges != null ? Number(storedCharges) : maxCharges;
}

function resolveDurationRounds(auto) {
    const lower = (auto.duration || '').toLowerCase();
    if (lower.startsWith('1_minute')) return 10;
    if (lower.startsWith('until_end_of_next_turn')) return 2;
    const match = lower.match(/(\d+)_round/);
    if (match) return parseInt(match[1], 10);
    return undefined;
}

// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6 seconds):
// the class derivation routes through the UNIVERSAL ELAPSED-TIME LADDER
// single source sweepClassForRounds (expirationQueue.js; lane C dedupe of
// this fix#36-era local ladder — equivalence: every count this parser emits
// is 2, 10, or N_round): '1_minute' → 10 rounds is a ≥1-MINUTE <1-hour
// authored duration ⇒ 'combat' (Turn Undead/Abjure Foes frightened — disk
// 2024/classes.json author exactly '1_minute') — the expiration entry
// SetConditionModal adds from these payload bytes carries the marker, so a
// new initiative roll, short rest, or long rest drains it even before the
// count matures. CONVERGENCE NOTE (lane C): a hypothetical ≥600-round count
// ('600_round'-style authored row) now classes to 'rest'/'longRest' instead
// of the old blanket 'combat' — law-true, no such disk row exists today.
// Sub-minute counts ('until_end_of_next_turn' → 2, 'N_round' < 10) stay
// plain finite L1–4 clocks with NO marker (clauseDurationRounds precedent,
// zoneDurationClock.js), and rows with NO parsed count (Nature's Wrath
// restrained — no authored duration byte at all) never fabricate a
// boundary: the payload normalizes the ladder's undefined to null.
function resolveExpirationUntil(durationRounds) {
    return sweepClassForRounds(durationRounds) ?? null;
}
