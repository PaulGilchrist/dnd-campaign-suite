import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Maze
// authored 'Up to 10 minutes' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 10 minutes' ⇒ canonical parser ×10 ⇒ {rounds:100,
// until:'combat'} (drains at a new initiative roll, short rest, OR long rest;
// matures at +100 — whichever seam hits first). BACKSTOP ONLY — CONCENTRATION
// remains the primary ender (clearPendingExpirations, concentrationService.js:289,
// untouched); the DC-20 Intelligence (Investigation) escape lane is the RAW
// early ender; first seam wins.
const MAZE_BACKSTOP_AUTHORED_DURATION = 'Up to 10 minutes'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

function mazePopup(name, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            description,
        },
    };
}

function getMazeEffects() {
    return (getRuntimeValue('campaign', 'targetEffects') || []).filter(te => te.effect === 'maze');
}

// isCreatureTrappedInMaze: DEAD EXPORT — REMOVED 2026-11-30 (owner ruling
// W7=A, trapped-check retirement sweep). Zero non-test callers repo-wide and
// unused inside this module (isMazeBlocked below reads getMazeEffects()
// directly; handle() inlines its own filter). Fourth of the trapped-twin dead
// set (banishment/forcecage/imprisonment/maze); its tests were removed at
// #1916/#1927/#1875-era, the export follows here.

/**
 * True when an attack/effect between attacker and target must be blocked by
 * a Maze barrier. Allowed only when both are inside the same maze or
 * both are outside any maze.
 */
export function isMazeBlocked(attackerName, targetName, _campaignName) {
    if (!attackerName || !targetName) return false;
    const mazeEffects = getMazeEffects();
    if (mazeEffects.length === 0) return false;

    const attackerTrapped = mazeEffects.some(te => te.target === attackerName);
    const targetTrapped = mazeEffects.some(te => te.target === targetName);

    if (!attackerTrapped && !targetTrapped) return false;
    if (attackerTrapped && targetTrapped) {
        // Both trapped — allowed only if they share the same maze (same source)
        const attackerSources = mazeEffects
            .filter(te => te.target === attackerName)
            .map(te => te.source);
        return !mazeEffects.some(te => te.target === targetName && attackerSources.includes(te.source));
    }
    return true;
}

/**
 * Maze spell handler (2024 ruleset).
 * Mechanics (owner ruling W10 2026-11-30 — textbook reading):
 * - 60-foot range, single target you can see
 * - Target is banished to a labyrinthine demiplane for the duration
 * - Target remains there for the duration or until it escapes
 * - When it is the creature's TURN, it can use its action to Study: a DC 20
 *   Intelligence (Investigation) check. On success it escapes, and the spell ends.
 * - Otherwise the maze ends when the caster's concentration ends or when the
 *   duration of 10 minutes ends.
 * - On escape or when the spell ends: target reappears in the space it left
 *   (or the nearest unoccupied space)
 * - Concentration, up to 10 minutes
 * - No attack roll, no save on cast — the banishment is automatic (unlike banishment which requires a save)
 *
 * Note: The 2024 Maze spell does NOT require a saving throw on cast. The target
 * is simply banished. The DC 20 INT (Investigation) reroll the engine runs at
 * the badge/initiative seam is the OPPORTUNISTIC modeling of the on-turn Study
 * action — copy must never present it as the ONLY way out: concentration loss
 * and the 10-minute duration end the maze too.
 */

function hasSense(casterSenses, senseName) {
    return casterSenses.some(s => String(s.name || s.type || '').toLowerCase() === senseName);
}

function isTargetInvisibleButUnseen(targetCreature, casterCreature) {
    const targetInvisible = targetCreature.conditions?.some(c => {
        const cStr = typeof c === 'object' ? String(c.key || c) : String(c);
        return cStr.toLowerCase() === 'invisible';
    });
    const casterSenses = casterCreature?.senses || [];
    const hasTruesight = hasSense(casterSenses, 'truesight');
    const hasBlindsight = hasSense(casterSenses, 'blindsight');
    return targetInvisible && !hasTruesight && !hasBlindsight;
}

