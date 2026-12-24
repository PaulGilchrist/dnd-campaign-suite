import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js'
import { assertCanAct } from '../../services/combat/assertCanAct.js'
import { chargeSlot } from '../../services/combat/chargeEconomy.js'
import { hasNaturallyStealthy } from '../../services/combat/automation/automationPassives.js'
import { isWithinRange } from '../../services/rules/combat/rangeCheck.js'
import { stampDisengageActionEvent } from '../../services/automation/common/disengageEvent.js'
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'
// S302 — the book-true Hide-check producer (Phase 1+2): the 2014 Passive-
// Perception contest + the per-observer hidden-te write, shared with the
// bonus-action chooser's Hide grant. The fabricated flat DC 15 (a charter
// Class A no-fallback violation for 2014) is retired here; the 2024 DC 15 is
// book-true (PHB 2024 p.368) and stays. See hideCheckService.js for the cites.
import {
    isRules2024,
    isAlreadyHidden,
    resolveHideObservers,
    resolveObserverPerceptions,
    computeBeatenObservers,
    writeHiddenState,
    formatBeatenObservers,
    withHideStealthMarker,
} from '../../services/combat/conditions/hideCheckService.js'

const SIZE_ORDER = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];

// No-fallback law (charter Class A — fixpass#1016): validate-first — an
// unresolvable player size returns null (the obscured-by check honestly cannot
// compare sizes), never a fabricated 'Medium' (index 2). Every race row in both
// rulesets carries a size, so null is purely corrupt-data defense. The loud
// refusal lives at the consumer seam (findLargerObscuringCreature), where the
// check's determination is made.
function computePlayerSizeIndex(playerStats) {
    const size = playerStats?.size || playerStats?.race?.size;
    const index = sizeIndexFor(size, -1);
    return index === -1 ? null : index;
}

function sizeIndexFor(size, fallbackIndex) {
    const normalized = String(size || '').trim().toLowerCase();
    const index = SIZE_ORDER.findIndex(s => normalized === s.toLowerCase() || normalized.startsWith(`${s.toLowerCase()} `));
    return index === -1 ? fallbackIndex : index;
}

function findStealthSkill(playerStats) {
    return (playerStats?.abilities || []).flatMap(a => a.skills || []).find(s => s.name === 'Stealth');
}

// Pure: half proficiency added to Stealth when Jack of All Trades covers a non-proficient skill.
function jackOfAllTradesStealthAdjust(playerStats) {
    const isJackOfAllTrades = playerStats?.automation?.passives?.some(p => p.type === 'jack_of_all_trades');
    const isNotProficient = !playerStats?.skillProficiencies?.includes('Stealth');
    if (isJackOfAllTrades && isNotProficient) {
        // THEME 2.5 unification: trunk proficiency (rules.js folds bonuses.proficiency_bonus — Ioun Stone).
        const prof = playerStats.proficiency;
        return Math.floor(prof / 2);
    }
    return 0;
}

// Pure: resolve the Stealth check bonus from passive/skill modifiers.
function computeStealthBonus(conditionEffects, playerStats, exhaustionPenalty) {
    const ce = conditionEffects || {};
    const stealthSkill = findStealthSkill(playerStats);
    // 2024 PHB Exhaustion: every d20 test is reduced by the exhaustion penalty
    // (CharSheet.conditionEffects: exhausted = 2 * exhaustionLevel). The penalty
    // subtracts unconditionally AFTER the listed-or-zero bonus is selected —
    // mirrors computeGrappleCheckBonus's `checkBonus -= exhaustionPenalty`.
    let stealthBonus = (stealthSkill?.bonus ?? 0) - exhaustionPenalty;
    // Vestigial generic-check conditions removed here (test-maintain ledger pass #338):
    // `.includes('Stealth')` over the Charisma skills made the ce.wisCheckReplace
    // branch statically false (Stealth is a Dexterity skill; the guard was hardcoded
    // to the literal at birth in 1958e7b59 — it never bridged a 'Hide'-named skill,
    // and no skill named 'Hide' exists in disk data or any live campaign sheet).
    // wisCheckReplace stays live in the generic Charisma lane (CharAbilities.jsx),
    // where the argument is a variable skill.name. The tautology
    // `'Stealth' === 'Stealth'` on the Pass Without Trace guard was pure noise —
    // this lane is Stealth-only; only ce.passWithoutTraceBonus gates that live
    // bonus (pinned by useCharActionsHideAction.test.js).
    stealthBonus += jackOfAllTradesStealthAdjust(playerStats);
    if (ce.passWithoutTraceBonus) {
        stealthBonus += parseInt(ce.passWithoutTraceBonus, 10);
    }
    return stealthBonus;
}

