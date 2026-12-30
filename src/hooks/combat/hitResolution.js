import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import utils, { DEBUG_FORCE_CRIT } from '../../services/ui/utils.js';
import { isUnbreakableMajestyActive, hasAttackerTriggeredMajesty, markAttackerTriggeredMajesty, getUnbreakableMajestySaveDc } from '../../services/combat/auras/unbreakableMajesty.js';
import { dispatchUnbreakableMajestySave } from './loggedDiceRollUtils.js';
import { hasBardicInspirationDefense } from '../../services/combat/auras/bardicInspirationState.js';
import { getCurrentCombatRound } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally } from '../../services/automation/common/savePrompt.js';
import { subscribeToSSE } from '../../services/ui/sseClient.js';
import { getCombatContext, getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { evaluateAutoExpression } from '../../services/combat/automation/automationExpressions.js';
import { computeTargetAc } from './targetAcComputation.js';
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'

async function runUnbreakableMajesty({ target, attackerName, campaignName, logEntry, state }) {
    const majActive = isUnbreakableMajestyActive(target.name, campaignName);
    if (!majActive || hasAttackerTriggeredMajesty(target.name, attackerName, campaignName)) {
        return;
    }
    const majSaveDc = getUnbreakableMajestySaveDc(target.name, campaignName);
    const promptId = `majesty-${utils.guid()}`;
    markAttackerTriggeredMajesty(target.name, attackerName, campaignName);
    dispatchUnbreakableMajestySave(campaignName, target.name, attackerName, majSaveDc, promptId);
    logEntry({
        type: 'ability_use',
        characterName: target.name,
        abilityName: 'Unbreakable Majesty',
        description: `${target.name}'s Unbreakable Majesty — ${attackerName} must make a CHA save (DC ${majSaveDc}) or the attack misses.`,
    });
    await new Promise((resolve) => {
        const handleSaveResult = (event) => {
            if (event.detail.promptId !== promptId) return;
            detachRetireEcho();
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            if (!event.detail.success) {
                state.hit = false;
                state.isAutoMiss = true;
                logEntry({
                    type: 'ability_use',
                    characterName: target.name,
                    abilityName: 'Unbreakable Majesty',
                    description: `${attackerName} failed the CHA save — attack misses due to Unbreakable Majesty!`,
                });
            } else {
                logEntry({
                    type: 'ability_use',
                    characterName: target.name,
                    abilityName: 'Unbreakable Majesty',
                    description: `${attackerName} succeeded on the CHA save — attack hits.`,
                });
            }
            resolve();
        };
        // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): an
        // un-rolled Dismiss broadcasts ONLY `save-dismissed` and never a
        // save-result, so this waiter carries a promptId-gated companion that
        // detaches BOTH listeners — without it an abandoned prompt stranded
        // the attack pipeline forever with two leaked window listeners. The
        // NEUTRAL outcome is no auto-miss (nothing adjudicated cannot punish
        // the attacker); the attacker keeps the rolled hit and the lane logs
        // the honest dismissal row instead of a fabricated save verdict.
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            detachRetireEcho();
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            logSaveDismissed(campaignName, {
                casterName: attackerName,
                abilityName: 'Unbreakable Majesty',
                targetName: attackerName,
                saveDc: majSaveDc,
                saveType: 'CHA',
                logPrefix: '[majesty]',
            });
            resolve();
        };
        // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit): the
        // admin-clear / campaign-DELETE lanes null-echo every live savePrompt-*
        // key before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
        // SavePromptModal retires its queued prompt SILENTLY on that echo —
        // neither window event fires, so this wait used to strand the attack
        // pipeline forever. The retire-echo listener rides the ONE shared
        // campaign SSE connection (subscribeToSSE — never a second EventSource)
        // and detects the null echo naming THIS pending prompt through the shared
        // detector (parseRetiredSavePromptEcho + findPendingSavePromptByKeySuffix,
        // the fleet's one canonical parse+match). Honest exit — the dismissed
        // companion's doctrine verbatim: NO auto-miss (nothing adjudicated
        // cannot punish the attacker), the attacker keeps the rolled hit, and
        // the lane logs the honest refusal row instead of a fabricated save
        // verdict. The falsifier: a normal resolve/dismiss dispatches its
        // window event BEFORE the cleared-key echo publishes, so the listener
        // is already detached — a trailing hygiene echo is inert.
        const handleRetireEcho = (event) => {
            const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
            if (!keySuffix) return;
            if (!findPendingSavePromptByKeySuffix([{ targetName: attackerName, promptId }], keySuffix)) return;
            detachRetireEcho();
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            logSaveRefusedExternally(campaignName, {
                casterName: attackerName,
                abilityName: 'Unbreakable Majesty',
                targetName: attackerName,
                saveDc: majSaveDc,
                saveType: 'CHA',
                logPrefix: '[majesty]',
            });
            resolve();
        };
        const detachRetireEcho = subscribeToSSE(campaignName, handleRetireEcho);
        window.addEventListener('save-result', handleSaveResult);
        window.addEventListener('save-dismissed', handleSaveDismissed);
        // no-timers plan T2 (was 30s fail-open): the prompt waits INDEFINITELY
        // — the player's save is their turn to take at their own pace
        // (AGENTS.md "No Game Timers"). Each handler removes its own pair on
        // arrival; the listener never races a clock.
    });
}

