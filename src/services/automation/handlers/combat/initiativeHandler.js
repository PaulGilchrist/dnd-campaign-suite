import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { logHealingToSSE } from '../../common/healingRoll.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import storage from '../../../ui/storage.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { clearInitiativeArrival } from '../../../combat/creaturePresence.js';

function resolveBardicMax(playerStats) {
    return playerStats?.proficiency || 0;
}

// Owner ruling 1.5 (2026-12-21, Theme-1 die family — #926 Face-1): the
// fabricated `|| 6` is DELETED. DUAL-KEY read per ruleset — 2024 authors
// `bardic_die` flat on every Bard row (public/data/2024/classes.json), 5e
// authors `class_specific.bardic_inspiration_die` (public/data/classes.json);
// the disk holds the per-level ladder on every row, so the code never
// duplicates it and never fabricates a flat d6. VALIDATE-FIRST (B5-13 /
// charter Class A, the #935 getMartialArtsDie shape): the authored face
// (first key present — undefined means absent; an authored null/0 IS corrupt)
// is Number-normalized + finite-and-positive, else loud console.error + null.
// The host refuses honestly (popup, ZERO writes — a missing/corrupt die is
// NOT a feature row). Finiteness, not typeof. File-local resolver per the
// fleet idiom (resolveBardicDieSize/getBardicDieSize); extracted from the
// host to stay at the complexity ratchet.
function resolveBardicInspirationDie(classLevel, playerStats) {
    const rawFlat = classLevel?.bardic_die;
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die;
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific;
    const die = Number(rawDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[initiativeHandler] Refusing bonus-initiative roll — Bardic Inspiration die is missing or corrupt:', playerStats.name, rawDie);
        return null;
    }
    return die;
}

async function applyInitiativeBonusToAllies(combatSummary, bonusValue, campaignName) {
    const affected = [];
    for (const creature of combatSummary.creatures) {
        if (creature.type !== 'player') continue;
        const currentInit = creature.initiative !== '' ? Number(creature.initiative) : null;
        if (currentInit !== null) {
            // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3)
            // idiom, tandem-footwork twin below): a corrupt stored initiative
            // coerces to NaN through Number(), and String(NaN + bonusValue)
            // would STAMP "NaN" prose into the persisted combatSummary (the
            // initiative-tracker ordering face). The '' → null default leg
            // takes the else branch, so non-finite HERE can ONLY be a corrupt
            // stored initiative (a missing value coerces to NaN — the same
            // data-defect class). FAIL CLOSED: loud console.error + skip this
            // ally (no bonus, no affected stamp, ZERO writes for it), no
            // refusal-log row — the same shape as the tandem guard below.
            // Finiteness, not typeof.
            if (!Number.isFinite(currentInit)) {
                console.error('[initiativeHandler] Skipping initiative bonus — stored initiative is not a finite number:', creature.name, creature.initiative);
                continue;
            }
            creature.initiative = String(currentInit + bonusValue);
            // Buff adjust is not a rejoin landing — void any leftover arrival
            // tie key (creaturePresence.js seam law, 2026-12-09).
            clearInitiativeArrival(creature);
        } else {
            const existingBonus = Number(getRuntimeValue(creature.name, 'tandemFootworkBonus', campaignName) ?? 0);
            // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom):
            // a non-numeric tandemFootworkBonus bucket coerces to NaN through
            // Number(), and `NaN + bonusValue` RETURNS NaN into the store — this
            // write has NO gate of its own. The default leg is provably finite
            // (literal 0), so non-finite can ONLY be a corrupt stored bucket.
            // Refuse loudly for this ally, ZERO writes for it (skip — no bonus,
            // no affected stamp), no refusal-log row. Finiteness, not typeof.
            if (!Number.isFinite(existingBonus)) {
                console.error('[initiativeHandler] Refusing tandem-footwork bonus write — stored tandemFootworkBonus is not a finite number:', creature.name);
                continue;
            }
            await setRuntimeValue(creature.name, 'tandemFootworkBonus', existingBonus + bonusValue, campaignName);
        }
        affected.push(creature.name);
    }
    combatSummary.creatures.sort((a, b) => {
        const aVal = Number(a.initiative) || 0;
        const bVal = Number(b.initiative) || 0;
        return bVal - aVal;
    });
    await storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    return affected;
}

