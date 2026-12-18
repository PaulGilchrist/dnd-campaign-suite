import { getRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../ui/logService.js';
import { loadSpells } from '../../../../ui/dataLoader.js';
import { isForcecageBlocked } from '../../../../automation/handlers/spells/forcecageHandler.js';
import { isMazeBlocked } from '../../../../automation/handlers/spells/mazeHandler.js';
import { isBanishmentBlocked } from '../../../../automation/handlers/spells/banishmentHandler.js';
import { isImprisonmentBlocked } from '../../../../automation/handlers/spells/imprisonmentHandler.js';
import { spellHasCostlyOrConsumedMaterial } from '../../materialComponents.js';
// fix#301 collapse (census :1453): the ./spellResolution.js barrel's only surviving
// face was a re-export of getActiveBuffs. Cycle trace (fix#233 KEEP-test, failed):
// buffService.js imports only useRuntimeState.js → {react, campaignKeys.js} — no edge
// back to blockChecks.js or the spellCastService family, and blockChecks.js:1 already
// statically imports useRuntimeState.js — so the dynamic import was load-historical
// (old barrel internals), not a decoupling seam. Static-import the CANONICAL home
// (combat/buffs/buffService.js:3) directly; barrel retired with its last consumer
// (fix#82 coordinated).
import { getActiveBuffs } from '../../../../combat/buffs/buffService.js';
// LANE WW2 W3 (owner dispatch 2026-11-30): Wind Walk gaseous-form cast block.
// The GASEOUS minute rides the buff's blocksSpellcasting byte (existing leg
// below — Wild Shape shape_shift twin); this predicate covers the reverting-
// to-CLOUD minute, where the cloud buff is (correctly) not standing while the
// disk-authored condition ("the target has the Stunned condition" / "is
// incapacitated and can't move") still bars casting.
import { isWindWalkReverting, readWindWalkForm } from '../../../../automation/handlers/spells/windWalkService.js';
import { logFeatureRefusal } from '../../../../automation/common/refusalLog.js';

// CLA-404: Beast Spells (Druid lv18 passive, both rulesets — the consumer reads
// ruleset-agnostic automation.passives collected from classes.json).
function hasBeastSpellsPassive(playerStats) {
    const passives = playerStats.automation?.passives || [];
    return passives.some(p => p.type === 'passive_rule' && p.effect === 'beast_spells');
}

// fix#300 (#1465 external-dead census): DEMOTE-keyword (fix#294 shape).
// Whole-repo grep (src + server + public, 2026-10-23): zero live external importers
// of this name — sole callers were (1) checkBlockedBySpellcastingBuff :39 below
// (INTERNAL, LIVE — hub imports that gate only, index.js:27) and (2) the co-located
// truth-table lane blockChecks.beast-spells.test.js (TEST-only), retargeted onto the
// public seam in the same pass (fix#82 coordinated). Barrel spellCastService.js:5
// never re-exported this symbol. Internally live => demote, not delete.
function beastSpellsAllowsCast(spell, playerStats) {
    return hasBeastSpellsPassive(playerStats) && !spellHasCostlyOrConsumedMaterial(spell);
}

// CLA-391: refuse casts while a blocksSpellcasting buff (Wild Shape shape_shift)
// is active. Refusal at this execution seam keeps the paid slot (§4 convention)
// but must log and popup — never silent.
// CLA-404: lv18+ Beast Spells bypasses the blanket block in Beast form; the cast
// proceeds unless the spell has a Material component with a cost specified or that
// consumes its Material component — those refuse with material-specific reasoning.
export async function checkBlockedBySpellcastingBuff(spell, playerStats, campaignName) {
    // WW2 W3 reverting minute (see header): the transformation is underway in
    // EITHER direction (to_cloud: the cloud buff is not standing; to_normal: it
    // still is) and the authored condition bars casting — refuse with the W13=A
    // row family + the standard popup. fix#496: isWindWalkReverting is
    // direction-blind by design (phase==='reverting', both directions), so the
    // `why` clause reads the anchor's direction byte and names the ACTUAL
    // direction (pressRefusal idiom, windWalkService.js:244) instead of
    // hardcoding the to_cloud wording for both directions.
    if (isWindWalkReverting(playerStats.name, campaignName)) {
        const revertState = readWindWalkForm(playerStats.name, campaignName);
        const directionWords = revertState?.direction === 'to_cloud' ? 'back to cloud form' : 'to normal form';
        logFeatureRefusal(campaignName, { featureName: 'Wind Walk', characterName: playerStats.name, reason: 'wind_walk_transformation_in_progress', why: `${playerStats.name} is mid-1-minute Wind Walk transformation ${directionWords}.` });
        return {
            automationPopup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Wind Walk',
                    description: `${spell.name} cannot be cast — ${playerStats.name} is mid-Wind Walk transformation (incapacitated/Stunned through the 1-minute change).`,
                },
            },
        };
    }
    const buffs = getActiveBuffs(playerStats.name, campaignName);
    const blockingBuff = buffs.find(b => b.blocksSpellcasting);
    if (!blockingBuff) return null;
    const beastSpells = hasBeastSpellsPassive(playerStats);
    if (beastSpellsAllowsCast(spell, playerStats)) return null;
    const materialBlock = beastSpells;
    const blockName = blockingBuff.name || 'Shape-Shift';
    const refusalType = String(blockingBuff.effect || blockName).toLowerCase().replace(/\s+/g, '_') + '_refused';
    const logDescription = materialBlock
        ? `${spell.name} blocked — costly or consumed Material components are not allowed while in Beast form (Beast Spells exception).`
        : `${spell.name} blocked — ${playerStats.name} cannot cast spells while under ${blockName}.`;
    await addEntry(campaignName, {
        type: 'automation',
        automationType: refusalType,
        automationDetail: materialBlock ? 'material_component' : undefined,
        creatureName: playerStats.name,
        characterName: playerStats.name,
        name: blockName,
        description: logDescription,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[blockChecks:blocked-by-buff-log-error]", e); });
    const popupDescription = materialBlock
        ? `${spell.name} requires a Material component with a cost (or one the spell consumes) — Beast Spells does not allow it while ${playerStats.name} is in Beast form.`
        : `${spell.name} cannot be cast while ${playerStats.name} is under ${blockName} — no Spellcasting is allowed.`;
    return {
        automationPopup: {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: blockName,
                description: popupDescription,
            },
        },
    };
}