function hasSkulkerFeat(playerStats) {
    return (playerStats?.feats || []).some(f => String(f).toLowerCase().includes('skulker'));
}

function hexDexDisadvantageApplies(conditionEffects) {
    return !!(conditionEffects?.hexAbilityCheckDisadvantage && conditionEffects?.hexAbilityCheckDisadvantageAbility === 'DEX');
}

function stealthAdvantageApplies(conditionEffects) {
    return !!(conditionEffects?.abilityCheckAdvantage && (!conditionEffects?.abilityCheckAdvantageSkill || conditionEffects.abilityCheckAdvantageSkill === 'Stealth'));
}

function peerlessStealthAdvantageApplies(conditionEffects) {
    return !!(conditionEffects?.peerlessAthleteAdvantageSkills && conditionEffects.peerlessAthleteAdvantageSkills.includes('Stealth'));
}

function applyAdvantageUnlessDisadvantaged(checkContext) {
    checkContext.forcedMode = checkContext.forcedMode === 'disadvantage' ? undefined : 'advantage';
}

// Pure: resolve advantage/disadvantage context + Skulker fog-of-war flag.
function resolveStealthCheckContext(conditionEffects, playerStats) {
    const checkContext = {};
    let skulkerFogOfWarApplied = false;
    if (conditionEffects?.abilityCheckDisadvantage) checkContext.forcedMode = 'disadvantage';
    if (!checkContext.forcedMode && hexDexDisadvantageApplies(conditionEffects)) checkContext.forcedMode = 'disadvantage';
    if (stealthAdvantageApplies(conditionEffects)) {
        applyAdvantageUnlessDisadvantaged(checkContext);
    }
    if (peerlessStealthAdvantageApplies(conditionEffects)) {
        applyAdvantageUnlessDisadvantaged(checkContext);
    }
    if (!checkContext.forcedMode && playerStats?.rules === '2024' && hasSkulkerFeat(playerStats)) {
        checkContext.forcedMode = 'advantage';
        skulkerFogOfWarApplied = true;
    }
    return { checkContext, skulkerFogOfWarApplied };
}

// S302: the citation clause that rides between "Hide successful!/failed!" and
// the "(d20: ...)" math — Skulker Fog of War / Naturally Stealthy obscurement.
// Empty for the baseline face. Shared by the 2024 DC lane AND the 2014 contest
// lane so the trait citation stays ONE shape. The NS clause OVERWRITES the
// Skulker clause when both apply (the pre-S302 builder order, preserved).
function hideCitationClause({ skulkerFogOfWarApplied, naturallyStealthyObscuredBy }) {
    let clause = '';
    if (skulkerFogOfWarApplied) clause = '(Advantage from Skulker - Fog of War) ';
    if (naturallyStealthyObscuredBy) {
        const obscurement = `${naturallyStealthyObscuredBy.name} (${naturallyStealthyObscuredBy.size}, at least one size larger)`;
        clause = `(Naturally Stealthy - obscured by ${obscurement}) `;
    }
    return clause;
}

// Pure: build the success popup description + log line for a 2024 Hide result
// (DC 15 — book-true for 2024, PHB 2024 p.368 — granting the Invisible
// condition the 2024 Magical-Ambush resolver reads).
function buildHideSuccessMessages({ d20Val, stealthBonus, rollTotal, dc, skulkerFogOfWarApplied, naturallyStealthyObscuredBy }) {
    const citation = hideCitationClause({ skulkerFogOfWarApplied, naturallyStealthyObscuredBy });
    const successDesc = `Hide successful! ${citation}(d20: ${d20Val} + ${stealthBonus} = ${rollTotal}) You gain the Invisible condition and advantage on Dexterity (Stealth) checks until you attack, take damage, or use Lesser Restoration to remove the condition.`;
    const successLog = `Stealth check: ${rollTotal} ${citation}(d20: ${d20Val} + ${stealthBonus}) vs DC ${dc} — Success. Gained Invisible condition and advantage on Stealth checks.`;
    return { successDesc, successLog };
}

// Pure: build the failure popup description + log line for a 2024 Hide result.
function buildHideFailureMessages({ d20Val, stealthBonus, rollTotal, dc, skulkerFogOfWarApplied, naturallyStealthyObscuredBy }) {
    const citation = hideCitationClause({ skulkerFogOfWarApplied, naturallyStealthyObscuredBy });
    const failDesc = `Hide failed! ${citation}(d20: ${d20Val} + ${stealthBonus} = ${rollTotal}) You remain visible.`;
    const failLog = `Stealth check: ${rollTotal} ${citation}(d20: ${d20Val} + ${stealthBonus}) vs DC ${dc} — Failure. Did not gain the Invisible condition.`;
    return { failDesc, failLog };
}