async function handleBonusInitiativeAllies(action, auto, playerStats, campaignName) {
        const activeConditions = getRuntimeValue(playerStats.name, 'activeConditions', campaignName) || [];
        if (activeConditions.includes('incapacitated')) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} cannot be used while Incapacitated.`,
                },
            };
        }

        const bardicMax = resolveBardicMax(playerStats);
        const currentBI = Number(getRuntimeValue(playerStats.name, 'bardicInspirationUses', campaignName) ?? bardicMax);
        // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
        // tempHpBuffHandler handleMantleOfInspiration twin shape): a non-numeric
        // bardicInspirationUses bucket coerces to NaN through Number(), and
        // `NaN <= 0` is FALSE — the gate below would PASS and the spend would
        // write NaN−1. The default leg is provably finite (resolveBardicMax:
        // proficiency || 0), so non-finite can ONLY be a corrupt stored bucket.
        // Refuse loudly with the gate's own popup, ZERO writes, NO refusal-log
        // row (a corrupt store is NOT a uses-exhausted row). Finiteness, not typeof.
        if (!Number.isFinite(currentBI)) {
            console.error('[initiativeHandler] Refusing Bardic Inspiration spend — stored bardicInspirationUses is not a finite number:', playerStats.name);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} requires a use of Bardic Inspiration, but you have no uses remaining.`,
                },
            };
        }
        if (currentBI <= 0) {
            // W13=G12c promotion (G11-a list): press-path zero-Bardic-uses
            // refusal was popup-only; log before the popup (nothing spent).
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_bardic_inspiration_uses', why: 'no uses of Bardic Inspiration remaining.' });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} requires a use of Bardic Inspiration, but you have no uses remaining.`,
                },
            };
        }

        // B7-B #23: ROLL BEFORE THE SPEND. The old order decremented the BI
        // bucket first and rolled after — a falsy rollResult (an unresolvable
        // 1d<die> formula, e.g. a corrupt bardic_die) returned null AFTER the
        // spend already wrote: the use was silently eaten with zero benefit,
        // zero log, zero popup. The roll is side-effect-free, so resolving it
        // (and its honest null guard) ahead of the only write keeps every
        // refusal face write-free.
        // Owner ruling 1.5: the resolver above owns the dual-key read +
        // validate-first refusal (loud console.error + null); the host refuses
        // with its own popup face — ZERO writes before the roll and the spend.
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const bardicDie = resolveBardicInspirationDie(classLevel, playerStats);
        if (bardicDie === null) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name}: the stored Bardic Inspiration die is missing or corrupt — the bonus could not be rolled. Nothing changed.`,
                },
            };
        }
        const rollResult = rollExpression(`1d${bardicDie}`);
        if (!rollResult) return null;

        await setRuntimeValue(playerStats.name, 'bardicInspirationUses', currentBI - 1, campaignName);

        const bonusValue = rollResult.total;

        const combatSummary = await getCombatContext(campaignName);
        if (combatSummary?.creatures) {
            await applyInitiativeBonusToAllies(combatSummary, bonusValue, campaignName);
        }

        return {
            type: 'popup',
            payload: {
                type: 'initiative_buff',
                name: action.name,
                formula: `1d${bardicDie}`,
                rolls: rollResult.rolls,
                bonus: 0,
                modifier: 0,
                description: `${action.name}: Rolled ${rollResult.total} (1d${bardicDie}). You and allies within 30 feet gain +${rollResult.total} to Initiative.`,
                automationType: auto.type,
            },
        };
}

async function handleWildShapeRegenOnInitiative(action, auto, playerStats, campaignName) {
        const resourceKey = auto.resourceKey || 'wildShapeUses';
        const maxWS = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.wild_shape || 0;
        if (maxWS === 0) return null;

        // Absorbing read (S279 census — the wildShapeUses family canon
        // `?? maxWS`): an ABSENT bucket is the legitimate unseeded/full state
        // (#1317 mid-session add), never fabricated emptiness — a mid-session
        // Archdruid at full Wild Shape gets the honest "No need to regain"
        // face, never a written-DOWN 1-use pool.
        const currentWS = Number(getRuntimeValue(playerStats.name, resourceKey, campaignName) ?? maxWS);
        if (currentWS > 0) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name}: You have ${currentWS} Wild Shape use(s) remaining. No need to regain.`,
                   },
               };
          }

        await setRuntimeValue(playerStats.name, resourceKey, 1, campaignName);

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: You regained 1 use of Wild Shape.`,
               },
          };
}

async function handleRegainBardicInspirationOnInitiative(action, auto, playerStats, campaignName) {
        const minTarget = auto.minTarget || 2;
        const maxBI = playerStats?.proficiency ?? 0;
        const currentBI = Number(getRuntimeValue(playerStats.name, 'bardicInspirationUses', campaignName) ?? maxBI);

        if (currentBI >= minTarget) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name}: You already have ${currentBI} Bardic Inspiration use(s). No need to regain.`,
                },
            };
        }

        const newBI = Math.min(maxBI, minTarget);
        await setRuntimeValue(playerStats.name, 'bardicInspirationUses', newBI, campaignName);

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Regained Bardic Inspiration uses. Now have ${newBI}/${maxBI}.`,
            },
        };
}

// fixpass⚠#480 twin-family census — CLASS C extension of the trackedResources
// resolveFocusPointsMax seed-seam idiom (the `||`-ladder + `> 0` gate + raw
// seed-write shape): the `||` ladder launders a corrupt-TRUTHY focus_points
// face into maxFP, and the `maxFP > 0` gate COERCES it true ('5' > 0,
// true > 0, [5] > 0, Infinity > 0) — seeding the raw corrupt value into the
// focusPoints bucket (a non-numeric store face no downstream guard sees);
// 'abc' skips the seed SILENTLY instead. Validate-first, resolveFocusPointsMax
// shape: Number()-normalize the authored face; non-finite → loud console.error
// + seed NOTHING (the heal is a separate guarded face and still commits — this
// rung refuses only its own seed, exactly as the seed seam refuses only the
// seed). Absence stays SILENT (class-agnostic lane — the healingHandler
// DATA-SCHEMA-AWARE law). Finiteness, not typeof.
// Extracted resolver: keeps handleUncannyMetabolism under the lint complexity
// ceiling (the trackedResources resolveFocusPointsMax extraction idiom).
async function seedRegainedFocusPoints(playerStats, classLevel, campaignName) {
    const authoredFP = classLevel?.focus_points;
    const maxFP = Number(authoredFP);
    if (authoredFP != null && !Number.isFinite(maxFP)) {
        console.error('[initiativeHandler] handleUncannyMetabolism: refusing to regain Focus Points — the level-matching class_levels entry authors a non-finite focus_points (character:', playerStats.name, 'raw:', authoredFP, ')');
    }
    if (authoredFP != null && Number.isFinite(maxFP) && maxFP > 0) {
        await setRuntimeValue(playerStats.name, 'focusPoints', maxFP, campaignName);
    }
}

async function handleUncannyMetabolism(action, auto, playerStats, campaignName) {
    const uncannyMetabolismUsed = getRuntimeValue(playerStats.name, 'uncannyMetabolismUsed', campaignName) === true;
    if (uncannyMetabolismUsed) {
        // CLA-372: refusals must reach the campaign log (CLA-345/355/394 family).
        // This row is rendered by CharSpecialActions, which does NOT flush
        // result.logEntries — so log directly here (concentrationBonusAttackHandler shape).
        const refusalReason = 'already used — it cannot be used again until a long rest.';
        await addEntry(campaignName, {
            type: 'automation',
            characterName: playerStats.name,
            automationType: 'uncanny_metabolism_refused',
            name: action.name,
            description: `${action.name} refused — ${refusalReason}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[initiativeHandler:log-error]", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} has been used and cannot be used again until a long rest.`,
                },
              };
            }

    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    // No-fallback law (B5-13 / charter Class A — the automationExpressions
    // resolveMartialArtsDie template): the Uncanny Metabolism heal die is
    // VALIDATE-FIRST — the fabricated `|| 4` default silently healed 1d4+level
    // for a monk entry that lost its die (data defect — the 2024 disk ladder
    // authors the die on every monk level). FAIL CLOSED: loud console.error +
    // defect-naming popup, ZERO writes (no HP write, no focusPoints write, no
    // used-latch, no log row — a missing/corrupt die is NOT a feature row),
    // before the roll and the first write below. The #710 HP guard further down
    // is the same shape, one face earlier. Finiteness, not typeof.
    const rawDie = classLevel?.martial_arts_die;
    const martialArtsDie = Number(rawDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (rawDie === undefined || !Number.isInteger(martialArtsDie) || martialArtsDie <= 0) {
        console.error('[initiativeHandler] Refusing Uncanny Metabolism heal — martial arts die is missing or corrupt:', playerStats.name, rawDie);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: the stored martial arts die is missing or corrupt — the healing could not be applied. Nothing changed.`,
            },
        };
    }
    const monkLevel = playerStats.level;

    const rollResult = rollExpression(`1d${martialArtsDie}`);
    if (!rollResult) return null;

    const healAmount = monkLevel + rollResult.total;

    // Validate-first guard (fixpass⚠#710 NaN-GATE next-wave census REAL DEFECT,
    // 2026-12-19 — the same HP→0 shape as the #710-fixed Healing Illusion fold):
    // `Number(corrupt) || 0` folded a corrupt bucket to 0, the heal computed
    // from 0, and the write SILENTLY REPAIRED the corrupt bucket. UNSET is the
    // rules-true 0 baseline (preserved); a STORED-but-non-finite bucket is
    // out-of-contract → FAIL CLOSED: loud console.error + defect-naming popup,
    // ZERO writes (no HP write, no focusPoints write, no used-latch, no log
    // row — a corrupt store is NOT a feature row), before the first write
    // below. Finiteness, not typeof.
    const storedHp = getRuntimeValue(playerStats.name, 'currentHitPoints', campaignName);
    if (storedHp != null && !Number.isFinite(Number(storedHp))) {
        console.error('[initiativeHandler] Refusing Uncanny Metabolism heal — stored currentHitPoints is not a finite number:', playerStats.name, storedHp);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: the stored current HP is invalid — the healing could not be applied. Nothing changed.`,
            },
        };
    }
    const currentHp = Number(storedHp) || 0;
    const maxHp = playerStats.hitPoints;
    const newHp = Math.min(maxHp, currentHp + healAmount);

    // CLA-372: sequential awaits so the uncannyMetabolismUsed latch write is the
    // LAST full-store snapshot (un-awaited same-tick POSTs race, §6-#18).
    await setRuntimeValue(playerStats.name, 'currentHitPoints', newHp, campaignName);
    logHealingToSSE(campaignName, {
        targetName: playerStats.name,
        sourceName: action.name,
        actualHeal: newHp - currentHp,
        newHp,
        maxHp,
        });
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    await seedRegainedFocusPoints(playerStats, classLevel, campaignName);

    await setRuntimeValue(playerStats.name, 'uncannyMetabolismUsed', true, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `Rolled ${rollResult.total} (1d${martialArtsDie}) + ${monkLevel} (Monk level) = <strong>${healAmount}</strong> HP. Regained all Focus Points.`,
    }).catch((e) => { console.error("[initiativeHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'healing',
            name: action.name,
            formula: `1d${martialArtsDie} + ${monkLevel}`,
            rolls: rollResult.rolls,
            bonus: monkLevel,
            modifier: 0,
            healAmount,
            description: `${action.name}: Rolled ${rollResult.total} (1d${martialArtsDie}) + ${monkLevel} (Monk level) = <strong>${healAmount}</strong> HP. Regained all Focus Points.`,
            targetName: playerStats.name,
            targetCurrentHp: newHp,
            targetMaxHp: maxHp,
            damageApplied: true,
             },
             };
}

const effectHandlers = {
    bonus_initiative_allies: handleBonusInitiativeAllies,
    wild_shape_regen_on_initiative: handleWildShapeRegenOnInitiative,
    regain_bardic_inspiration_on_initiative: handleRegainBardicInspirationOnInitiative,
    regain_focus_points_and_heal: handleUncannyMetabolism,
};

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const effectHandler = effectHandlers[auto.effect];
    if (effectHandler) return effectHandler(action, auto, playerStats, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: action.description || '',
        },
    };
}
