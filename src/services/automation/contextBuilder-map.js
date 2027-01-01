import { getCombatContext, getTargetFromAttacker } from '../rules/combat/damageUtils.js';
import * as mapsService from '../maps/mapsService.js';
import { loadNPCs } from '../npcs/npcsService.js';
import { computeRangeEffect, computeMeleeProximityEffect, getDistanceFeet, isHostileNPC, getNearestPlacedItem, rangeToFeet } from '../rules/combat/rangeValidation.js';
import { computeCover, coverObstacleWalls } from '../rules/combat/coverService.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getWolfAdvantageAgainst } from '../combat/auras/wolfAuraUtils.js';
import { getDuplicityAdvantageAgainst } from '../combat/auras/duplicityAuraUtils.js';
import { getLionDisadvantageAgainst } from '../combat/auras/lionAuraUtils.js';
import { hasAuraOfProtection, getAuraRangeFromStats } from '../combat/auras/auraOfProtection.js';
import { isWithinRange } from '../rules/combat/rangeCheck.js';
import { resolveMeleeReachBonus } from '../character/featRangeService.js';
import { consumeDeclaredManeuverReach, isMeleeWeaponAttack } from './handlers/class-fighter-rogue/maneuverDeclarationStore.js';
import { buildAttackContextSync } from './contextBuilder-sync.js';

export function buildAttackContext({ attack, playerStats, campaignName, mapName, conditionAttackMode, featRangeEffects, opts }) {
    if (!mapName) {
        // S252 F1 — the gridless face: the melee-reach gate does not exist
        // here, so there is no reach to extend — but the declaration must
        // STILL be consumed and the rolled die transferred to the
        // declared-die sticky (the book's damage clause — "If you hit, you
        // add the superiority die to the attack's damage roll" — is
        // map-independent). Melee-gated: a ranged attack never consumes.
        if (isMeleeWeaponAttack(attack)) {
            consumeDeclaredManeuverReach(playerStats.name, campaignName);
        }
        return buildAttackContextSync(attack, playerStats, campaignName, conditionAttackMode, opts);
    }

    const basePromise = buildAttackContextSync(attack, playerStats, campaignName, conditionAttackMode, opts);

    return Promise.all([
        basePromise,
        mapsService.loadMapData(campaignName, mapName),
        loadNPCs(campaignName),
    ]).then(([base, mapData, npcEnvelope]) => {
        // Wire contract: GET /api/campaigns/:campaign/npcs resolves the WRAPPED
        // envelope { npcs:[...] } (jsonEntityCrud.js:49 responseWrapper) — unwrap at
        // arrival. #1181: applyMeleeProximity called .find on the envelope (TypeError).
        // ?? [] guards only the degraded/campaign-missing edge; server loadOrInit ensures an array.
        const npcs = npcEnvelope?.npcs ?? [];
        const attackerPlayer = mapData?.players?.find(p => p.name === playerStats.name);
        if (!attackerPlayer) return base;

        return getCombatContext(campaignName).then(async cs => {
            const targetPos = resolveTargetPosition(mapData, cs, playerStats.name, attackerPlayer);

            if (base.forcedMode === undefined) {
                await applyMapAuraMode(base, playerStats, campaignName, mapData, targetPos);
            }

            const numericRange = rangeToFeet(attack.range) || 0;
            const isRanged = numericRange > 8;
            const feats = applyDeclaredManeuverReach(
                applyElementalAttunementReach(resolveMeleeReachBonus(featRangeEffects || { ignoresMeleeDisadvantage: false, ignoresLongRangeDisadvantage: false, rangeMultiplier: 1, spellRangeBonus: 0 }, attack), attack, playerStats, campaignName),
                attack, playerStats, campaignName);

            const effectiveRangeBonus = computeIllusionRangeBonus(playerStats, attack, numericRange, feats);

            if (targetPos) {
                applyRangeEffect({ base, attack, attackerPlayer, targetPos, isRanged, effectiveRangeBonus, feats });
            }

            if (!base.isAutoMiss && targetPos) {
                await applyCoverModifiers({ base, attack, attackerPlayer, targetPos, mapData, playerStats, campaignName, isRanged });
            }

            if (isRanged && !base.isAutoMiss) {
                applyMeleeProximity(base, attackerPlayer, mapData, npcs, feats);
            }

             // Resolve accumulated map-based adv/dis counts
            resolveMapMode(base);

            return base;
        });
    })
        .catch(() => basePromise);
}