// Pure: build the success popup description + log line for a 2014 Hide result —
// the Passive-Perception CONTEST (no flat DC; Basic Rules 2014 ch.7 "HIDING").
// The beaten observers (whose Passive Wisdom (Perception) the check strictly
// beat) are named in the copy; they become the hidden te's observers list.
// alreadyInvisible (S310): the reveal marker was withheld because another
// effect's invisibility is already active — the copy says so, in the 2024
// chooser leg's voice (the grant's success outcome is kept).
function buildHideContestSuccessMessages({ d20Val, stealthBonus, rollTotal, beaten, skulkerFogOfWarApplied, naturallyStealthyObscuredBy, alreadyInvisible }) {
    const citation = hideCitationClause({ skulkerFogOfWarApplied, naturallyStealthyObscuredBy });
    const beatenList = formatBeatenObservers(beaten);
    const alreadyInvisibleClause = alreadyInvisible
        ? ' You are already invisible from another effect; its duration is untouched.'
        : '';
    const successDesc = `Hide successful! ${citation}(d20: ${d20Val} + ${stealthBonus} = ${rollTotal}) You are hidden from ${beatenList} until you attack, take damage, or a creature finds you.${alreadyInvisibleClause}`;
    const successLog = `Stealth check: ${rollTotal} ${citation}(d20: ${d20Val} + ${stealthBonus}) vs Passive Wisdom (Perception) — Success. Hidden from ${beatenList}.${alreadyInvisibleClause}`;
    return { successDesc, successLog };
}

// Pure: build the failure popup description + log line for a 2014 Hide result —
// no observer's Passive Wisdom (Perception) was beaten.
function buildHideContestFailureMessages({ d20Val, stealthBonus, rollTotal, skulkerFogOfWarApplied, naturallyStealthyObscuredBy }) {
    const citation = hideCitationClause({ skulkerFogOfWarApplied, naturallyStealthyObscuredBy });
    const failDesc = `Hide failed! ${citation}(d20: ${d20Val} + ${stealthBonus} = ${rollTotal}) No observer's Passive Wisdom (Perception) was beaten — you remain visible.`;
    const failLog = `Stealth check: ${rollTotal} ${citation}(d20: ${d20Val} + ${stealthBonus}) vs Passive Wisdom (Perception) — Failure. No observer beaten; you remain visible.`;
    return { failDesc, failLog };
}

// Pure: resolve the grapple check skill + bonus — Strength (Athletics)
// (Monk uses Dexterity (Acrobatics)). Uses the canonical computed skill
// channel (abilities[].skills bonus, as computed by abilityCalc.getAbilities),
// falling back to ability modifier + proficiency when proficient.
// JoAT adds half PB only when NOT proficient (no stacking).
function abilityModOf(playerStats, abilityName) {
    return playerStats?.abilities?.find(a => a.name === abilityName)?.bonus || 0;
}

// TARGET-lane PB derivation ONLY (monsters/NPCs — targetProficiencyBonus below):
// a target's proficiency bonus comes from its OWN level when not listed on its
// row. The PLAYER lane reads playerStats.proficiency (the trunk) instead —
// THEME 2.5 unification (owner ruling 2026-12-21) — so this helper is no
// longer a player proficiency recomputer.
function proficiencyBonusForLevel(level) {
    return Math.floor((level - 1) / 4 + 2);
}

function jackOfAllTradesHalfBonus(playerStats) {
    const isJackOfAllTrades = playerStats?.automation?.passives?.some(p => p.type === 'jack_of_all_trades');
    if (!isJackOfAllTrades) return 0;
    // THEME 2.5 unification: trunk proficiency (rules.js folds bonuses.proficiency_bonus — Ioun Stone).
    return Math.floor(playerStats.proficiency / 2);
}

function findSheetSkill(playerStats, skillName) {
    return (playerStats?.abilities || []).flatMap(a => a.skills || []).find(s => s.name === skillName);
}

function computeGrappleCheckBonus(playerStats, exhaustionPenalty) {
    const isMonk = playerStats.class?.name === 'Monk';
    const useAbility = isMonk ? 'Dexterity' : 'Strength';
    const skillName = isMonk ? 'Acrobatics' : 'Athletics';
    const isProficient = !!playerStats.skillProficiencies?.includes(skillName);
    const listedSkillBonus = findSheetSkill(playerStats, skillName)?.bonus;
    let checkBonus;
    if (listedSkillBonus != null) {
        checkBonus = listedSkillBonus;
    } else {
        // THEME 2.5 unification: trunk proficiency (rules.js folds bonuses.proficiency_bonus — Ioun Stone).
        checkBonus = abilityModOf(playerStats, useAbility) + (isProficient ? playerStats.proficiency : 0);
    }
    if (!isProficient) checkBonus += jackOfAllTradesHalfBonus(playerStats);
    checkBonus -= exhaustionPenalty;
    return { isMonk, useAbility, skillName, checkBonus };
}

