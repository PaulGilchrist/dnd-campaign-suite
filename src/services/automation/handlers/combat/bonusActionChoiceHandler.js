import { checkOncePerTurn, markOncePerTurn } from '../../common/oncePerTurn.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';
// S302 — the book-true Hide-check producer (Phase 1+2), SHARED with the base
// Hide lane (useCharActionsBaseActions.handleHideAction). This chooser's Hide
// grant is the Class-C family twin that carried the same fabricated flat DC;
// the 2014 leg now runs the Passive-Perception contest + per-observer hidden
// te, the 2024 leg keeps the book-true DC 15 → Invisible grant.
import { loadCombatSummary } from '../../../encounters/combatData.js';
import { getMonsterData } from '../../../npcs/monsterUtils.js';
import {
    isRules2024,
    resolveHideObservers,
    resolveObserverPerceptions,
    computeBeatenObservers,
    writeHiddenState,
    formatBeatenObservers,
    withHideStealthMarker,
} from '../../../combat/conditions/hideCheckService.js';

const INTERNAL_SKILL_CHECK_EVENT = 'internal-skill-check';
// 2024 Hide DC — book-true (PHB 2024 p.368: "you must succeed on a DC 15
// Dexterity (Stealth) check"). The 2014 lane has NO flat DC (a Passive-
// Perception contest — hideCheckService.js); this constant serves the 2024
// branch only.
const HIDE_DC = 15;

// ONE-ROW-PER-USE LOG INVARIANT (backlog 2026-12-02 run AB): this handler and its
// grants NEVER write campaign-log rows. The single `ability_use` row per chooser
// commit is produced by BonusActionChoiceModal.handleApply ("<Option> selected —
// <effect + duration>"), mirroring the attack chain's one-row-per-action law.

function findStealthBonus(playerStats) {
    const stealthSkill = (playerStats?.abilities || []).flatMap(a => a.skills || []).find(s => s.name === 'Stealth');
    return stealthSkill?.bonus ?? 0;
}