function computeIllusionRangeBonus(playerStats, attack, numericRange, feats) {
    // Improved Illusions: only apply range bonus to Illusion spells with range 10+ feet
    const hasImprovedIllusions = playerStats.automation?.passives?.some(p => p.type === 'improved_illusions');
    const isIllusionSpell = attack.school && attack.school.toLowerCase() === 'illusion';
    if (hasImprovedIllusions && isIllusionSpell && numericRange >= 10) {
        return (feats.spellRangeBonus || 0) + 60;
    }
    return feats.spellRangeBonus || 0;
}

// B3 (fixpass#1137) — Elemental Attunement REACH (PHB 2024 pp.106-107, Warrior of the
// Elements lv3): "When you make an Unarmed Strike, your reach is 10 feet greater than
// normal, as elemental energy extends from you." The grant is RUNTIME-gated (only while
// the elementalAttunementActive flag is set — the B2-landed activation) and UNARMED-scoped,
// so it rides the attack-context build here rather than the static featRangeEffects lane
// (computeFeatRangeEffects is memoized on playerStats and cannot see a mid-combat flag
// flip). Reach bonuses do not stack in this app — resolveMeleeReachBonus takes the MAX of
// the grants — so EA follows the same convention (Math.max), never an additive over-grant.
export function applyElementalAttunementReach(feats, attack, playerStats, campaignName) {
    if (attack?.weaponType !== 'unarmed') return feats;
    if (!getRuntimeValue(playerStats.name, 'elementalAttunementActive', campaignName)) return feats;
    return { ...feats, meleeReachBonus: Math.max(feats.meleeReachBonus || 0, 10) };
}

// S252 F1 — declared-maneuver reach (2014 PHB Lunging Attack declaration lane,
// maneuverDeclaration.js). BOOK: "increase your reach for that attack by 5
// feet" — the extension composes into the melee-reach gate's feats BELOW
// (computeRangeEffect reads meleeReachBonus), so a declared attack at 9-13 ft
// no longer auto-misses. ADDITIVE on top of the resolved reach, unlike the
// Elemental Attunement Math.max above: the max convention exists because the
// feat/EA grants are competing SET-VALUE reaches ("your reach is 10 feet");
// Lunging Attack's book text is an explicit INCREMENT on whatever reach the
// attack already has (EA reach 10 + declared 5 = 15 for the declared attack).
// Melee weapon attacks only (the canonical discriminator,
// isMeleeWeaponAttack); the consume leg clears the stamp per-attack ("for that
// attack" — an Extra Attack's second swing rebuilds context after the first
// resolved and finds the stamp gone) and transfers the rolled die to the
// declared-die sticky for the damage fold. Idempotent across the damage-phase
// ctx rebuild (the stamp is gone after the first build).
export function applyDeclaredManeuverReach(feats, attack, playerStats, campaignName) {
    if (!isMeleeWeaponAttack(attack)) return feats;
    const reachFeet = consumeDeclaredManeuverReach(playerStats.name, campaignName);
    if (reachFeet == null) return feats;
    return { ...feats, meleeReachBonus: (feats.meleeReachBonus || 0) + reachFeet };
}

function resolveMapMode(base) {
    if (base.forcedMode !== undefined) return;
    // Auras are resolved by applyMapAuraMode (apply-model — an aura APPLIES its
    // effect; no cancel), so no aura count remains here to offset them. Only the
    // map's own range + melee-proximity disadvantage rides this fold: with no
    // advantage source left, any disadvantage forces the mode.
    const totalMapDis = (base._rangeDis || 0) + (base._meleeDis || 0);
    if (totalMapDis > 0) {
        base.forcedMode = 'disadvantage';
    }
}

// Cover level values mirror COVER in rules/combat/coverService.js
const COVER_LEVEL_BY_TYPE = {
    half: 'half',
    threequarter: 'threeQuarter',
    threequarters: 'threeQuarter',
    full: 'full',
};

function getIgnorableCoverLevels(passive) {
    if (!passive?.coverTypes?.length) return ['half', 'threeQuarter'];
    return passive.coverTypes
        .map(t => COVER_LEVEL_BY_TYPE[String(t).toLowerCase().replace(/[^a-z]/g, '')])
        .filter(Boolean);
}

function getAuraSourceForSmiteCover(playerStats, mapData) {
    if (!mapData?.players?.length) return null;
    return mapData.players.find(p => hasAuraOfProtection(playerStats) && p.name === playerStats.name) || null;
}