function applyBardicInspirationDefense({ context, target, campaignName, characters, effectiveD20Roll, effectiveAc }) {
    const biUsesRaw = getRuntimeValue(target.name, 'bardicInspirationUses', campaignName);
    const biUsesNum = (typeof biUsesRaw === 'object' && biUsesRaw !== null) ? biUsesRaw.current : (biUsesRaw != null ? Number(biUsesRaw) : (characters.find(c => c.name === target.name)?.computedStats?._trackedResources?.bardicInspirationUses?.current ?? 0));
    context.bardicInspirationDefense = hasBardicInspirationDefense(target.name, campaignName) && context._biDieSize && biUsesNum > 0;
    context.bardicInspirationDefenseDieSize = context._biDieSize;
    context.bardicInspirationDefenseTargetName = target.name;
    context.bardicInspirationDefenseAttackRoll = effectiveD20Roll;
    context.bardicInspirationDefenseBonus = context.effectiveBonus;
    context.bardicInspirationDefenseEffectiveAc = effectiveAc;
    // S284 (BI-defense popup spend convergence): the gate stamps the resolved
    // uses face — the SAME face its offer consumed (runtime bucket, falling
    // back to the target's computedStats _trackedResources mirror when the
    // bucket is unseeded: a mid-session-add character or an LR-null refill is
    // a LEGITIMATE unseeded state, #1317 — never corruption). AttackResultPopup
    // has no target-stats channel of its own; its spend fallback rides this
    // stamp (through the contextKeys whitelist + the popup flags copy) so an
    // unseeded bard's defense decrements from the book pool instead of reading
    // a fabricated 0. Stored always wins at spend time — the stamp only fills
    // the unseeded gap.
    context.bardicInspirationDefenseUses = biUsesNum;
}

function waitForVeerConfirm(targetName) {
    return new Promise((resolve) => {
        const handler = (event) => {
            if (event.detail.promptId !== `veer-${targetName}`) return;
            window.removeEventListener('veer-confirm', handler);
            resolve(event.detail.confirm);
        };
        window.addEventListener('veer-confirm', handler);
        // no-timers plan T2 (was 15s auto-true): the clock must never make
        // the player's Veer decision for them — wait indefinitely (AGENTS.md).
    });
}

function isIncapacitatedCheck(conditions) {
    return conditions?.some(c => {
        const cStr = typeof c === 'object' ? String(c.key || '') : String(c);
        return ['incapacitated'].includes(cStr.toLowerCase());
    });
}

async function runVeerRedirect({ target, campaignName, logEntry, state }) {
    const riderName = getRuntimeValue(target.name, 'mountedBy', campaignName);
    if (!riderName) return;
    const veerActive = getRuntimeValue(riderName, 'veerActive', campaignName);
    if (!veerActive) return;
    // 2024 feats.json "Veer": "if YOU don't have the Incapacitated condition"
    // — the gate is the rider's conditions only (contrast Leap Aside in the
    // same feat: "neither of you"). The mount's conditions are not a gate.
    const riderNotIncapacitated = !isIncapacitatedCheck(getRuntimeValue(riderName, 'activeConditions', campaignName));
    if (!riderNotIncapacitated) return;
    logEntry({
        type: 'ability_use',
        characterName: riderName,
        abilityName: 'Veer',
        description: `${riderName} uses Veer to redirect the attack from ${target.name} to themselves.`,
    });
    await setRuntimeValue(riderName, 'veerActive', null, campaignName);
    // No pre-wait state stamp: `state` is a local of resolveHit and the whole
    // chain is suspended at the await below, so nothing can read it mid-prompt
    // — the verdicts mutate state only where they are adjudicated (the
    // Unbreakable Majesty idiom).
    const redirectResult = await waitForVeerConfirm(target.name);
    if (redirectResult) {
        state.hit = true;
        state.isAutoMiss = false;
        logEntry({
            type: 'ability_use',
            characterName: riderName,
            abilityName: 'Veer',
            description: `${riderName} redirects the attack — it now hits ${riderName} instead of ${target.name}.`,
        });
    } else {
        // Decline = no redirect: the landed hit on the mount STANDS (2024
        // feats.json "Veer" makes the force optional) — no mutation needed,
        // state.hit already holds it (the runOnHitDefenses gate).
        logEntry({
            type: 'ability_use',
            characterName: riderName,
            abilityName: 'Veer',
            description: `${riderName} declined to use Veer. Attack hits ${target.name}.`,
        });
    }
}