// #1466 config-drift fix: the block threshold is READ FROM DISK, not hardcoded.
// Disk owner: the Globe of Invulnerability row automation.maxBlockedSpellLevel —
// public/data/spells.json:4692 (5e) and public/data/2024/spells.json:6226, both 5.
// Disk law (spells.json:4661): "Any spell of 5th level or lower cast from outside the
// barrier can't affect creatures or objects within it". Load idiom is dataLoader's
// loadSpells (dataLoader.js:505) — the same cached fetch siblings use (spellValidation.js:7,
// mageArmorService.js:3, damageUtils.js:1; hub lookupFullSpell, execution/index.js:188,
// hits the identical /data/[2024/]spells.json URLs).
// GLOBE_MAX_BLOCKED_SPELL_LEVEL_FALLBACK is the LAST-DISTANCE default used only when
// the disk read fails outright; it is NOT a second config source — the disk-parity
// suite (blockChecks.test.js D-suite, fix#81 mirror-parity-contract precedent) pins
// both disk rows to this constant and alarms if they ever diverge.
export const GLOBE_MAX_BLOCKED_SPELL_LEVEL_FALLBACK = 5;

async function getGlobeMaxBlockedSpellLevel(rulesVersion) {
    const version = rulesVersion === '2024' ? '2024' : '5e';
    const spells = await loadSpells(version);
    const globeRow = (Array.isArray(spells) ? spells : []).find(s => s?.name === 'Globe of Invulnerability');
    const threshold = globeRow?.automation?.maxBlockedSpellLevel;
    if (typeof threshold !== 'number') {
        console.error(`[blockChecks:globe-threshold-drift] ${version} spells.json Globe of Invulnerability row missing automation.maxBlockedSpellLevel — falling back to RAW ${GLOBE_MAX_BLOCKED_SPELL_LEVEL_FALLBACK}`);
        return GLOBE_MAX_BLOCKED_SPELL_LEVEL_FALLBACK;
    }
    return threshold;
}

// Single campaign targetEffects read for this module (the '' / non-array
// "no data" faces degrade to an empty list identically at every consumer).
function campaignTargetEffects() {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    return Array.isArray(storedEffects) ? storedEffects : [];
}