// Pure: read a listed skill total from a target's skill data, supporting
// array ([{name, bonus}]), dict keyed by skill ({modifier} or number) forms.
function findListedSkillBonus(skills, skillName) {
    if (!skills) return null;
    if (Array.isArray(skills)) {
        const hit = skills.find(s => s?.name === skillName);
        return hit?.bonus ?? null;
    }
    const hit = skills[skillName];
    if (hit == null) return null;
    return typeof hit === 'number' ? hit : (hit.modifier ?? null);
}

// Pure: target's total for one contest skill from target-local data only
// (monster skills dict from monsters.json, NPC skillBonuses, player computedStats).
function resolveTargetListedSkillTotal(target, skillName) {
    const totals = [
        findListedSkillBonus(target?.skillBonuses, skillName),
        findListedSkillBonus(target?.computedStats?.skillBonuses, skillName),
        findListedSkillBonus(target?.skills, skillName),
        findListedSkillBonus(target?.computedStats?.skills, skillName),
        findSheetSkill({ abilities: target?.computedStats?.abilities }, skillName)?.bonus,
        findSheetSkill({ abilities: target?.abilities }, skillName)?.bonus,
    ];
    return totals.find(total => total != null) ?? null;
}

function targetProficiencyBonus(target) {
    if (target?.proficiency_bonus != null) return target.proficiency_bonus;
    const level = target?.computedStats?.level ?? target?.level;
    return level != null ? proficiencyBonusForLevel(level) : 0;
}