function logHomingNatOneMiss(characterName, campaignName) {
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: 'Soul Blades',
        description: `${characterName} rolled a natural 1 with the Psychic Blade — an attack roll of 1 always misses; Homing Strikes was not attempted.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[homingStrikes] Log error:', e); });
}

// No-fallback law (B5-13 family / charter Class A — A3b die-guard wave, the
// protectiveFieldHandler resolveValidatedPsionicDie template): validate-first
// gate on the resolver's die face. The resolver refuses a corrupt/missing
// energy_die_type with a non-numeric face (the token survives verbatim —
// getPsionicEnergyDieSize returns null, no pair emitted); the pre-fix inline
// `Number(…) || 6` fabricated a d6 for a falsy/coercion-NaN face, and a
// TRUTHY non-numeric face ('d8') rode straight through into
// Math.floor(Math.random() * face) → NaN bonus. A valid die is used as-is
// (numeric strings included — Number() normalization, finite-and-positive,
// the family idiom); a corrupt/missing/non-positive die is refused LOUDLY
// (the helper names holder + raw face) and returns null — attemptHomingStrike
// returns before the roll, the spend, the hit-mark, and every log row.
function resolveValidatedPsionicDie(resolvedDie, characterName) {
    const dieSize = Number(resolvedDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(dieSize) || dieSize <= 0) {
        console.error('[hitResolution] psionic energy die is missing or corrupt — refusing to fabricate a die:', characterName, resolvedDie);
        return null;
    }
    return dieSize;
}

function attemptHomingStrike(state, result, { characterName, campaignName, context, ps, homingAc, effectiveD20Roll }) {
    // No-fallback law (A3b die-guard wave): validate-first on the resolver's
    // die face BEFORE the roll — the helper logged the defect loudly and
    // returns null. The refusal adjudicates nothing: no roll, no spend, no
    // hit-mark, no log rows, zero writes (developer guard: corrupt data is
    // not a feature face, so no refusal row — the result keeps its defaults,
    // 'nothing attempted', and the miss stands).
    const resolvedDie = evaluateAutoExpression('psionic_energy_die', ps);
    const psionicDieSize = resolveValidatedPsionicDie(resolvedDie, characterName);
    if (psionicDieSize == null) return;
    const psionicBonus = Math.floor(Math.random() * psionicDieSize) + 1;
    result.homingStrikesAttempted = true;
    const newTotal = effectiveD20Roll + context.bonus + psionicBonus;
    const newHit = homingAc != null ? (newTotal >= homingAc) : null;
    if (newHit === true) {
        const defaultMax = ps?._trackedResources?.psionicEnergy?.max || 0;
        const storedEnergy = getRuntimeValue(characterName, 'psionicEnergy', campaignName);
        const currentEnergy = Number(storedEnergy ?? defaultMax);
        // NaN-GATE family PART 2(5) WRITER-SIDE guard (fixpass⚠#371 census —
        // hitResolution.js:176 coercion feeds the spend below): `NaN > 0` is
        // FALSE so NaN faces already fail the gate closed, but +Infinity is
        // the fail-OPEN face (Infinity > 0 is true) — the write would stamp
        // Infinity − 1 = Infinity into the store (permanently; the gate never
        // refuses again). TWO-operand: the default leg (|| 0) is provably
        // finite, so non-finite is a corrupt stored bucket only. Refuse loudly
        // naming the defect + holder + stored face, the leg's own skip (no
        // spend, no hit-mark, no log row — a corrupt store is not an
        // exhaustion row), ZERO writes. Finiteness, not typeof; finite and
        // numeric-string faces untouched.
        if (storedEnergy != null && !Number.isFinite(currentEnergy)) {
            console.error('[hitResolution] Refusing Homing Strikes spend — stored psionicEnergy is not a finite number:', characterName, storedEnergy);
        } else if (currentEnergy > 0) {
            setRuntimeValue(characterName, 'psionicEnergy', currentEnergy - 1, campaignName);
            state.hit = true;
            result.homingStrikesUsed = true;
            result.homingStrikesBonus = psionicBonus;
            addEntry(campaignName, {
                type: 'ability_use',
                characterName,
                abilityName: 'Soul Blades',
                description: `${characterName} used Soul Blades (Homing Strikes) to turn a miss into a hit (total: ${newTotal} vs AC: ${homingAc}), consuming 1 Psionic Energy. Psionic Energy: ${currentEnergy - 1}/${defaultMax}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[homingStrikes] Log error:', e); });
        }
    } else if (newHit !== null) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName,
            abilityName: 'Soul Blades',
            description: `${characterName} tried Soul Blades (Homing Strikes) but even with the psionic die roll of ${psionicBonus}, the attack still missed (total: ${newTotal} vs AC: ${homingAc}).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[homingStrikes] Log error:', e); });
    }
}

function logHomingStrikesCheck(state, { characterName, campaignName, ps, isSoulknife, hasSoulBlades, isPsychicBlade }) {
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: 'Soul Blades',
        description: `Soul Blades (Homing Strikes) check: isSoulknife=${isSoulknife}, hasSoulBlades=${hasSoulBlades}, isPsychicBlade=${isPsychicBlade}, hit=${state.hit}. ps.class=${ps?.class?.name}, ps.major=${ps?.class?.major?.name}, level=${ps?.level}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[homingStrikes] Log error:', e); });
}

