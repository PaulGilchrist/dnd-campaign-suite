import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { addEntry } from '../../../ui/logService.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';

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
    const clock = clauseDurationClock(authoredDuration);
    if (!clock) {
        console.error(`[heroesFeast] Disk duration byte "${authoredDuration}" (action.spell.duration) does not parse to an authored >=1-minute duration — NO clock armed (MA-1215: never fabricate a duration)`);
    }
    return clock;
}

const HEROES_FEAST_BUFF_NAME = "Heroes' Feast";
const HEROES_FEAST_HP_KEY = 'heroesFeastHpMaxIncrease';

// BATCH-D (lane G12d, owner ruling 2026-11-30, G12c-5=A): the math is
// DISK-AUTHORED. BOTH heroes_feast rows (public/data/spells.json +
// 2024/spells.json, index "heroes-feast") author
// "hpMaxIncreaseExpression": "2d10", "slotLevel": 6, "maxTargets": 12 — the
// old hardcoded `const expr = '2d10'` / `|| 6` defaults were code-over-data
// twins of the fallbacks G12a/G12c killed in the healing.js builder arm.
// Payload plumbing (verified this lane): the collector route reaches handle()
// with the FULL builder row (healing.js 'heroes_feast' arm passes
// hpMaxIncreaseExpression/slotLevel/maxTargets verbatim); the spell-gate
// confirm route (useSimpleSpellHandlers heroesFeast spec) now forwards
// p.spell.automation — the same disk-row object G5's clock reads
// action.spell.duration from. A missing byte is LOUD and yields 0 (never a
// fabricated bump — MA-1215 idiom, sacredWeaponHandler G5 precedent).
function getHpMaxIncrease(auto, slotLevel) {
    const expr = auto.hpMaxIncreaseExpression;
    if (!expr) {
        console.error(`[heroesFeast] Missing disk automation.hpMaxIncreaseExpression byte — NO HP bump applied (both spells.json heroes-feast rows always author '2d10'; investigate the row)`);
        return 0;
    }
    const prof = 0;
    const amount = evaluateAutoExpression(expr, { level: slotLevel, proficiency: prof }, prof, slotLevel, slotLevel);
    // KEEP-FLAGGED (BATCH-D census): rolled-vs-average design point — NO disk
    // byte authors an average, so a failed/zeroed roll resolves to 11, the
    // mean of the disk-authored '2d10'. If the disk expression byte ever
    // changes, this average must be re-derived with it (never invent a new
    // constant silently).
    return typeof amount === 'number' && amount > 0 ? amount : 11;
}

// The paid slot rides spellSlotLevel when a lane forwards it (aid SP-127
// twin); otherwise the disk row's own slotLevel byte is the authority.
function resolveFeastSlotLevel(action, auto) {
    const slotLevel = action.spellSlotLevel || auto.slotLevel;
    if (!slotLevel) {
        console.error(`[heroesFeast] No slot level: neither spellSlotLevel nor the disk automation.slotLevel byte (both spells.json heroes-feast rows always author 6) is present — resolving the expression with NO slot level (MA-1215: never invent one)`);
    }
    return slotLevel;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const slotLevel = resolveFeastSlotLevel(action, auto);

    // BATCH-D (G12c-5=A): disk-authority read — both rows author
    // maxTargets: 12; absent is LOUD and passes through un-fabricated.
    const maxTargets = auto.maxTargets;
    if (!maxTargets) {
        console.error(`[heroesFeast] Missing disk automation.maxTargets byte on ${action.name} — target cap passed through undefined (both spells.json heroes-feast rows always author 12; investigate the row)`);
    }
    const hpIncrease = getHpMaxIncrease(auto, slotLevel);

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

    const auto = action.automation || {};
    const slotLevel = resolveFeastSlotLevel(action, auto);
    const hpIncrease = getHpMaxIncrease(auto, slotLevel);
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