export default function useCharActionsBaseActions({
    cannotAct,
    getRuntimeValue,
    setRuntimeValue,
    rollSkillCheck,
    rollAbilityCheck,
    addEntry,
    setPopupHtml,
    playerStats,
    campaignName,
    exhaustionPenalty,
    conditionEffects,
    toggleBuff,
    addExpiration,
    loadCombatSummary,
    getMonsterData,
}) {
    async function findLargerObscuringCreature() {
        // No-fallback law (charter Class A — fixpass#1016): the player-size leg
        // of the obscured-by comparison validates FIRST. A missing or
        // unrecognizable size refuses the check loudly here (the error names the
        // character + the missing field) BEFORE the combat-summary scan — the
        // old `|| 'Medium'` tail FABRICATED a Medium size into the comparison,
        // so a corrupt sheet could claim (or lose) the "at least one size
        // larger" obscured-by citation on a size it never carried. null is the
        // honest "cannot confirm a larger creature" determination — the same
        // face as "no larger creature in reach" (the baseline copy, already
        // pinned by the same-size boundary test in the naturallyStealthy lane).
        // The Hide action itself is size-independent and proceeds on its own
        // contract. Valid sizes are byte-identical.
        const playerSizeIndex = computePlayerSizeIndex(playerStats);
        if (playerSizeIndex == null) {
            console.error(`[useCharActionsBaseActions] findLargerObscuringCreature: no resolvable player size for ${playerStats?.name} (playerStats.size / playerStats.race.size missing or unrecognizable) — refusing to fabricate a size; the obscured-by check cannot confirm a larger creature.`);
            return null;
        }
        const cs = await loadCombatSummary(campaignName);
        const creatures = Array.isArray(cs?.creatures) ? cs.creatures : [];
        for (const creature of creatures) {
            if (!creature || creature.name === playerStats.name) continue;
            if (creature.currentHp === 0) continue;
            let sizeLabel = creature.size || '';
            let sizeIndex = sizeIndexFor(sizeLabel, -1);
            if (sizeIndex === -1) {
                const monsterData = await getMonsterData(creature.name, creatures);
                sizeLabel = monsterData?.size || '';
                sizeIndex = sizeIndexFor(sizeLabel, -1);
            }
            if (sizeIndex < playerSizeIndex + 1) continue;
            if (await isWithinRange(playerStats.name, creature.name, 5)) {
                return { name: creature.name, size: SIZE_ORDER[sizeIndex] };
            }
        }
        return null;
    }

    // S302: the 2024 leg — DC 15 (book-true, PHB 2024 p.368) granting the
    // Invisible condition + the advantage_on_stealth buff. Unchanged grant
    // shape; the reveal seams (hiddenRevealService) now ENFORCE the popup's
    // "until you attack, take damage" promise.
    async function resolveHide2024({ rollTotal, d20Val, stealthBonus, skulkerFogOfWarApplied, naturallyStealthyObscuredBy }) {
        const dc = 15;
        const success = rollTotal >= dc;
        const msgArgs = { d20Val, stealthBonus, rollTotal, dc, skulkerFogOfWarApplied, naturallyStealthyObscuredBy };
        if (success) {
            const currentConditions = getRuntimeValue(playerStats.name, 'activeConditions', campaignName) || [];
            const newConditions = [...currentConditions, 'invisible'];
            await setRuntimeValue(playerStats.name, 'activeConditions', newConditions, campaignName);
            // S306: merge, never drop — the reveal marker (hiddenRevealService's
            // positive-marker gate) survives a pre-existing advantage_on_stealth
            // buff (Blessing of the Trickster); see withHideStealthMarker.
            const activeBuffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName) || [];
            await setRuntimeValue(playerStats.name, 'activeBuffs', withHideStealthMarker(activeBuffs), campaignName);
            const { successDesc, successLog } = buildHideSuccessMessages(msgArgs);
            setPopupHtml({ type: 'automation_info', name: 'Hide', description: successDesc });
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Hide',
                description: successLog,
            }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
        } else {
            const { failDesc, failLog } = buildHideFailureMessages(msgArgs);
            setPopupHtml({ type: 'automation_info', name: 'Hide', description: failDesc });
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Hide',
                description: failLog,
            }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
        }
    }

    // S302: the 2014 leg — the Passive-Perception CONTEST (no flat DC). The
    // Stealth total is compared against every GM-board observer's Passive
    // Wisdom (Perception); the creatures it strictly beat become the per-
    // observer hidden te's observers list (S287 shape). 2014 hiding grants the
    // HIDDEN state, NOT the Invisible condition.
    async function resolveHide2014({ rollTotal, d20Val, stealthBonus, skulkerFogOfWarApplied, naturallyStealthyObscuredBy }) {
        const cs = await loadCombatSummary(campaignName);
        const observerRows = resolveHideObservers(cs, playerStats.name);
        if (observerRows.length === 0) {
            // No hostile creature can observe the hider — there is nothing to
            // contest. NO hidden row is written: an empty observers list means
            // hidden-from-ALL in the S287 fold, which would be a fabrication.
            setPopupHtml({ type: 'automation_info', name: 'Hide', description: 'No hostile creatures can observe you — there is nothing to hide from.' });
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Hide',
                description: 'Hide: no hostile creatures on the board to contest — nothing to hide from; no hidden state recorded.',
            }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
            return;
        }
        const creatures = Array.isArray(cs?.creatures) ? cs.creatures : [];
        const perceptions = await resolveObserverPerceptions(observerRows, creatures, getMonsterData);
        const beaten = computeBeatenObservers(perceptions, rollTotal);
        if (beaten.length > 0) {
            writeHiddenState(campaignName, playerStats.name, beaten.map(o => o.name));
            // S310 (S309 family extension): the reveal marker is the key that
            // unlocks hiddenRevealService's leg-2 name strip (removeHiddenState
            // removes EVERY 'invisible' condition row while the marker is
            // present — bare strings carry no provenance). A marker stamped
            // OVER a pre-existing SPELL invisibility would let a Hide
            // terminator (attack/cast/damage) cut the spell's duration short —
            // 2014 Invisibility ends on attack/cast, NOT damage, and Greater
            // Invisibility exists to survive hostile actions. So over a
            // pre-existing invisibility this leg stamps NO marker (the hidden
            // te above IS Hide's own state — leg 1 strips it on its own gate,
            // sound); the success outcome is KEPT. The 2024 leg needs no
            // post-roll guard: its already-invisible case is refused pre-roll
            // at handleHideAction (the stamp block is unreachable then).
            const currentConditions = getRuntimeValue(playerStats.name, 'activeConditions', campaignName) || [];
            const alreadyInvisible = currentConditions.some(c => String(c).toLowerCase() === 'invisible');
            if (!alreadyInvisible) {
                // S306: merge, never drop (same family fix as the 2024 leg above).
                const activeBuffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName) || [];
                await setRuntimeValue(playerStats.name, 'activeBuffs', withHideStealthMarker(activeBuffs), campaignName);
            }
            const { successDesc, successLog } = buildHideContestSuccessMessages({ d20Val, stealthBonus, rollTotal, beaten, skulkerFogOfWarApplied, naturallyStealthyObscuredBy, alreadyInvisible });
            setPopupHtml({ type: 'automation_info', name: 'Hide', description: successDesc });
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Hide',
                description: successLog,
            }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
        } else {
            const { failDesc, failLog } = buildHideContestFailureMessages({ d20Val, stealthBonus, rollTotal, skulkerFogOfWarApplied, naturallyStealthyObscuredBy });
            setPopupHtml({ type: 'automation_info', name: 'Hide', description: failDesc });
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Hide',
                description: failLog,
            }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
        }
    }

    async function handleHideAction() {
        // L5-001/002: enforcement gate (no-op while enforcement off). Charge is
        // deferred until the Stealth roll actually fires — the "already hidden"
        // refusal below must not consume the action.
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'action', cannotAct, setPopupHtml, source: 'hide-action' }).allowed) return;
        const rules2024 = isRules2024(playerStats);
        // Already-hidden refusal — ruleset-aware (S302): the 2014 lane keys the
        // per-observer hidden te state (S287's reader); the 2024 lane keys the
        // Invisible condition it grants.
        if (rules2024) {
            const currentConditions = getRuntimeValue(playerStats.name, 'activeConditions', campaignName) || [];
            const isAlreadyInvisible = currentConditions.some(c => String(c).toLowerCase() === 'invisible');
            if (isAlreadyInvisible) {
                setPopupHtml({ type: 'automation_info', name: 'Hide', description: 'You are already hidden (Invisible condition active).' });
                return;
            }
        } else if (isAlreadyHidden(playerStats.name, campaignName)) {
            setPopupHtml({ type: 'automation_info', name: 'Hide', description: 'You are already hidden.' });
            return;
        }
        const stealthBonus = computeStealthBonus(conditionEffects, playerStats, exhaustionPenalty);
        const { checkContext, skulkerFogOfWarApplied } = resolveStealthCheckContext(conditionEffects, playerStats);
        const naturallyStealthyObscuredBy = hasNaturallyStealthy(playerStats) ? await findLargerObscuringCreature() : null;
        // L5-002: the Hide action is taken here — charge the action slot.
        chargeSlot({ creatureName: playerStats.name, bucket: 'action', campaignName });
        await rollSkillCheck('Stealth', stealthBonus, checkContext);
        await new Promise(resolve => setTimeout(resolve, 50));
        const lastAttackData = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        const rollTotal = lastAttackData?.total;
        const d20Val = lastAttackData?.d20 ?? '?';
        const msgArgs = { rollTotal, d20Val, stealthBonus, skulkerFogOfWarApplied, naturallyStealthyObscuredBy };
        if (rules2024) {
            await resolveHide2024(msgArgs);
        } else {
            await resolveHide2014(msgArgs);
        }
    }

    async function handleDodgeAction() {
        // L5-001: enforcement gate (no-op while enforcement off).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'action', cannotAct, setPopupHtml, source: 'dodge-action' }).allowed) return;
        const result = toggleBuff(
            playerStats.name,
            'Dodge',
            { effect: 'dodge', duration: 'until_start_of_next_turn' },
            campaignName,
            playerStats.name
        );
        // L5-002: activating Dodge takes the action; toggling it off is free.
        if (!result.wasActive) {
            chargeSlot({ creatureName: playerStats.name, bucket: 'action', campaignName });
        }
        // BA-001: 2014 Dodge also grants advantage on Dexterity saving throws;
        // 2024 Dodge is attack-roll disadvantage only (public/data manifest BA-001).
        const dexSaveClause = playerStats.rules === '2024'
            ? ''
            : ' You have advantage on Dexterity saving throws.';
        if (!result.wasActive) {
            addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
                { type: 'remove_active_buff', buffName: 'Dodge' }
            ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: 'Dodge',
                description: `${playerStats.name} takes the Dodge action. Attackers have disadvantage on attacks against you until the start of your next turn.${dexSaveClause}`,
            }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
        }
        setPopupHtml({
            type: 'automation_info',
            name: 'Dodge',
            description: result.wasActive
                ? 'Dodge deactivated.'
                : `Dodge activated. Attackers have disadvantage on attacks against you until the start of your next turn.${dexSaveClause}`,
        });
    }

    function grappleForcedMode(current, mode) {
        if (mode !== 'advantage') return mode;
        return current === 'disadvantage' ? undefined : 'advantage';
    }

    function resolveGrappleCheckContext(isMonk, useAbility) {
        const ce = conditionEffects || {};
        const ctx = {};
        if (isMonk && ce.peerlessAthleteAdvantageSkills?.includes(useAbility)) {
            ctx.forcedMode = grappleForcedMode(ctx.forcedMode, 'advantage');
        } else if (ce.strCheckDisadvantage) {
            ctx.forcedMode = 'disadvantage';
        }
        if (ce.abilityCheckDisadvantage) ctx.forcedMode = 'disadvantage';
        if (!ctx.forcedMode && ce.hexAbilityCheckDisadvantage && ce.hexAbilityCheckDisadvantageAbility === useAbility) ctx.forcedMode = 'disadvantage';
        if (ce.abilityCheckAdvantage && (!ce.abilityCheckAdvantageSkill || ce.abilityCheckAdvantageSkill === useAbility)) {
            ctx.forcedMode = grappleForcedMode(ctx.forcedMode, 'advantage');
        }
        return ctx;
    }

    // Pure: player target — look up an ability bonus from its combatSummary creature entry.
    function resolvePlayerTargetAbilityBonus(target, cs, abilityName) {
        const targetCharacter = cs?.creatures?.find(c => c.name === target.name);
        const ability = targetCharacter?.computedStats?.abilities?.find(a => a.name === abilityName) || targetCharacter?.abilities?.find(a => a.name === abilityName);
        return ability?.bonus || 0;
    }

    function findAbilityBonus(entries, abilityName) {
        const ability = entries.find(a => a.name === abilityName);
        return ability?.bonus;
    }

    async function resolveTargetAbilityMod(target, cs, abilityName, modKey) {
        if (target.computedStats?.abilities) {
            const bonus = findAbilityBonus(target.computedStats.abilities, abilityName);
            if (bonus != null) return bonus;
        }
        if (target.abilities) {
            const bonus = findAbilityBonus(target.abilities, abilityName);
            if (bonus != null) return bonus;
        }
        if (target.ability_score_modifiers?.[modKey] != null) return target.ability_score_modifiers[modKey];
        if (target.type === 'player') return resolvePlayerTargetAbilityBonus(target, cs, abilityName);
        const monsterData = await getMonsterData(target.name, cs?.creatures || []);
        return monsterData?.ability_score_modifiers?.[modKey] ?? null;
    }

    // RAW PHB grapple: contested by the target's Strength (Athletics) or
    // Dexterity (Acrobatics) check (target's choice). No contested-check
    // chooser seam exists app-wide, so auto-resolve against the target's
    // higher skill total and log which skill was used.
    async function resolveTargetContest(target, cs) {
        const candidates = [
            { skillName: 'Athletics', abilityName: 'Strength', modKey: 'str' },
            { skillName: 'Acrobatics', abilityName: 'Dexterity', modKey: 'dex' },
        ];
        let best = null;
        for (const candidate of candidates) {
            const profList = target.skillProficiencies || target.proficientSkills || target.computedStats?.skillProficiencies || [];
            let total = resolveTargetListedSkillTotal(target, candidate.skillName);
            if (total == null) {
                const mod = await resolveTargetAbilityMod(target, cs, candidate.abilityName, candidate.modKey);
                if (mod == null) continue;
                total = mod + (profList.includes(candidate.skillName) ? targetProficiencyBonus(target) : 0);
            }
            if (!best || total > best.total) best = { skillName: candidate.skillName, total };
        }
        if (!best) {
            console.error(`[useCharActionsBaseActions] grapple contest: no resolvable Athletics/Acrobatics data for ${target.name}`);
            return { skillName: 'Athletics', total: 0 };
        }
        return best;
    }

    function buildGrappleContestPhrase(target, contest) {
        const signed = contest.total >= 0 ? '+' : '';
        return `${target.name} ${contest.skillName} (${signed}${contest.total})`;
    }

    async function applyGrappleSuccess({ target, cs, useAbility, skillName, checkBonus, rollTotal, d20Val, contest }) {
        const combatSummary = cs;
        if (combatSummary?.creatures) {
            const targetCreature = combatSummary.creatures.find(c => c.name === target.name);
            if (targetCreature) {
                const storedConditions = getRuntimeValue(targetCreature.name, 'activeConditions') || [];
                const filtered = storedConditions.filter(c => String(c).toLowerCase() !== 'grappled');
                await setRuntimeValue(targetCreature.name, 'activeConditions', [...filtered, 'grappled'], campaignName);
            }
        }
        const contestPhrase = buildGrappleContestPhrase(target, contest);
        setPopupHtml({ type: 'automation_info', name: 'Grapple', description: `Grapple successful! (d20: ${d20Val} + ${checkBonus} = ${rollTotal}) vs ${contestPhrase}. Target is now grappled.` });
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Grapple',
            description: `${useAbility} (${skillName}) check: ${rollTotal} (d20: ${d20Val} + ${checkBonus}) vs ${contestPhrase} contest — Success. Target is now grappled.`,
        }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
    }

    async function reportGrappleFailure({ target, useAbility, skillName, checkBonus, rollTotal, d20Val, contest }) {
        const contestPhrase = buildGrappleContestPhrase(target, contest);
        setPopupHtml({ type: 'automation_info', name: 'Grapple', description: `Grapple failed! (d20: ${d20Val} + ${checkBonus} = ${rollTotal}) vs ${contestPhrase}. Target is not grappled.` });
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Grapple',
            description: `${useAbility} (${skillName}) check: ${rollTotal} (d20: ${d20Val} + ${checkBonus}) vs ${contestPhrase} contest — Failure. Target is not grappled.`,
        }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
    }

    async function handleGrappleAction() {
        // L5-001: enforcement gate (no-op while enforcement off).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'action', cannotAct, setPopupHtml, source: 'grapple-action' }).allowed) return;
        const cs = await loadCombatSummary(campaignName);
        const target = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
        if (!target) {
            setPopupHtml({ type: 'automation_info', name: 'Grapple', description: 'No target selected. Select a target in combat first.' });
            return;
        }
        const targetConditions = target.conditions || [];
        const isTargetAlreadyGrappled = targetConditions.some(c => String(c).toLowerCase() === 'grappled');
        if (isTargetAlreadyGrappled) {
            setPopupHtml({ type: 'automation_info', name: 'Grapple', description: 'Target is already grappled.' });
            return;
        }
        const { isMonk, useAbility, skillName, checkBonus } = computeGrappleCheckBonus(playerStats, exhaustionPenalty);
        const checkContext = resolveGrappleCheckContext(isMonk, useAbility);
        // L5-002: the grapple contest is taken here — charge the action slot.
        chargeSlot({ creatureName: playerStats.name, bucket: 'action', campaignName });
        await rollAbilityCheck(useAbility, checkBonus, checkContext);
        await new Promise(resolve => setTimeout(resolve, 50));
        const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        const rollTotal = lastAttack?.total;
        const d20Val = lastAttack?.d20 ?? '?';
        const contest = await resolveTargetContest(target, cs);
        const success = rollTotal > contest.total;
        if (success) {
            await applyGrappleSuccess({ target, cs, useAbility, skillName, checkBonus, rollTotal, d20Val, contest });
        } else {
            await reportGrappleFailure({ target, useAbility, skillName, checkBonus, rollTotal, d20Val, contest });
        }
    }

    // PP173/#402 Wave 19 — the base Disengage action lane: the CharActions.jsx
    // base-action row's Disengage span was tooltip-only (base-action-info, no
    // click handler), so the 2024 Sentinel Guardian disjunct ("takes the
    // Disengage action") had NO event source. This click stamps the
    // campaign-level lastDisengageAction event (common/disengageEvent.js —
    // the #398 lastSpellCast shape: round from the SYNC cached board, the
    // gate's round-seam staleness guard reads it). OWNER-RIDER (ruled YES
    // 2026-12-19, supersedes the #794 event-only pin): the click ALSO writes
    // the no_opportunity_attacks state — the self-target te + single expiry
    // clock, byte-mirroring the verified bonusActionChoiceHandler.grantDisengage
    // lane (the state STAYS — OA enforcement consumes it via opportunityTrigger;
    // the event is the disjunct's own read path, additive, never a dual reader
    // of the state).
    // L5 lane shape mirrors the verified Hide/Dodge/Grapple siblings:
    // enforcement gate (no-op while enforcement off) → action-slot charge
    // (Disengage is an Action, L5-002) → state write → event stamp → popup +
    // ability_use row (every-automation-logs).
    async function handleDisengageAction() {
        // L5-001: enforcement gate (no-op while enforcement off).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'action', cannotAct, setPopupHtml, source: 'disengage-action' }).allowed) return;
        // L5-002: taking the Disengage action spends the action slot.
        chargeSlot({ creatureName: playerStats.name, bucket: 'action', campaignName });
        // Owner-rider (ruled YES 2026-12-19): the RAW OA-protection state —
        // the canonical self-target te row through writeTargetEffectsBucket
        // (the 2026-12-01 owner ruling's canonical home for every targetEffects
        // write) + the single until-start-of-next-turn expiry clock on the
        // lane's injected addExpiration channel (the Dodge lane's own channel).
        const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        await writeTargetEffectsBucket([
            ...storedEffects,
            { target: playerStats.name, source: 'Disengage', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], campaignName);
        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Disengage', target: playerStats.name },
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
        stampDisengageActionEvent({ creatureName: playerStats.name, sourceName: 'Disengage', campaignName });
        setPopupHtml({
            type: 'automation_info',
            name: 'Disengage',
            description: `${playerStats.name} takes the Disengage action. Your movement does not provoke opportunity attacks for the rest of the turn.`,
        });
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Disengage',
            description: `${playerStats.name} takes the Disengage action. Their movement does not provoke opportunity attacks for the rest of the turn.`,
        }).catch((e) => { console.error("[useCharActionsBaseActions:log-error]", e); });
    }

    return {
        handleHideAction,
        handleDodgeAction,
        handleGrappleAction,
        handleDisengageAction,
    };
}