function resolveHomingStrikesFlags(ps, context, state, effectiveAc, targetAc) {
    const isSoulknife = ps?.class?.name === 'Rogue' && ps?.class?.major?.name === 'Soulknife';
    const hasSoulBlades = isSoulknife && ps?.level >= 9;
    const isPsychicBlade = context?.isPsychicBlade === true;
    const missToResolve = state.hit === false && !state.isAutoMiss;
    const homingAc = effectiveAc != null ? effectiveAc : targetAc;
    return { isSoulknife, hasSoulBlades, isPsychicBlade, missToResolve, homingAc };
}

function runHomingStrikes(state, { characterName, campaignName, context, ps, targetAc, effectiveAc, effectiveD20Roll }) {
    const result = { homingStrikesUsed: false, homingStrikesBonus: 0, homingStrikesAttempted: false };
    const { isSoulknife, hasSoulBlades, isPsychicBlade, missToResolve, homingAc } = resolveHomingStrikesFlags(ps, context, state, effectiveAc, targetAc);
    if (hasSoulBlades && isPsychicBlade && missToResolve) {
        if (effectiveD20Roll === 1) {
            logHomingNatOneMiss(characterName, campaignName);
        } else {
            attemptHomingStrike(state, result, { characterName, campaignName, context, ps, homingAc, effectiveD20Roll });
        }
    } else if (isPsychicBlade && missToResolve) {
        logHomingStrikesCheck(state, { characterName, campaignName, ps, isSoulknife, hasSoulBlades, isPsychicBlade });
    }
    return result;
}

function rollsWithinCriticalRange(criticalRange, effectiveD20Roll) {
    if (!criticalRange) return false;
    const match = criticalRange.match(/^(\d+)-(\d+)$/);
    if (!match) return false;
    const low = parseInt(match[1], 10);
    const high = parseInt(match[2], 10);
    return effectiveD20Roll >= low && effectiveD20Roll <= high;
}

