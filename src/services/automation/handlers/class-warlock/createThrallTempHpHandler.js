import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { setTempHpOnKey } from '../buffs/tempHpService.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

// CLA-066: 2024 runtime shape — classes.json stores patron features FLAT
// under majors[].features (Warlock.subclasses=[]), so runtime
// class.subclass is `{ name }` only. Scan the automation-collected shape
// first (the collector flattens majors correctly), then raw feature lists
// including the flat major/subclass features.
function thrallFeatureMarkers(playerStats) {
    const automation = playerStats?.automation || {};
    const klasses = playerStats?.class || {};
    const subclass = klasses.subclass || {};
    return [
        ...(automation.specialActions || []),
        ...(automation.passives || []),
        ...(klasses.class_levels || []).flatMap(cl => cl.features || []),
        ...(subclass.class_levels || []).flatMap(cl => cl.features || []),
        ...(subclass.features || []),
        ...(klasses.major?.features || []),
    ];
}

function hasCreateThrallFeature(playerStats) {
    return thrallFeatureMarkers(playerStats).some(m =>
        m && (m.type === 'create_thrall' || m.effect === 'create_thrall_temp_hp' || m.name === 'Create Thrall')
    );
}

// CLA-066: canonical math is Warlock level + Charisma modifier — the old
// - floor((level-1)/2) fold produced 11 instead of 17 at lv14/+3.
function evaluateThrallTempHp(expr) {
    try {
        const result = new Function(`"use strict"; return (${expr})`)();
        // No-fallback law (B5-13 family / charter Class A — A14 roll-tail residual
        // wave, the A13 catch-arm guard below as template — this is its
        // arithmetic-arm twin): validate-first on the arithmetic RESULT. The
        // expression EVALUATED (new Function did not throw), but a corrupt/
        // non-finite face — a quoted string ("10"), a boolean, NaN (0 / 0), or
        // Infinity (1e999, which the old typeof/!isNaN gate ACCEPTED and the
        // caller wrote straight into the runtime store) — made the old
        // `return 0` FABRICATE a silent zero temp-HP value out of the defect:
        // a no-op that hid the corrupt expression. Refuse LOUDLY (the error
        // names the expression + the result face) and return null — the
        // caller's refusal grants nothing (zero writes, no log row). Finiteness,
        // not typeof — the family idiom. The roll is NEVER attempted on this
        // arm (the expression evaluated) — its RESULT is what gets refused.
        if (!Number.isFinite(result)) {
            console.error('[createThrallTempHp] temp HP expression evaluated to a non-finite value — refusing to fabricate a value:', expr, result);
            return null;
        }
        return Math.max(0, result);
    } catch (_e) {
        // If expression evaluation fails, try rolling
        const dieRoll = rollExpression(expr);
        // No-fallback law (B5-13 family / charter Class A — A13 roll-tail wave,
        // the A8 rollProtectiveFieldDie / rollPsionicDamage guards as template):
        // validate-first on the roll RESULT. The expression reached here because
        // it is NOT evaluable arithmetic (new Function threw); a face that is
        // ALSO unparseable as dice (garbage/junk text) makes rollExpression
        // return null, and the old `|| 0` tail FABRICATED a 0 temp-HP value out
        // of the defect — a silent no-op that hid the corrupt expression. A
        // null/invalid roll is refused LOUDLY here (the error names the
        // expression + the roll face) and returns null — the caller's refusal
        // grants nothing (developer guard: corrupt data is not a feature face,
        // zero writes, no log row).
        const rolledTotal = dieRoll?.total;
        if (!Number.isFinite(rolledTotal)) {
            console.error('[createThrallTempHp] temp HP expression is neither evaluable arithmetic nor rollable — refusing to fabricate a value:', expr, dieRoll);
            return null;
        }
        return rolledTotal;
    }
}

function findAberrantCompanion(cs) {
    return cs.creatures.find(c =>
        c.name && (
            c.name.includes('Aberrant Spirit') ||
            c.name.includes('Aberration') ||
            c.name.toLowerCase().includes('aberration')
        )
    );
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const featureName = action.name || 'Create Thrall';

    // Check if the feature is available (Warlock level 14+)
    if (!hasCreateThrallFeature(playerStats)) {
        return null;
    }

    // Resolve temp HP expression
    const tempHpExpression = auto.tempHpExpression || 'warlock level + CHA modifier';
    const level = playerStats.level || 1;
    const abilities = Array.isArray(playerStats.abilities) ? playerStats.abilities : [];
    // No-fallback law (B5-13 family / charter Class A — modifier-laundering
    // census, the summonSpiritHandler getWisdomModifier twin): the `|| 0` tail
    // LAUNDERED a missing/corrupt Charisma row into a finite 0, fabricating the
    // "warlock level + 0" grant that setTempHpOnKey writes to the companion as
    // a resolving temp-HP grant. The hasCreateThrallFeature gate above is the
    // feature's presence proof, so a non-finite here can ONLY be a corrupt
    // character sheet (the CHA row is fundamental) — validate-first, DIRECT-ROW
    // shape: Number()-normalize; non-finite → loud console.error + the face's
    // own refusal idiom (return null — grants nothing, zero writes, no log row;
    // the same null contract the corrupt-expression face rides). Rules-true
    // 0/negative CHA is finite and folds through byte-identical.
    const chaRow = abilities.find(a => a.name === 'Charisma');
    const chaMod = Number(chaRow?.bonus);
    if (!Number.isFinite(chaMod)) {
        console.error('[createThrallTempHp] Refusing Create Thrall temp-HP grant — the Charisma bonus is missing or corrupt (corrupt character row; never fabricate). Raw Charisma row:', playerStats.name, chaRow);
        return null;
    }

    const expr = tempHpExpression
        .replace(/warlock level/gi, level)
        .replace(/warlock_level/gi, level)
        .replace(/level/gi, level)
        .replace(/CHA modifier/gi, chaMod)
        .replace(/charisma modifier/gi, chaMod);

    const tempHp = evaluateThrallTempHp(expr);

    // null = corrupt-expression refusal (evaluateThrallTempHp logged the defect
    // loudly) — the turn-start re-arm grants nothing, zero writes. Explicit
    // face: null is a refusal, never a coercible 0.
    if (tempHp == null) {
        return null;
    }

    if (tempHp <= 0) {
        return null;
    }

    // Find the summoned companion in combat context
    const cs = await getCombatContext(campaignName);
    if (!cs || !cs.creatures) {
        return null;
    }

    // Look for the Aberrant Spirit companion
    const companion = findAberrantCompanion(cs);

    if (!companion) {
        return null;
    }

    // CLA-066: canonical `tempHp` runtime key (initiative/MonsterCard read
    // tempHp — the old `_<Name>_tempHp` key had zero consumers) +
    // replace-if-larger via tempHpService.
    const existing = Number(getRuntimeValue(companion.name, 'tempHp') || 0);
    const finalAmount = setTempHpOnKey(companion.name, 'tempHp', tempHp, campaignName);

    if (finalAmount <= existing) {
        // No increase — the summon-time stamp already stands; stay quiet
        // (turn-start re-arms are idempotent, no repeat popup/log spam).
        return null;
    }

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
    // the companion grant rides temp_hp with the family's canonical stamps
    // (targetName/amount/sourceName/description).
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: companion.name,
        amount: finalAmount,
        sourceName: featureName,
        description: `${featureName}: ${companion.name} gains ${finalAmount} Temporary Hit Points.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[createThrallTempHp] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName}: ${companion.name} gains ${finalAmount} Temporary Hit Points.`,
            automation: auto,
        },
    };
}