async function checkInAuraOfProtection(auraSource, targetName, playerStats) {
    // The aura's RANGE belongs to Aura Expansion (paladin lv18: "Your Auras are now
    // a 30-foot Emanation"; base 10 ft) — NOT Aura of Protection. Delegate to the
    // canonical resolver getAuraRangeFromStats (combat/auras/auraOfProtection.js),
    // mirroring the book-true MonsterCardModal sibling (Aura Expansion ? 30 : 10).
    // The old `hasAuraOfProtection ? 30 : 10` checked the WRONG passive AND was
    // provably always 30 — the aura-source gate above already requires Aura of
    // Protection — so a base paladin (Aura of Protection + Smite of Protection lv15,
    // no Aura Expansion lv18) was over-granted 30 ft of cover instead of 10 ft.
    const auraRange = getAuraRangeFromStats(playerStats);
    return await isWithinRange(auraSource.name, targetName, auraRange);
}

function hasBulwarkCoverAgainst(mapData, targetName) {
    if (!mapData?.players) return false;
    return mapData.players.some(player => {
        if (!getRuntimeValue(player.name, 'bulwarkOfForceActive')) return false;
        const bulwarkTargets = getRuntimeValue(player.name, 'bulwarkOfForceTargets') || [];
        return bulwarkTargets.includes(targetName);
    });
}

async function hasSmiteOfProtectionCover(playerStats, mapData, targetName, campaignName) {
    const smiteCoverActive = getRuntimeValue(playerStats.name, 'smiteOfProtectionActive', campaignName);
    if (!smiteCoverActive) return false;
    const auraSource = getAuraSourceForSmiteCover(playerStats, mapData);
    if (!auraSource) return false;
    return await checkInAuraOfProtection(auraSource, targetName, playerStats);
}

function resolveTargetPosition(mapData, cs, attackerName, attackerPlayer) {
    if (!cs) return null;
    const target = getTargetFromAttacker(cs, attackerName);
    if (!target) return null;
    const targetPlayer = mapData?.players?.find(p => p.name === target.name);
    if (targetPlayer) return { gridX: targetPlayer.gridX, gridY: targetPlayer.gridY };
    const targetNpc = mapData?.placedItems?.length
        ? getNearestPlacedItem(mapData.placedItems, target.name, { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY })
        : null;
    if (targetNpc) return { gridX: targetNpc.gridX, gridY: targetNpc.gridY };
    return null;
}