async function applyUnerringStrike(state, { characterName, campaignName, context, targetName, targetAc, effectiveD20Roll }) {
    if (state.hit || state.isAutoMiss || context?.rollType !== 'attack' || !context?.isWeaponAttack) {
        return false;
    }
    const livingLegendActive = getRuntimeValue(characterName, 'livingLegendActive', campaignName);
    if (!livingLegendActive) return false;
    const unerringStrikeUsed = getRuntimeValue(characterName, 'unerringStrikeUsed', campaignName);
    if (unerringStrikeUsed) return false;
    state.hit = true;
    state.isAutoMiss = false;
    await setRuntimeValue(characterName, 'unerringStrikeUsed', true, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: 'Living Legend',
        description: `${characterName} used Unerring Strike on ${context.name} against ${targetName}: missed roll of ${effectiveD20Roll} + ${context.bonus} = ${effectiveD20Roll + context.bonus} vs AC ${targetAc} → turned into a hit.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[unerringStrike] Log error:', e); });
    return true;
}

// Validate-first guard (charter Class A no-fallback law — the PB-tail
// class-feature-DC family; canonical resolvers resolvePoisonSaveDc /
// resolveEnergyRedirectionSaveDc / resolveToppleSaveDc): the retired
// `ps?.proficiency || 0` + `dexAbility?.bonus || 0` tails FABRICATED a LOWER
// Death Strike save DC on a corrupt character row — PB derives from level,
// +2..+6 (never 0 or absent), and a missing/corrupt Dexterity row launders to
// a finite 0 indistinguishable from a rules-true +0 (per-caller direct-row
// inspection is the standing local solution — a missing row coerces
// Number(undefined) → NaN, a corrupt bonus is non-finite). The DC is LIVE:
// maybeStoreDeathStrike stores it on the death_strike targetEffect and
// handlePlainDamage resolveDeathStrike arms the target's RESOLVING save
// prompt with it (a failed save doubles the attack damage) — a fabricated DC
// rolls a book-wrong save verdict. FAILS CLOSED: loud console.error + null —
// the caller refuses BEFORE the targetEffects write (zero writes: no te row,
// no double-damage rider armed; the attack itself is adjudicated upstream and
// still resolves). NO refusal-log row (a corrupt row is NOT a feature-refusal
// row — refusalLog.js W13-A data-hole-guard law, console-only). Finiteness
// for the DEX mod (0/negative are rules-true); the +2..+6 integer census
// for PB.
function computeDeathStrikeSaveDc(ps) {
    const dexAbility = ps?.abilities?.find(a => a.name === 'Dexterity');
    const dexBonus = Number(dexAbility?.bonus);
    const prof = Number(ps?.proficiency);
    if (!Number.isFinite(dexBonus) || !(Number.isInteger(prof) && prof > 0)) {
        console.error('[hitResolution] Refusing Death Strike save DC — Dexterity bonus or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', ps?.name, { dexterityBonus: dexAbility?.bonus, proficiency: ps?.proficiency });
        return null;
    }
    return 8 + dexBonus + prof;
}

// Death Strike is a SUBCLASS feature (both rulesets: classes.json → Rogue →
// Assassin → level 17, automation type 'attack_rider' with trigger
// 'first_round_sneak_attack_hit' + damageDoubled — the collector routes it to
// automation.passives). Gate on the character's DERIVED automation so a
// non-Assassin sneak-attacker (e.g. lv20 Arcane Trickster) is never granted
// the double-damage te — findProcessedAttackRider (rules.js) scans the same
// buckets.
function hasDeathStrikeFeature(playerStats) {
    const automation = playerStats?.automation;
    if (!automation) return false;
    const riders = [
        ...(automation.passives || []),
        ...(automation.actions || []),
        ...(automation.bonusActions || []),
        ...(automation.reactions || []),
        ...(automation.specialActions || []),
    ];
    return riders.some(a => a?.type === 'attack_rider'
        && a?.trigger === 'first_round_sneak_attack_hit'
        && a?.damageDoubled === true);
}

async function maybeStoreDeathStrike(characterName, campaignName, context, targetName) {
    if (!hasDeathStrikeFeature(context?.playerStats)) return;
    const cs2 = await getCombatContext(campaignName);
    const currentRound2 = getCurrentCombatRound(campaignName);
    if (!cs2 || currentRound2 !== 1) return;
    const playerCreature2 = cs2.creatures?.find(c => c.name === characterName);
    if (playerCreature2 && playerCreature2.hasActed) return;
    const targetName2 = targetName || getTargetFromAttacker(cs2, characterName)?.name;
    if (!targetName2) return;
    // Corrupt-row refusal (the resolver console.errors): BEFORE the te write —
    // zero writes, no fabricated DC in the bucket (the attack itself already
    // resolved upstream).
    const saveDc = computeDeathStrikeSaveDc(context?.playerStats);
    if (saveDc === null) return;
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const deathStrikeEffect = {
        target: targetName2,
        source: 'Death Strike',
        effect: 'death_strike',
        saveType: 'CON',
        saveDc,
        saveAbility: 'DEX',
        damageDoubled: true,
    };
    const updatedEffects = [...storedEffects, deathStrikeEffect];
    writeTargetEffectsBucket(updatedEffects, campaignName);
}

// SP-109: Slow imposes a -2 AC penalty on the target while it is slowed.
// SP-125: Warding Bond grants the warded target +1 AC (from activeBuffs acBonus).
// MA-0341: Parry grants the parrying defender +2 AC vs the triggering attack.
// MA-1463: Shield Guardian Protection grants the amulet wearer +5 AC vs the
// triggering attack (ONE-SHOT activeBuffs stamp, MA-1170 shield fold shape).
function computeEffectiveAc(context, target, targetAc) {
    const coverAcBonus = context?.coverAcBonus || 0;
    return target ? targetAc + coverAcBonus + (context?.defensiveDuelistBonus || 0) + (context?.baitAndSwitchBonus || 0) + (context._shieldAcBonus || 0) + (context._shieldOfFaithAcBonus || 0) + (context._wardingBondAcBonus || 0) + (context._parryAcBonus || 0) + (context._guardianProtectionAcBonus || 0) - (context._slowAcPenalty || 0) : undefined;
}

function computeInitialHitState(context, target, effectiveD20Roll, effectiveAc) {
    return {
        hit: context.isAutoMiss ? false : (target ? (effectiveD20Roll + context.effectiveBonus >= effectiveAc) : undefined),
        isAutoMiss: context.isAutoMiss,
    };
}

// Sequential on-hit defenses — state.hit may flip between awaits, so each
// guard re-reads state exactly where it originally did.
async function runOnHitDefenses(state, { target, attackerName, campaignName, logEntry, context, characters, effectiveD20Roll, effectiveAc }) {
    // Unbreakable Majesty on hit
    if (state.hit && target) {
        await runUnbreakableMajesty({ target, attackerName, campaignName, logEntry, state });
    }

    // Combat Inspiration - Defense
    if (state.hit && target) {
        applyBardicInspirationDefense({ context, target, campaignName, characters, effectiveD20Roll, effectiveAc });
    }

    // Veer — mount redirect
    if (state.hit && target && context?.rollType === 'attack') {
        await runVeerRedirect({ target, campaignName, logEntry, state });
    }
}

function computeIsCrit(state, context, effectiveD20Roll, rollsInCriticalRange) {
    return !state.isAutoMiss && (DEBUG_FORCE_CRIT || effectiveD20Roll === 20 || context?.isAutoCrit || rollsInCriticalRange) && (state.hit || rollsInCriticalRange);
}

function resolveHitTargetName(context, target) {
    if (context?.rollType !== 'attack' && context?.rollType !== 'save') return undefined;
    return target?.name || context?.targetName;
}

export async function resolveHit({ characterName, campaignName, context, bonus: _bonus, effectiveD20Roll, target, characters, logEntry }) {
    const attackerName = context?.attackerName || characterName;
    const targetName = resolveHitTargetName(context, target);

    const targetAc = computeTargetAc(context, target, characters, campaignName);

    const effectiveAc = computeEffectiveAc(context, target, targetAc);
    const state = computeInitialHitState(context, target, effectiveD20Roll, effectiveAc);

    await runOnHitDefenses(state, { target, attackerName, campaignName, logEntry, context, characters, effectiveD20Roll, effectiveAc });

    // Soul Blades (Soulknife level 9) — Homing Strikes
    const ps = context?.playerStats;
    const homing = runHomingStrikes(state, { characterName, campaignName, context, ps, targetAc, effectiveAc, effectiveD20Roll });

    // Critical range check
    const rollsInCriticalRange = rollsWithinCriticalRange(context?.criticalRange, effectiveD20Roll);
    const isCrit = computeIsCrit(state, context, effectiveD20Roll, rollsInCriticalRange);

    // Unerring Strike (Living Legend)
    const unerringStrikeApplied = await applyUnerringStrike(state, { characterName, campaignName, context, targetName, targetAc, effectiveD20Roll });

    // Death Strike (Assassin level 17)
    if (state.hit && context?.sneakAttackDice > 0) {
        await maybeStoreDeathStrike(characterName, campaignName, context, targetName);
    }

    return { hit: state.hit, isAutoMiss: state.isAutoMiss, isCrit, unerringStrikeApplied, homingStrikesUsed: homing.homingStrikesUsed, homingStrikesBonus: homing.homingStrikesBonus, homingStrikesAttempted: homing.homingStrikesAttempted, targetAc, effectiveAc, effectiveD20Roll };
}