export async function checkGlobeOfInvulnerability(spell, targetName, playerStats, campaignName) {
    // Cantrip cast-row law: the auto-level lanes (SpellDetailPopup.handleCast,
    // useSpellMetamagicGates resolveCantripAutoLevel — handleNonSorcererCast +
    // queueSorceryMetamagic) stamp the caster's damage-progression RUNG into
    // `level` (e.g. 17 for a lv20 Fire Bolt) for the damage resolver, while
    // `baseLevel: 0` is the canonical cantrip marker (prepareSpellCast's cantrip
    // branch {level: 0, baseLevel: 0}; same idiom as the hub's isCantrip check).
    // Globe's threshold is the CAST LEVEL — a cantrip is always level 0, so the
    // marker short-circuits before the rung (bug: lv17 <= 5 was false and every
    // damaging cantrip silently bypassed the barrier).
    const effectiveSpellLevel = spell.baseLevel === 0 ? 0 : (spell.level ?? spell.baseLevel ?? 1);
    if (!targetName) return null;
    const effects = campaignTargetEffects();
    const globeEffects = effects.filter(te => te.effect === 'globe_barrier');
    const globeEffect = effects.find(
        te => te.target === targetName && te.effect === 'globe_barrier'
    );
    if (globeEffect) {
        const attackerProtected = globeEffects.some(ge => ge.target === playerStats.name);
        if (!attackerProtected) {
            // Threshold consulted only on a cast that can actually be blocked; loadSpells
            // is module-cached so a repeated cast costs one Map hit. Version rides the
            // caster's ruleset; the parity suite pins both ruleset rows to the same
            // value, so the choice never changes the gate.
            const maxBlockedSpellLevel = await getGlobeMaxBlockedSpellLevel(playerStats.rules);
            if (effectiveSpellLevel <= maxBlockedSpellLevel) {
                await addEntry(campaignName, {
                    type: 'automation',
                    creatureName: globeEffect.source,
                    name: 'Globe of Invulnerability',
                    description: `${spell.name} (level ${effectiveSpellLevel}) from ${playerStats.name} blocked — target is protected by Globe of Invulnerability.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[blockChecks:log-error]", e); });

                return {
                    automationPopup: {
                        type: 'popup',
                        payload: {
                            type: 'automation_info',
                            name: 'Globe of Invulnerability',
                            description: `${spell.name} (level ${effectiveSpellLevel}) is blocked by Globe of Invulnerability protecting ${targetName}.`,
                        },
                    },
                };
            }
        }
    }
    return null;
}

export async function checkForcecageBlocked(spell, targetName, playerStats, campaignName) {
    const casterName = playerStats.name;
    if (!targetName) return null;

    // A spell cannot pass between inside and outside a Forcecage prison. The
    // caster and target must be on the same side of every relevant cage.
    if (isForcecageBlocked(casterName, targetName, campaignName)) {
        await addEntry(campaignName, {
            type: 'automation',
            creatureName: casterName,
            name: 'Forcecage',
            description: `${spell.name} from ${casterName} blocked by Forcecage — ${casterName} and ${targetName} are on opposite sides of the prison.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[blockChecks:log-error]", e); });

        return {
            automationPopup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Forcecage',
                    description: `${spell.name} is blocked by Forcecage. ${casterName} and ${targetName} are on opposite sides of the prison, and no attack, spell, or effect can pass through it.`,
                },
            },
        };
    }

    // A spell cannot pass between inside and outside a Maze demiplane.
    if (isMazeBlocked(casterName, targetName, campaignName)) {
        await addEntry(campaignName, {
            type: 'automation',
            creatureName: casterName,
            name: 'Maze',
            description: `${spell.name} from ${casterName} blocked by Maze — ${casterName} and ${targetName} are on opposite sides of the demiplane.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[blockChecks:log-error]", e); });

        return {
            automationPopup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Maze',
                    description: `${spell.name} is blocked by Maze. ${casterName} and ${targetName} are on opposite sides of the demiplane, and no attack, spell, or effect can pass through it.`,
                },
            },
        };
    }

    // A spell cannot pass between inside and outside a Banishment demiplane.
    if (isBanishmentBlocked(casterName, targetName, campaignName)) {
        await addEntry(campaignName, {
            type: 'automation',
            creatureName: casterName,
            name: 'Banishment',
            description: `${spell.name} from ${casterName} blocked by Banishment — ${casterName} and ${targetName} are on opposite sides of the demiplane.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[blockChecks:log-error]", e); });

        return {
            automationPopup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Banishment',
                    description: `${spell.name} is blocked by Banishment. ${casterName} and ${targetName} are on opposite sides of the demiplane, and no attack, spell, or effect can pass through it.`,
                },
            },
        };
    }

    // A spell cannot pass between inside and outside an Imprisonment prison.
    if (isImprisonmentBlocked(casterName, targetName, campaignName)) {
        await addEntry(campaignName, {
            type: 'automation',
            creatureName: casterName,
            name: 'Imprisonment',
            description: `${spell.name} from ${casterName} blocked by Imprisonment — ${casterName} and ${targetName} are on opposite sides of the prison.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[blockChecks:log-error]", e); });

        return {
            automationPopup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Imprisonment',
                    description: `${spell.name} is blocked by Imprisonment. ${casterName} and ${targetName} are on opposite sides of the prison, and no attack, spell, or effect can pass through it.`,
                },
            },
        };
    }
    return null;
}

// ── Protection-blind pickers (backlog 2026-12-03 run AI) ──────────────────
// Side-effect-free mirror of the three ward gates (Globe / Forcecage / AMF)
// for PRE-COMMIT picker faces: Globe/AMF/Forcecage candidate rows show a ward
// cue for already-warded creatures, and the Magic Missile dart-distribute
// picker warns when its pre-assigned (Current) target sits inside a ward.
// The execution gates above REFUSE + LOG at commit; these leaves never write
// and never log — they only surface the data the same gates read (the campaign
// targetEffects bucket via the runtime store + the disk Globe threshold), so a
// picker can disclose a guaranteed block BEFORE the slot is spent. Branch order
// mirrors runCastBlockChecks (execution/index.js: Globe → Forcecage → AMF) and
// the sentence bytes mirror those gates' popup descriptions verbatim.
// Maze/Banishment/Imprisonment stay execution-only (demiplane set, not the
// ward family the backlog names).

export const WARD_EFFECT_KEYS = ['globe_barrier', 'antimagic_field', 'forcecage'];

/** Distinct Globe/AMF/Forcecage ward keys the creature currently carries. */
export function getWardEffectKeys(targetName) {
    if (!targetName) return [];
    const effects = campaignTargetEffects();
    return WARD_EFFECT_KEYS.filter(effect =>
        effects.some(te => te.effect === effect && te.target === targetName));
}

/**
 * Why a cast of `spell` by `casterName` at `targetName` would be gated before
 * commit, or null when it would land. `spell` carries the picker's effective-
 * level bytes (CLA-312 convention: upcastLevel || level || 1; baseLevel === 0
 * is the cantrip marker — see checkGlobeOfInvulnerability). Returns
 * { effect, name, description } shaped like the gate popups' payloads.
 */
export async function getCastBlockReason(spell, casterName, targetName, rulesVersion) {
    if (!spell?.name || !casterName || !targetName) return null;
    const spellLevel = spell.baseLevel === 0 ? 0 : (spell.upcastLevel || spell.level || spell.baseLevel || 1);
    const effects = campaignTargetEffects();
    if (effects.some(te => te.effect === 'globe_barrier' && te.target === targetName)
        && !effects.some(te => te.effect === 'globe_barrier' && te.target === casterName)) {
        const maxBlockedSpellLevel = await getGlobeMaxBlockedSpellLevel(rulesVersion);
        if (spellLevel <= maxBlockedSpellLevel) {
            return {
                effect: 'globe_barrier',
                name: 'Globe of Invulnerability',
                description: `${spell.name} (level ${spellLevel}) is blocked by Globe of Invulnerability protecting ${targetName}.`,
            };
        }
    }
    if (isForcecageBlocked(casterName, targetName)) {
        return {
            effect: 'forcecage',
            name: 'Forcecage',
            description: `${spell.name} is blocked by Forcecage. ${casterName} and ${targetName} are on opposite sides of the prison, and no attack, spell, or effect can pass through it.`,
        };
    }
    if (effects.some(te => te.effect === 'antimagic_field' && te.target === casterName)) {
        return {
            effect: 'antimagic_field',
            name: 'Antimagic Field',
            description: `${spell.name} is blocked by Antimagic Field affecting ${casterName}.`,
        };
    }
    if (effects.some(te => te.effect === 'antimagic_field' && te.target === targetName)) {
        return {
            effect: 'antimagic_field',
            name: 'Antimagic Field',
            description: `${spell.name} is blocked by Antimagic Field protecting ${targetName}.`,
        };
    }
    return null;
}