// Apply-model aura resolution (adjudication 2026-12-27 item 1 — sync-lane parity).
// The map lane's old count-and-cancel (accumulateAuraCounts + resolveMapMode's
// tie fold: 1 advantage aura + 1 disadvantage aura → no mode) was APP-INVENTED —
// the book has NO aura-cancel concept. BOOK-TRUE apply model: an aura APPLIES its
// stated effect to creatures in range; two auras of the SAME type do not
// double-apply (the effect is applied once) and do NOT cancel each other.
// Resolver order mirrors the sync lane's resolveAttackModeResolvers aura leg
// (wolf → duplicity → lion) FIRST MATCH WINS — identical to the book-true
// reference lane contextBuilder-sync.js resolveWolfAura/resolveDuplicityAura/
// resolveLionAura, which also thread an advantageReason (attribution parity).
// When the target has no map position, aura checks fall back to skipRangeCheck mode.
async function applyMapAuraMode(base, playerStats, campaignName, mapData, targetPos) {
    const auraOpts = targetPos
        ? { targetPos, attackerName: playerStats.name, campaignName, mapData }
        : { attackerName: playerStats.name, campaignName, mapData, skipRangeCheck: true };
    // Wolf threads its target axis (owner ruling 2026-11-03 — prose parity:
    // "advantage … against any enemy of yours within 5 feet of you [the
    // bearer]"; wolfAuraUtils.js measures bearer↔target and gates target
    // hostility). targetPos still selects measured-vs-skip lane-side; the
    // util resolves positions by name via isWithinRange. Duplicity keeps the
    // original auraOpts (source semantics).
    const wolfOpts = targetPos
        ? { targetPos, attackerName: playerStats.name, targetName: base.targetName, campaignName, mapData }
        : { attackerName: playerStats.name, targetName: base.targetName, campaignName, mapData, skipRangeCheck: true };
    const wolfResult = await getWolfAdvantageAgainst(wolfOpts);
    if (wolfResult.advantage) {
        base.forcedMode = 'advantage';
        base.advantageReason = targetPos
            ? `Wolf rage aura — enemy of raging ${wolfResult.source} within 5 ft`
            : `Wolf rage aura — enemy of raging ${wolfResult.source} — proximity unmeasured — GM-enforced`;
        return;
    }
    const duplicityResult = await getDuplicityAdvantageAgainst(auraOpts);
    if (duplicityResult.advantage) {
        base.forcedMode = 'advantage';
        base.advantageReason = 'Improved Duplicity';
        return;
    }
    // targetName threaded for the Lion self-target exclusion ("attacks against
    // targets other than you" — lionAuraUtils.js); wolf now carries its own
    // target axis too (bearer↔target prose — wolfAuraUtils.js), leaving
    // duplicity as the only source-semantics aura here.
    const lionOpts = targetPos
        ? { attackerName: playerStats.name, targetName: base.targetName, campaignName, mapData }
        : { attackerName: playerStats.name, targetName: base.targetName, campaignName, mapData, skipRangeCheck: true };
    const lionResult = await getLionDisadvantageAgainst(lionOpts);
    if (lionResult.disadvantage) {
        base.forcedMode = 'disadvantage';
        base.advantageReason = targetPos
            ? `Lion rage aura — enemy of raging ${lionResult.source} within 5 ft`
            : `Lion rage aura — enemy of raging ${lionResult.source} — proximity unmeasured — GM-enforced`;
    }
    // NOTE: Protection (te.effect === 'protection') is deliberately NOT
    // resolved here. The sync lane owns it: resolveAttackModeResolvers
    // (contextBuilder-sync.js) runs FIRST and sets forcedMode whenever a
    // protection te targets the target, which skips this whole aura pass
    // (the forcedMode-undefined guard at the call site). A second read here
    // could only ever duplicate or contradict that authoritative first-match-wins
    // decision — the dead map-lane twin was deleted (Class E, adjudication
    // batch 2026-12-27 item #14); live coverage is pinned at
    // contextBuilder-sync.target-effects.test.js.
    // NOTE: Corona of Light is intentionally NOT resolved here. RAW: "Disadvantage
    // on saving throws against spells that deal Fire or Radiant damage" — a
    // SAVE-lane effect. Its consumers live in handleNpcSaveDamage/handlePlayerSaveDamage/
    // aoeService/DivineSparkModal; applying it to the ATTACK roll penalized the
    // bearer's own allies on matching weapon attacks (see
    // .opencode/plans/resolved/bug-corona-save-disadv-applied-to-attack-roll.md).
}

function applyRangeEffect({ base, attack, attackerPlayer, targetPos, isRanged, effectiveRangeBonus, feats }) {
    // Owner ruling 2026-12-29 ("unplaced creature should be in range"): a token
    // present but WITHOUT finite coordinates is unplaced — getDistanceFeet yields
    // NaN for it (rangeValidation.js:17-20 nulls only on a MISSING position object),
    // and computeRangeEffect's `<=` comparisons turn NaN into a bogus 'miss'/auto-
    // miss (NaN <= x is false) = a fail-CLOSED attack rejection. Fail-open: skip
    // the range effect entirely, mirroring the universal isWithinRange rule
    // (rangeCheck.js) and the identical measurable() guard in damageRoll.js
    // applyRangeDistanceCheck. Only a placed↔placed pair genuinely beyond range
    // is rejected (the one legitimate miss).
    const measurable = p => Number.isFinite(p?.gridX) && Number.isFinite(p?.gridY);
    if (!measurable(attackerPlayer) || !measurable(targetPos)) return;
    const numericRange = rangeToFeet(attack.range) || 0;
    const effectiveRange = isRanged ? numericRange + effectiveRangeBonus : attack.range;
    const distanceFt = getDistanceFeet(
        { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY },
        targetPos
    );
    const rangeResult = computeRangeEffect(effectiveRange, distanceFt, feats);
    if (rangeResult.mode === 'disadvantage') {
        base._rangeDis = (base._rangeDis || 0) + 1;
        base.rangeReason = rangeResult.reason;
    } else if (rangeResult.mode === 'miss') {
        base.isAutoMiss = true;
        base.rangeReason = rangeResult.reason;
    }
}