// CLA-067 Dash: +Speed speed_boost buff (same shape as Dread Ambush / buffHandler dash
// lanes; consumed by charSummaryCalc buffSpeedBonus), removed via name-scoped
// remove_active_buff clock anchored to the character's next turn (same verified anchor
// approximation as Dodge — same-round expiry never fires, playbook §38).
async function grantDashSpeed(action, playerStats, campaignName) {
    const name = playerStats.name;
    const speed = playerStats.speed || 30;
    const storedBuffs = getRuntimeValue(name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    const cleaned = buffs.filter(b => !(b.name === action.name && b.effect === 'speed_boost'));
    await setRuntimeValue(name, 'activeBuffs', [
        ...cleaned,
        { name: action.name, effect: 'speed_boost', speedBonus: speed, duration: 'until_end_of_turn' },
    ], campaignName);
    addExpiration({ attackerName: name, targetName: name, effects: [
        { type: 'remove_active_buff', buffName: action.name },
    ], campaignName, rounds: undefined, expireOnCreatureName: name });
    return `You take the Dash bonus action. Speed doubled ${speed} → ${speed * 2} ft until the end of the turn.`;
}

// CLA-067 Disengage: self-target no_opportunity_attacks te — mirrors the verified
// Step of the Wind / Tactical Shift lanes (registered te, consumed via
// computeConditionEffects riderCannotOpportunityAttack + "No OA" badge).
// PP173/#402 Wave 19: the Disengage-action EVENT stamps ALONGSIDE the state
// write (the te STAYS — OA enforcement consumes it; the event is the 2024
// Sentinel Guardian disjunct's own read path, common/disengageEvent.js).
async function grantDisengage(action, playerStats, campaignName) {
    const name = playerStats.name;
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    await writeTargetEffectsBucket([
        ...storedEffects,
        { target: name, source: action.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
    ], campaignName);
    addExpiration({ attackerName: name, targetName: name, effects: [
        { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: action.name, target: name },
    ], campaignName, rounds: undefined, expireOnCreatureName: name });
    stampDisengageActionEvent({ creatureName: name, sourceName: action.name, campaignName });
    return `You take the Disengage bonus action. Your movement doesn't provoke opportunity attacks until the end of the turn.`;
}

// S302: the 2014 Passive-Perception contest leg of the chooser's Hide grant —
// hoisted to hold grantHide under the complexity cap (§45 idiom). The creatures
// whose Passive Wisdom (Perception) the check strictly beat become the per-
// observer hidden te's observers list (S287 shape). Returns the grant copy.
async function resolveHide2014Grant(name, rollTotal, d20Val, stealthBonus, campaignName) {
    const cs = await loadCombatSummary(campaignName);
    const observerRows = resolveHideObservers(cs, name);
    if (observerRows.length === 0) {
        return `Hide: no hostile creatures can observe ${name} — there is nothing to hide from.`;
    }
    const creatures = Array.isArray(cs?.creatures) ? cs.creatures : [];
    const perceptions = await resolveObserverPerceptions(observerRows, creatures, getMonsterData);
    const beaten = computeBeatenObservers(perceptions, rollTotal);
    if (beaten.length === 0) {
        return `Hide failed! Dexterity (Stealth) check ${rollTotal} (d20: ${d20Val} + ${stealthBonus}) vs Passive Wisdom (Perception) — no observer beaten; you remain visible.`;
    }
    writeHiddenState(campaignName, name, beaten.map(o => o.name));
    // S310 (S309 family extension — one adjudicated shape, all grant sites):
    // the reveal marker is the key that unlocks hiddenRevealService's leg-2
    // name strip (removeHiddenState removes EVERY 'invisible' condition row
    // while the marker is present — the bare string carries no provenance). A
    // marker stamped OVER a pre-existing SPELL invisibility would let a Hide
    // terminator (attack roll / cast / damage taken) cut the spell's duration
    // short — a book-true deviation: 2014 Invisibility ends when the target
    // attacks or casts a spell, NOT when it takes damage, and Greater
    // Invisibility exists precisely to survive hostile actions. So over a
    // pre-existing invisibility this leg stamps NO marker. The hidden te
    // above IS Hide's own state (leg 1 strips it on its own gate — sound);
    // only the leg-2 key is withheld. The success outcome is KEPT: the
    // Stealth check legitimately succeeded.
    const currentConditions = getRuntimeValue(name, 'activeConditions', campaignName) || [];
    const alreadyInvisible = currentConditions.some(c => String(c).toLowerCase() === 'invisible');
    if (!alreadyInvisible) {
        // S306: merge, never drop — the reveal marker survives a pre-existing
        // advantage_on_stealth buff (Blessing of the Trickster); see
        // hideCheckService.withHideStealthMarker.
        const activeBuffs = getRuntimeValue(name, 'activeBuffs', campaignName) || [];
        await setRuntimeValue(name, 'activeBuffs', withHideStealthMarker(activeBuffs), campaignName);
    }
    const alreadyInvisibleClause = alreadyInvisible
        ? ' You are already invisible from another effect; its duration is untouched.'
        : '';
    return `Hide successful! Dexterity (Stealth) check ${rollTotal} (d20: ${d20Val} + ${stealthBonus}) vs Passive Wisdom (Perception) — hidden from ${formatBeatenObservers(beaten)}.${alreadyInvisibleClause}`;
}

// CLA-067 Hide: rolls Dexterity (Stealth) through the verified internal-skill-check
// lane (CharAbilities listener), then resolves the BOOK-TRUE model per ruleset
// (S302, shared with the base Hide lane via hideCheckService):
//   2024 — DC 15 (book-true, PHB 2024 p.368) → Invisible condition + buff.
//   2014 — Passive-Perception CONTEST (no flat DC) → per-observer hidden te.
// The fabricated flat DC the lane carried for BOTH editions is retired (the
// 2014 face was a charter Class A no-fallback violation).
async function grantHide(action, playerStats, campaignName) {
    const name = playerStats.name;
    const stealthBonus = findStealthBonus(playerStats);
    // STALE-READ TIE (internal-consistency: a verdict read not tied to its own
    // roll). The Hide verdict below may ONLY run on a Dexterity (Stealth) check
    // THIS dispatch produced. The internal-skill-check consumer (CharAbilities)
    // is a SILENT NO-OP when the character has no Stealth skill row
    // (`if (skill) rollSkillCheck` — no else), so without this tie a missing-row
    // face reads a STALE prior campaign.lastAttack and mints a false "Hide
    // successful!" + Invisible grant from an unrelated earlier roll (or reads
    // undefined for dishonest "check undefined" copy). Snapshot the pre-dispatch
    // stamp so freshness is provable at the read below.
    const preDispatchLastAttack = getRuntimeValue('campaign', 'lastAttack', campaignName);
    window.dispatchEvent(new CustomEvent(INTERNAL_SKILL_CHECK_EVENT, {
        detail: { skillName: 'Stealth', checkType: 'skill' },
    }));
    await new Promise(resolve => setTimeout(resolve, 50));
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);

    // Validate-first / honest-refusal (no-fallback family idiom): refuse loudly
    // when THIS dispatch produced no fresh Stealth skill roll for this character —
    // never adjudicate the verdict against a stale / different-action / missing
    // roll. Fresh = re-stamped by this dispatch (a new object reference; the roll
    // lane stamps a fresh literal each time) AND a Stealth skill check by this
    // character (the tacticalMindHandler lastAttack-identity idiom).
    const isFreshStealthRoll = Boolean(lastAttack)
        && lastAttack !== preDispatchLastAttack  // re-stamped by THIS dispatch
        && lastAttack.attackerName === name       // rolled by this character
        && lastAttack.checkName === 'Stealth'     // the Stealth check
        && lastAttack.rollType === 'skill';       // a skill check, not attack/save
    if (!isFreshStealthRoll) {
        console.error(
            '[bonusActionChoiceHandler.grantHide] Hide refused — no fresh Dexterity (Stealth) ' +
            'check was produced by this dispatch (the character has no Stealth skill row, or ' +
            'campaign lastAttack is stale / from another action). Refusing to adjudicate the Hide ' +
            'verdict against an unrelated roll; nothing granted.',
            { characterName: name, campaignName, lastAttack },
        );
        return `Hide refused: no fresh Dexterity (Stealth) check could be rolled for ${name} — no Stealth skill, or the last roll is stale. Nothing was granted.`;
    }

    const rollTotal = lastAttack.total;
    const d20Val = lastAttack.d20 ?? '?';

    if (isRules2024(playerStats)) {
        const success = rollTotal >= HIDE_DC;
        if (success) {
            const currentConditions = getRuntimeValue(name, 'activeConditions', campaignName) || [];
            const alreadyInvisible = currentConditions.some(c => String(c).toLowerCase() === 'invisible');
            // S309: the reveal marker is the key that unlocks hiddenRevealService's
            // leg-2 name strip (removeHiddenState removes EVERY 'invisible'
            // condition row while the marker is present — the bare string carries
            // no provenance). A marker stamped OVER a pre-existing SPELL
            // invisibility (invisibilityService's latch — Invisibility and Greater
            // Invisibility both carry the bare 'invisible' condition) would let a
            // Hide terminator (attack roll / cast / damage taken) cut the spell's
            // duration short — a book-true deviation: 2024 PHB p.368's Hide-
            // condition terminators end the HIDE's condition, never an
            // independent spell's, and Greater Invisibility exists precisely to
            // survive hostile actions. So over a pre-existing invisibility this
            // leg stamps NOTHING — no condition re-stamp and no marker; the
            // spell's own enders govern.
            if (alreadyInvisible) {
                return `Hide successful! Dexterity (Stealth) check ${rollTotal} (d20: ${d20Val} + ${stealthBonus}) vs DC ${HIDE_DC} — you are already invisible from another effect; its duration is untouched.`;
            }
            await setRuntimeValue(name, 'activeConditions', [...currentConditions, 'invisible'], campaignName);
            // S306: merge, never drop — the reveal marker (hiddenRevealService's
            // positive-marker gate) survives a pre-existing advantage_on_stealth
            // buff (Blessing of the Trickster); see withHideStealthMarker.
            const activeBuffs = getRuntimeValue(name, 'activeBuffs', campaignName) || [];
            await setRuntimeValue(name, 'activeBuffs', withHideStealthMarker(activeBuffs), campaignName);
            return `Hide successful! Dexterity (Stealth) check ${rollTotal} (d20: ${d20Val} + ${stealthBonus}) vs DC ${HIDE_DC} — you gain the Invisible condition until you attack, take damage, or are detected.`;
        }
        return `Hide failed! Dexterity (Stealth) check ${rollTotal} (d20: ${d20Val} + ${stealthBonus}) vs DC ${HIDE_DC} — you remain visible.`;
    }

    return resolveHide2014Grant(name, rollTotal, d20Val, stealthBonus, campaignName);
}

const OPTION_GRANTS = {
    Dash: grantDashSpeed,
    Disengage: grantDisengage,
    Hide: grantHide,
};

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const options = auto.options || [];

    if (options.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no options available.`,
                automation: auto,
            },
        };
    }

    // Check once-per-turn usage
    if (auto.oncePerTurn) {
        const trackingKey = action.name === 'Fast Hands' ? '_FastHands_usedRound' : '_CunningAction_usedRound';
        const skip = await checkOncePerTurn(action.name, trackingKey, playerStats.name, campaignName);
        if (skip) return skip;
    }

    // Present choice modal
    return {
        type: 'modal',
        modalName: 'bonusActionChoice',
        payload: {
            action,
            options,
        },
    };
}

export async function applyBonusActionChoice(action, playerStats, campaignName, chosenOption) {
    const auto = action.automation;
    const option = auto.options?.find(o => o.name === chosenOption);
    if (!option) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Unknown option: ${chosenOption}`,
                automation: auto,
            },
        };
    }

    // Track once-per-turn usage
    if (auto.oncePerTurn) {
        const trackingKey = action.name === 'Fast Hands' ? '_FastHands_usedRound' : '_CunningAction_usedRound';
        await markOncePerTurn(action.name, trackingKey, playerStats, campaignName);
    }

    // Apply the chosen effect
    let description;
    const grant = OPTION_GRANTS[chosenOption];
    if (grant) {
        description = await grant(action, playerStats, campaignName);
    }
    else switch (chosenOption) {
        case 'Sleight of Hand':
            description = `You use Fast Hands to make a Dexterity (Sleight of Hand) check — pick pocket, palming a small object, hiding a small item, etc.`;
            break;
        case 'Thieves\' Tools':
            description = `You use Fast Hands to use thieves' tools to pick a lock or disarm a trap.`;
            break;
        case 'Use an Object':
            description = `You use Fast Hands to use an object. Using a magic item that requires an action uses the Utilize action. Normal objects use the standard Action.`;
            break;
        default:
            description = `${action.name}: ${option.description}`;
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${chosenOption} selected: ${description}`,
            automation: auto,
        },
    };
}
