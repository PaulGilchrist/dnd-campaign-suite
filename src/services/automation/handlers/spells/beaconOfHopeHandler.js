import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const spell = action.spell || {};

    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the retired `|| 3` tail FABRICATED Beacon of Hope's base slot onto a
    // corrupt cast row (no paid slot, no disk level) and forwarded it into the
    // target-selection payload. Validate-first (== null — a legal level 0 flows
    // through), loud console.error naming the defect + the corrupt row, honest
    // refusal (null — console-only per the B3-1/A5 family shape), zero writes,
    // no popup.
    if (action.spellSlotLevel == null && spell.level == null) {
        console.error(`[beaconOfHopeHandler] handle: refusing cast — no slot level resolves (action.spellSlotLevel and spell.level both missing); corrupt cast row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }

    const rangeFt = rangeToFeet(auto.range || spell.range || '30 feet');

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'beacon_of_hope_target_selection',
            name: action.name,
            creatureTargets,
            range: auto.range || spell.range || '30 feet',
            rangeFt,
            slotLevel: action.spellSlotLevel || spell.level,
            attackerPos,
            automation: auto,
        },
    };
}

function logBeaconOfHopeCast(campaignName, casterName, action, targetNames, now) {
    const targetList = targetNames.join(', ');
    // Class C #1183 (S120 — the log-side LEVEL twin of #1178's S112 casting_time face
    // below; #1072 slot-level lineage): the retired `|| 3` tail FABRICATED Beacon of
    // Hope's level 3 onto both log rows of a corrupt row. Envelope check (#1178's S112
    // census, re-verified at current bytes): the picker-confirm envelope carries the
    // spellbook row NESTED (useSimpleSpellHandlers applySpell → { name, spell:
    // pending.spell }), the spellbook row is a DISK clone (remapSpellRow cloneDeep),
    // and disk authors level 3 in BOTH rulesets → corrupt-only (the bless REPORT class
    // does NOT apply). Validate-first (== null — a legal level 0 flows through,
    // mirroring the handle() slot-level guard); both log rows omit spellLevel (honest
    // absence — LogSpellEntry renders an empty level slot); the effect application is
    // unaffected (log-only field — the bane valve). The pinned field-read contract
    // (spellSlotLevel is deliberately NOT consulted on the log side) is untouched by
    // guarding the default.
    const spellLevel = action.spell?.level;
    if (spellLevel == null) {
        console.error('[beaconOfHopeHandler] logBeaconOfHopeCast: cast row carries no level — cast + summary log rows omit spellLevel (honest absence; no fabricated 3). Effect application unaffected.');
    }
    // Class C #1178 (S112 — the #1171 S91 F-2 casting_time family): the retired
    // `|| '1 action'` tail FABRICATED the cast's casting time onto both log rows
    // of a corrupt row. Envelope check (the #1151 bless lesson, applied first):
    // the production picker-confirm lane envelope carries the spellbook row NESTED
    // (useSimpleSpellHandlers applySpell → { name, spell: pending.spell, ... }),
    // and both enrichers clone the DISK row — both rulesets author casting_time
    // (5e '1 action' / 2024 'Action') → the field is present on EVERY healthy
    // cast; the tail was corrupt-only (the bless REPORT class does NOT apply —
    // this reads the nested disk row, not an unstamped envelope key).
    // Validate-first: loud guard; both log rows omit castingTime (honest absence
    // — LogSpellEntry renders an empty slot); the effect application is unaffected
    // (log-only field — the #1151[b] bane valve). The sibling spellLevel `|| 3` face
    // was guarded in #1183/S120 (the level guard above).
    const castingTime = action.spell?.casting_time;
    if (!castingTime) {
        console.error('[beaconOfHopeHandler] logBeaconOfHopeCast: cast row carries no casting_time — cast + summary log rows omit castingTime (honest absence; no fabricated "1 action"). Effect application unaffected.');
    }

    addEntry(campaignName, {
        type: 'spell',
        characterName: casterName,
        targetName: targetNames[0],
        targets: targetNames,
        spellName: 'Beacon of Hope',
        spellLevel,
        castingTime,
        description: `${casterName} casts Beacon of Hope on ${targetList}. Targets gain advantage on WIS saves and death saves, and regain maximum HP from healing.`,
        timestamp: now,
    }).catch((e) => { console.error('[beaconOfHope] Error logging cast:', e); });

    addEntry(campaignName, {
        type: 'spell',
        characterName: casterName,
        targetName: targetNames[0],
        targets: targetNames,
        spellName: 'Beacon of Hope',
        spellLevel,
        castingTime,
        description: `Beacon of Hope cast: ${targetNames.length} creature(s) affected.`,
        timestamp: now,
    }).catch((e) => { console.error('[beaconOfHope] Error logging summary:', e); });
}

export async function applyBeaconOfHopeEffect(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? [...storedEffects] : [];
    const casterName = playerStats.name;

    const effectDef = getEffectDefinition('beacon_of_hope');
    const effectLabel = effectDef?.label || 'Beacon of Hope';

    const reasons = [];
    const now = Date.now();

    for (const targetName of targetNames) {
        const existing = effects.find(te => te.target === targetName && te.effect === 'beacon_of_hope');
        if (existing) continue;

        const reason = {
            name: effectLabel,
            caster: casterName,
            timestamp: now,
            duration: 'concentration',
        };
        reasons.push(reason);

        effects.push({
            target: targetName,
            effect: 'beacon_of_hope',
            label: effectLabel,
            caster: casterName,
            duration: 'concentration',
            reasons: [reason],
        });
    }

    if (reasons.length > 0) {
        writeTargetEffectsBucket(effects, campaignName, true);
        logBeaconOfHopeCast(campaignName, casterName, action, targetNames, now);
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Beacon of Hope',
            description: `${targetNames.length} of ${targetNames.length} target(s) affected by Beacon of Hope.`,
        },
    };
}