async function applyHalfCoverGrants(base, coverResult, mapData, playerStats, campaignName) {
    let current = coverResult;
    const grants = [
        { check: () => getRuntimeValue(playerStats.name, 'naturesSanctuaryCreatures', campaignName)?.includes(base.targetName), reason: 'Nature\'s Sanctuary' },
        { check: () => hasBulwarkCoverAgainst(mapData, base.targetName), reason: 'Bulwark of Force' },
        { check: () => hasSmiteOfProtectionCover(playerStats, mapData, base.targetName, campaignName), reason: 'Smite of Protection' },
    ];
    for (const grant of grants) {
        if (current.acBonus >= 2) break;
        if (await grant.check()) {
            current = { level: 'half', acBonus: 2 };
            base.coverReason = grant.reason;
        }
    }
    return current;
}

// Sharpshooter "Bypass Cover": ranged WEAPON attacks ignore Half/Three-Quarters
// cover only. Full cover still blocks the attack; melee and spell attacks keep cover.
// (Live sheet rows leave weaponType empty; spell rows carry school — the same
// spell discriminator used by the improved-illusions check.)
function applySharpshooterCover(base, attack, coverResult, playerStats, isRanged) {
    const ignoreCoverPassive = (playerStats.automation?.passives || []).find(
        p => p.type === 'passive_rule' && p.effect === 'ignore_cover_ranged'
    );
    const isRangedWeaponAttack = isRanged && !attack.school && attack.weaponType !== 'spell';
    if (ignoreCoverPassive && isRangedWeaponAttack
        && getIgnorableCoverLevels(ignoreCoverPassive).includes(coverResult.level)) {
        base.coverReason = 'Sharpshooter';
        return { level: 'none', acBonus: 0 };
    }
    return coverResult;
}

function finalizeCover(base, coverResult) {
    if (coverResult.level === 'full') {
        base.isAutoMiss = true;
        base.coverReason = 'Target has full cover';
    } else if (coverResult.acBonus > 0) {
        base.coverAcBonus = coverResult.acBonus;
        base.coverLevel = coverResult.level;
        // Furniture cover (computeCover's sourceLabel) names its covering
        // item ('Barrel'-style) so a barrel row is distinguishable from a
        // grant row by prose/search/AI consumers. Grants already stamped
        // base.coverReason upstream — never clobber them.
        if (coverResult.sourceLabel && !base.coverReason) {
            base.coverReason = coverResult.sourceLabel;
        }
    }
}

async function applyCoverModifiers({ base, attack, attackerPlayer, targetPos, mapData, playerStats, campaignName, isRanged }) {
    // Settlement buildings ride the walls lane (FULL cover) — the helper is
    // the ONE synthesis point both cover consumers share.
    const walls = coverObstacleWalls(mapData);
    let coverResult = computeCover(
        { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY },
        { gridX: targetPos.gridX, gridY: targetPos.gridY },
        walls,
        mapData?.placedItems || [],
    );

    coverResult = applySharpshooterCover(base, attack, coverResult, playerStats, isRanged);

    // Half-cover grants: Nature's Sanctuary, Bulwark of Force, Smite of Protection
    coverResult = await applyHalfCoverGrants(base, coverResult, mapData, playerStats, campaignName);

    // Defensive Duelist + Bait-and-Switch NEVER ride the cover channel: both
    // are independent AC bonuses (not cover sources), and the sync lane —
    // whose context IS this base — already stamps them onto
    // context.defensiveDuelistBonus / context.baitAndSwitchBonus, the single
    // channel computeEffectiveAc folds (hitResolution.js). The retired
    // cover-channel max-merge DOUBLE-COUNTED both on every placed-map attack
    // (hit→miss verdict flip) and mislabeled them "Cover" in the popup chip.
    // The cover channel stays cover-only (furniture + grants + the §8.3
    // stamp) per the RAW no-stacking law (targetAcComputation.js).

    finalizeCover(base, coverResult);
}

function applyMeleeProximity(base, attackerPlayer, mapData, npcs, feats) {
    const nearbyThreats = (mapData?.placedItems || [])
        .filter(i => i.type === 'npc')
        .map(i => {
            const npcData = npcs?.find(n => n.name === i.name || n.name === i.name?.replace(/\s+\d+$/, ''));
            return { ...i, attitude: npcData?.attitude };
        })
        .filter(i => isHostileNPC(i))
        .map(i => ({ gridX: i.gridX, gridY: i.gridY, name: i.name }));

    const meleeResult = computeMeleeProximityEffect(true, attackerPlayer, nearbyThreats, feats);
    if (meleeResult.mode === 'disadvantage') {
        base._meleeDis = (base._meleeDis || 0) + 1;
        base.rangeReason = meleeResult.reason;
    }
}
