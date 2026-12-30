import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { toggleBuff, isBuffActive } from '../../common/buffToggle.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js';
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';

async function applyPatientDefense({ action, auto, playerStats, playerName, campaignName, isHeightened, cost, currentFocus }) {
    // No-fallback law (B5-13 / charter Class A — the automationExpressions
    // resolveMartialArtsDie template): the Heightened temp-HP die is
    // VALIDATE-FIRST, resolved BEFORE the first write (the Focus spend below).
    // The fabricated `|| 4` default silently rolled 2×d4 temp HP for a monk
    // entry that lost its die (data defect — both disk ladders author the die on
    // every monk level: 2014 d4→d10, 2024 d6→d12). FAIL CLOSED: loud
    // console.error + defect-naming popup, ZERO writes (no FP spend, no Dodge
    // buff, no temp HP, no te rider, no log row). Finiteness, not typeof.
    let martialArtsDie = null;
    if (isHeightened) {
        const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
        const rawDie = classLevel?.martial_arts_die;
        const die = Number(rawDie);
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        if (rawDie === undefined || !Number.isInteger(die) || die <= 0) {
            console.error('[patientDefenseHandler] Refusing Heightened Patient Defense — martial arts die is missing or corrupt:', playerName, rawDie);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name}: the stored martial arts die is missing or corrupt — the temporary hit points could not be rolled. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        martialArtsDie = die;
    }

    await setRuntimeValue(playerName, 'focusPoints', currentFocus - cost, campaignName);
    window.dispatchEvent(new CustomEvent('focus-points-updated'));

    let description = `${playerName} used ${action.name}: Disengage and Dodge as a bonus action.`;
    let tempHpRoll = null;

    // Activate existing Dodge buff using the same mechanism as the base Dodge action
    const dodgeActive = isBuffActive(playerName, 'Dodge', campaignName);
    if (!dodgeActive) {
        toggleBuff(playerName, 'Dodge', {
            effect: 'dodge',
            duration: 'until_start_of_next_turn',
        }, campaignName, playerName);
        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'remove_active_buff', buffName: 'Dodge' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
    }

    // Add temp HP for heightened version (martialArtsDie validated above —
    // never a fabricated d4)
    if (isHeightened) {
        tempHpRoll = rollDie(martialArtsDie) + rollDie(martialArtsDie);
        const existingTempHp = Number(getRuntimeValue(playerName, 'tempHp', campaignName) || 0);
        const newTotal = Math.max(existingTempHp, tempHpRoll);
        setRuntimeValue(playerName, 'tempHp', newTotal, campaignName);
        // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
        // digest #7; ruling 4.5 conversion — composite split): the grant rides
        // temp_hp with the family's canonical stamps; the ability_use row
        // below keeps the use event (sibling row — no context lost).
        addEntry(campaignName, {
            type: 'temp_hp',
            targetName: playerName,
            amount: tempHpRoll,
            sourceName: action.name,
            description: `${playerName} gains ${tempHpRoll} temporary hit points from ${action.name} (2 × ${martialArtsDie}-sided die).`,
        }).catch((e) => { console.error('[patientDefenseHandler:log-error]', e); });
        description += ` Gained ${tempHpRoll} temporary hit points (2 × ${martialArtsDie}-sided die).`;
    }

    description += ` (${currentFocus - cost} Focus Points remaining).`;

    // Owner-rider B4-7 (adjudicated 2026-12-20, fixpass#839 follow-on): the
    // no_opportunity_attacks STATE rides alongside the event on BOTH Patient
    // Defense branches — the #839 base-click rider shape (byte-mirror of the
    // verified bonusActionChoiceHandler.grantDisengage lane): the canonical
    // self-target te row through writeTargetEffectsBucket (the 2026-12-01
    // owner ruling's canonical home for every targetEffects write) + the
    // single until-start-of-next-turn expiry clock (round-seam channel, no
    // game timers). The te is what RAW OA enforcement consumes (the
    // opportunityTrigger engine / CharReactions buildProtectedRefusal); the
    // event stays the Guardian disjunct's own read path. Unconditional within
    // the branch — taking the Disengage action ALWAYS grants this state
    // (RAW), byte-identical to every verified disengage grant lane.
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    await writeTargetEffectsBucket([
        ...storedEffects,
        { target: playerName, source: action.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
    ], campaignName);
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: action.name, target: playerName },
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

    // Census extension (owner ruling 2026-12-19): Patient Defense grants the
    // Disengage action on BOTH branches ("Take Disengage as Bonus Action, or
    // expend 1 Focus Point for Disengage + Dodge") — this FP branch stamps the
    // campaign-level lastDisengageAction event ALONGSIDE the state writes above
    // (the 2024 Sentinel Guardian disjunct's own read path,
    // common/disengageEvent.js).
    stampDisengageActionEvent({ creatureName: playerName, sourceName: action.name, campaignName });

    const logDesc = isHeightened && tempHpRoll
        ? `${playerName} used ${action.name} to Disengage and Dodge with ${tempHpRoll} temporary hit points`
        : `${playerName} used ${action.name} to Disengage and Dodge`;
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDesc,
    }).catch((e) => { console.error("[patientDefenseHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: description,
            automation: auto,
        },
    };
}