async function applyMazeBanishment({ campaignName, casterName, action, targetName, casterCreature, playerStats, cs }) {
    // Maze doesn't require a save — the target is simply banished
    // Store spell last attack for rollback tracking
    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        // B2-3 (owner ruling): NO saveType — Maze grants no saving throw
        // (SRD-verified), so the stamp carries saveType: null. Counterspell's
        // spell-event recognition gates on rollType 'spell-save', NOT saveType
        // (monsterSpellReflection.spellOriginLastAttack), so the stamp stays
        // recognizable. Do not re-add a fabricated save type; the shared
        // storeSpellLastAttack missing-saveType warn is the expected, honest
        // consequence for this no-save caster.
        // D1 (charter auto-wave 2026-12-20): NO saveDc either — the caster's
        // spell-save DC was a save-claim remnant on this no-save spell (Maze's
        // only DC is the fixed 20 escape check). Counterspell recognition is
        // UNAFFECTED: the rollType 'spell-save' leg carries it, and the
        // saveType+saveDc identity leg is already dead while saveType is null.
        // The caller asserts NO save claim; the stamp's saveDc: 0 + the shared
        // stamper's loud "saveDc is missing" warn are the pinned fallback shape
        // for a no-save caster — the same honest class as the saveType warn.
        // Do not re-add a DC here.
        attackScope: 'single',
    });

    // Owner ruling 5.1 (2026-12-21, #12 audit-confirmed): record the target
    // in the Counterspell-recognizable stamp as an EFFECT record — Maze DOES
    // affect (it imprisons: the target is Incapacitated). Mirrors the fleet's
    // saveless-application ledger shape (powerWordStunHandler.js:28 /
    // ottosDanceHandler.js 5e lane — the proven shape for an effect applied
    // with no save rolled): the entry's payload IS the applied condition,
    // roll/total 0 — no roll exists at cast time. Maze was the LAST
    // storeSpellLastAttack lane with no target face at all (every sibling
    // records via this ledger) — the #12 gap: Counterspell's
    // rollbackSpellEffects undid NOTHING over the empty affectedTargets while
    // the log claimed the spell was countered. NOT a save claim — B2-3
    // no-save-no-claim: the cast logs stay the two rows below (ability_use +
    // condition), ZERO save_result rows, and the rollback log never surfaces
    // a save. The entry's saveResult:'failure' is the ledger's inert field —
    // the rollback reads ONLY conditions/appliedDamage from it, no log line
    // surfaces it, and the stamp carries NO top-level targetName/saveResult,
    // so the save-outcome readers (mindCorrosion MonsterCardHelpers.js:1691,
    // countercharm :35, damageReduction :1184) stay inert. The recomputed
    // affectedTargets ['Goblin'] + statusEffects ['incapacitated'] are what
    // rollbackSpellEffects reads to UNDO the banishment (condition removal +
    // maze targetEffect clear) — closing the false "countered" claim.
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['incapacitated'],
        appliedDamage: 0,
    });

    // Apply maze target effect to track the banishment
    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    // Remove any existing maze effect on this target from this caster
    const otherEffects = targetEffects.filter(
        te => !(te.target === targetName && te.effect === 'maze' && te.source === casterName)
    );
    const mazeEffect = {
        effect: 'maze',
        target: targetName,
        source: casterName,
        dc: 20, // Fixed DC for escape check per spell description
        duration: 'Concentration, up to 10 minutes',
        concentration: true,
    };
    writeTargetEffectsBucket([...otherEffects, mazeEffect], campaignName);

    // Store maze metadata for escape trigger tracking
    setRuntimeValue(targetName, 'mazeData', {
        casterName,
        dc: 20, // Fixed DC 20 for INT (Investigation) Study action
        timestamp: Date.now(),
    }, campaignName);

    // Apply incapacitated condition (target is effectively removed from combat)
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'incapacitated');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'incapacitated'], campaignName);

    // Store condition metadata — the escape is a DC 20 Intelligence
    // (Investigation) check (B2-3 SRD trace + this lane's own success log),
    // so the badge meta must roll the INT bonus. D1 (charter auto-wave
    // 2026-12-20): was 'wis' — buildRuntimeConditions (displayCreatureUtils.js)
    // reads meta.ability, so the Incapacitated badge rolled a WIS save bonus
    // against an INT check. Do not re-add a WIS face to this no-save escape.
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        incapacitated: {
            ...(existingMeta.incapacitated || {}),
            dc: 20,
            ability: 'int',
        },
    }, campaignName);

    // Track for expiration cleanup
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'incapacitated' },
        { type: 'remove_target_effect', effectKey: 'maze', target: targetName, source: casterName },
    ], campaignName, ...clauseDurationClock(MAZE_BACKSTOP_AUTHORED_DURATION) });

    // Track concentration
    if (casterCreature) {
        // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration DC
        // IS the caster's spell-save DC (the cached builder value — 8 + PB +
        // spellcasting-ability mod), never the app-invented 8+PB+CON formula that
        // drops the spellcasting-ability modifier. Class A (gated item 2): the
        // retired `|| 2` proficiency tail FABRICATED a DC on a corrupt row — loud
        // refusal + skip the stamp.
        const concentrationDc = playerStats.spellAbilities?.saveDc;
        if (!concentrationDc) {
            console.error('[maze] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
        } else {
            addConcentration(cs, casterName, action.name, concentrationDc);
        }
    }

    // Log to campaign journal
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}! ${targetName} is banished to a labyrinthine demiplane.`,
    }).catch((e) => { console.error("[maze] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Incapacitated',
        reason: action.name,
        note: `${targetName} is Incapacitated by ${action.name} (banished to a labyrinthine demiplane). On its turn, the target can use its action to Study — a DC 20 Intelligence (Investigation) check — to try to escape. The maze also ends when the caster's concentration ends or the 10-minute duration expires.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[maze] Error:", e); });

    // B2-3 (owner ruling): NO save_result row — Maze grants no saving throw,
    // so there is no save outcome to log. The former row fabricated a failed
    // WIS save ('save-maze') on every cast. The ability_use + condition rows
    // above are the complete honest trail; the escape lane logs its own INT
    // (Investigation) outcome at the badge seam (save-maze-escape). Do not
    // re-add a save row for this no-save spell.
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return mazePopup(action.name, `No creatures in combat. ${action.name} has no effect.`);
    }

    const casterName = playerStats.name;

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;

    if (!targetName) {
        return mazePopup(action.name, `No target selected. ${action.name} has no effect.`);
    }

    const targetCreature = cs.creatures.find(c => c.name === targetName);
    if (!targetCreature) {
        return mazePopup(action.name, `Target "${targetName}" not found in combat. ${action.name} has no effect.`);
    }

    const casterCreature = cs.creatures.find(c => c.name === casterName);

    // Check if target is invisible and caster doesn't have truesight/blindsight
    if (isTargetInvisibleButUnseen(targetCreature, casterCreature)) {
        return mazePopup(action.name, `${targetName} is invisible. You can't see the target. ${action.name} has no effect.`);
    }

    await applyMazeBanishment({ campaignName, casterName, action, targetName, casterCreature, playerStats, cs });

    return mazePopup(action.name, `${targetName} is banished to a labyrinthine demiplane and is Incapacitated. On its turn, ${targetName} can use its action to Study — a DC 20 Intelligence (Investigation) check — to try to escape. The maze also ends when the caster's concentration ends or the 10-minute duration expires.`);
}

export function removeMazeEffect(targetName, sourceName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? storedEffects : [];
    const existing = effects.find(te => te.effect === 'maze' && te.target === targetName && te.source === sourceName);
    if (!existing) return null;

    writeTargetEffectsBucket(effects.filter(te => !(te.effect === 'maze' && te.target === targetName && te.source === sourceName)), campaignName);
    return existing;
}
