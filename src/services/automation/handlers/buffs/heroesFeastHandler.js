import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { addEntry } from '../../../ui/logService.js';
import { clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

// LANE G5 (owner ruling W2=A 2026-11-30 — getDuration RETIREMENT): the disk
// rows (public/data/spells.json AND public/data/2024/spells.json, index
// "heroes-feast") now author "duration": "24_hours" (was "Instantaneous" —
// the cold-disk byte edit this same change follows through). Data Authority:
// the JSON is the canonical authority and the book says the BENEFITS last 24
// hours ("These benefits last for 24 hours" / "which last for 24 hours"), the
// AGENTS.md Duration policy's own day-scale example. The clock is therefore
// DERIVED from the disk byte via the canonical parser — clauseCombatScoped
// Duration('24_hours') ⇒ {rounds:14400, until:sweepClassForRounds(14400)='
// longRest'}: ONLY a long rest sweeps the benefit early (initiative rolls and
// short rests never do), or the 14,400-round count matures, whichever seam
// hits first. The old code-stamped getDuration() word is DELETED — no legacy
// branch. Malformed/absent disk bytes are LOUD and arm NO fabricated clock
// (G4/MG-1215 idiom, dominateHandler.resolveDominateClock precedent).
function resolveFeastClock(authoredDuration) {
    const clock = clauseCombatScopedDuration(authoredDuration);
    if (!clock) {
        console.error(`[heroesFeast] Disk duration byte "${authoredDuration}" (action.spell.duration) does not parse to an authored >=1-minute duration — NO clock armed (MA-1215: never fabricate a duration)`);
    }
    return clock;
}

const HEROES_FEAST_BUFF_NAME = "Heroes' Feast";
const HEROES_FEAST_HP_KEY = 'heroesFeastHpMaxIncrease';

function getHpMaxIncrease(slotLevel) {
    const expr = '2d10';
    const prof = 0;
    const level = slotLevel || 6;
    const resolvedSlot = slotLevel || 6;
    const amount = evaluateAutoExpression(expr, { level, proficiency: prof }, prof, level, resolvedSlot);
    return typeof amount === 'number' && amount > 0 ? amount : 11;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const slotLevel = action.spellSlotLevel || 6;

    const maxTargets = auto.maxTargets || 12;
    const hpIncrease = getHpMaxIncrease(slotLevel);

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
            type: 'heroes_feast_target_selection',
            name: action.name,
            creatureTargets,
            maxTargets,
            hpIncrease,
            duration: action.spell?.duration,
            automation: auto,
        },
    };
}

export async function applyHeroesFeast(action, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const slotLevel = action.spellSlotLevel || 6;
    const hpIncrease = getHpMaxIncrease(slotLevel);
    const duration = action.spell?.duration;
    const clock = resolveFeastClock(duration);

    for (const targetName of targetNames) {
        const stored = getRuntimeValue(targetName, HEROES_FEAST_HP_KEY, campaignName);
        const currentIncrease = Number(stored) || 0;
        const newIncrease = currentIncrease + hpIncrease;
        setRuntimeValue(targetName, HEROES_FEAST_HP_KEY, newIncrease, campaignName);

        const storedCurrentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
        if (storedCurrentHp != null) {
            const currentHp = Number(storedCurrentHp);
            setRuntimeValue(targetName, 'currentHitPoints', Math.min(currentHp + hpIncrease, currentHp + hpIncrease), campaignName);
        }

        // LANE G5 (owner ruling W2=A 2026-11-30): the day-scale clock is now
        // DERIVED from the disk byte via the canonical parser (see the
        // file-header law block) — '24_hours' ⇒ {14400,'longRest'}: ONLY a
        // long rest sweeps the benefit early (initiative rolls and short
        // rests never do), or the count matures, whichever seam hits first.
        // Loud + NO clock on an unparseable/absent byte (never a fabricated
        // duration). The pre-fix ghost call (no rounds/no until) was an
        // immortal un-sweepable hold; the remove_heroes_feast_buff drain leg
        // (revertHpBuff) is the exact inverse of the HP bump above.
        if (clock) {
            addExpiration({ attackerName: playerStats.name, targetName, effects: [
                { type: 'remove_heroes_feast_buff', buffName: HEROES_FEAST_BUFF_NAME, hpKey: HEROES_FEAST_HP_KEY }
            ], campaignName, rounds: clock.rounds, until: clock.until });
        }

        const feastBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(feastBuffs) ? feastBuffs : [];
        const existingFeast = buffs.some(b => b.name === HEROES_FEAST_BUFF_NAME);
        if (!existingFeast) {
            buffs.push({
                name: HEROES_FEAST_BUFF_NAME,
                effect: 'heroes_feast',
                duration,
                sourceCharacter: playerStats.name,
                resistanceTypes: ['Poison'],
                conditionImmunity: ['Frightened', 'Poisoned'],
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: hpIncrease,
            isHealing: true,
            sourceName: playerStats.name,
            note: `${action.name} (+${hpIncrease} HP max)`,
        }).catch((e) => { console.error("[heroesFeast] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetNames.length} target(s) gained +${hpIncrease} HP maximum, Poison resistance, and Immunity to Frightened and Poisoned conditions from ${action.name}.`,
        },
    };
}