async function refusePatientDefenseDodge({ action, auto, playerName, campaignName, isHeightened, cost, currentFocus }) {
    // Owner-rider B4-7 (adjudicated 2026-12-20, fixpass#839 follow-on): the
    // no-FP branch STILL grants the Disengage action — the same state rider
    // as the FP branch above (#839 base-click shape): self-target
    // no_opportunity_attacks te + single until-start-of-next-turn expiry
    // clock, realized BEFORE the event stamp so RAW OA enforcement sees the
    // state the moment the bonus action resolves.
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    await writeTargetEffectsBucket([
        ...storedEffects,
        { target: playerName, source: action.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
    ], campaignName);
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: action.name, target: playerName },
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

    // Census extension (owner ruling 2026-12-19): the no-FP branch STILL grants
    // the Disengage action (Disengage-only, no Dodge) — stamp the campaign-level
    // lastDisengageAction event ALONGSIDE the branch (common/disengageEvent.js).
    stampDisengageActionEvent({ creatureName: playerName, sourceName: action.name, campaignName });

    // Corrupt-store copy honesty (owner-ruled 6a, 2026-12-29): this fallback is
    // reached by TWO faces — the finite no-FP face (currentFocus < cost, the
    // "no Focus Points available" claim is TRUE) and the corrupt-store face
    // (non-finite currentFocus slips past the NaN-safe `>= cost` gate; the
    // store is unreadable, NOT provably empty, so the "no Focus Points
    // available" claim is unverifiable and the raw `${currentFocus}/${cost}`
    // would print "NaN"). COPY-FACE ONLY: the routing, every write, and every
    // row type are byte-identical across both faces — only the copy strings
    // branch. The Disengage grant is real on both faces, so both copies keep
    // claiming it.
    const focusReadable = Number.isFinite(currentFocus);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: focusReadable
            ? `${playerName} used ${action.name} to Disengage as a bonus action (no Focus Points available for Dodge).`
            : `${playerName} used ${action.name} to Disengage as a bonus action (Focus Points could not be read, so the Dodge upgrade was not resolved).`,
    }).catch((e) => { console.error("[patientDefenseHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: focusReadable
                ? `${playerName} used ${action.name}: Disengage as a bonus action. (No Focus Points available for Dodge${isHeightened ? ` + Temporary Hit Points` : ''}. ${currentFocus}/${cost} Focus Points)`
                : `${playerName} used ${action.name}: Disengage as a bonus action. (Focus Points could not be read, so the Dodge upgrade was not resolved. Disengage is still granted.)`,
            automation: auto,
        },
    };
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const isHeightened = action.name === 'Heightened Patient Defense';

    const cost = auto.cost?.amount || 1;
    const maxFocus = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.focus_points || 0;
    const currentFocus = Number(getRuntimeValue(playerName, 'focusPoints', campaignName) ?? maxFocus);

    if (currentFocus >= cost) {
        return await applyPatientDefense({ action, auto, playerStats, playerName, campaignName, isHeightened, cost, currentFocus });
    }
    return await refusePatientDefenseDodge({ action, auto, playerName, campaignName, isHeightened, cost, currentFocus });
}

function rollDie(sides) {
    return Math.floor(Math.random() * sides) + 1;
}
