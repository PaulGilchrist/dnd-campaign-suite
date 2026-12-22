import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

import { rollD20 } from '../../../dice/diceRoller.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import utils from '../../../ui/utils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { createSaveListener, buildSaveDc } from '../../../automation/common/savePrompt.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const AVENGING_ANGEL_KEY = 'avengingAngelActive';
const AVENGING_ANGEL_AURA_KEY = 'avengingAngelAuraTargets';
const AVENGING_ANGEL_REST_KEY = 'avengingAngelRestUsed';
const AURA_RANGE_FT = 30;

// LANE G1 (owner ruling D4=A 2026-11-29 — Arjhan-disk-ghost producer fix,
// the exact shape fix#49 deleted from Testing G3 disk) + LANE G5 (owner
// ruling W1=A 2026-11-30 — PER-RULESET window). The Avenging Angel Channel
// Divinity window is authored PER RULESET and the producer now follows the
// caster's rules field, the G2 Blade Ward/Forcecage pattern
// ((playerStats.rules || '5e') === '2024', rulesFactory.js:27 idiom):
//   5e classes.json:8373 — "you undergo a transformation. For 1 hour, you
//   gain the following benefits" (no concentration) ⇒ FINITE 600-round clock
//   at 1 round = 6 seconds.
//   2024 classes.json:7943 — "you gain the benefits below for 10 minutes or
//   until you end them (no action required)" ⇒ FINITE 100-round clock.
// Both classes DERIVED via the canonical sweepClassForRounds (600 ⇒ 'rest',
// 100 ⇒ 'combat') — never hardcoded. UPDATE (owner ruling W15=A, 2026-11-30,
// lane G6): the 5e row's automation.duration BYTE has been corrected
// '10_minutes' → '1_hour' in public/data/classes.json, so the row is now
// internally consistent (byte == its own "For 1 hour" prose == this table's
// 5e window; clauseDurationClock('1_hour') ⇒ {600,'rest'} matches).
// The byte stays unconsumed by this clock (rules-field windows above remain
// the authority); the automationInfoBuilder temp.js row echoes it for
// display. The buff stamp + activation-log time-words follow the ruleset too ('1_hour'/'1 hour' vs
// '10_minutes'/'10 minutes'). The old ghost call carried no rounds/no
// until — an immortal un-sweepable hold. The frightened leg's PRIMARY enders
// stay: authored "for 1 minute or until it takes any damage" (BOTH rulesets
// author the same 1-minute frightened clause) rides the damage lane
// (applyDamage + cleanupAuraTargetOnDamage) — this clock is the
// feature-window backstop.
// Inverse-clear law: the drain dispatch must undo EXACTLY what the producer
// writes — the old { type: 'frightened' } leg had NO EXPIRATION_HANDLERS
// branch (silent no-op; the drain lane could not clear what it applied), so
// the entry now carries { type: 'condition', condition: 'frightened' } →
// removeConditionWithExpiryLog + { type: 'avenging_angel_aura' } →
// handleAvengingAngelAura (clearExpirationEffects.js:578 — REACHABLE for the
// first time with this conversion).
const AVENGING_ANGEL_WINDOWS = {
    '5e': { rounds: 600, buffDuration: '1_hour', timeWords: '1 hour' },
    '2024': { rounds: 100, buffDuration: '10_minutes', timeWords: '10 minutes' },
};

// rulesFactory.js:27 binary idiom: absent/other rules values are 5e play.
function angelWindow(playerStats) {
    const is2024 = (playerStats.rules || '5e') === '2024';
    return is2024 ? AVENGING_ANGEL_WINDOWS['2024'] : AVENGING_ANGEL_WINDOWS['5e'];
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featWindow = angelWindow(playerStats);

    // Check if already active — show popup, do NOT toggle off
    const isActive = getRuntimeValue(playerName, AVENGING_ANGEL_KEY, campaignName);
    if (isActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} is already active.`,
                automation: auto,
            },
        };
    }

    // Check if already used this rest period — if so, consume level 5 spell slot
    const alreadyUsed = getRuntimeValue(playerName, AVENGING_ANGEL_REST_KEY, campaignName);
    if (alreadyUsed) {
        const slotKey = 'spell_slots_level_5';
        const currentSlots = Number(getRuntimeValue(playerName, slotKey, campaignName) ?? 0);
        if (currentSlots <= 0) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} cannot be used again until a long rest or level 5 spell slot becomes available.`,
                    automation: auto,
                },
            };
        }

        await setRuntimeValue(playerName, slotKey, currentSlots - 1, campaignName);
        await setRuntimeValue(playerName, AVENGING_ANGEL_KEY, true, campaignName);

        const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
        const activeBuffList = Array.isArray(storedBuffs) ? storedBuffs : [];
        const buffEntry = {
            name: action.name,
            effect: 'avenging_angel_flight',
            duration: featWindow.buffDuration,
            flySpeed: auto.flySpeed || 60,
            hover: auto.hover || false,
        };
        const newBuffs = activeBuffList.some(b => b.name === action.name)
            ? activeBuffList
            : [...activeBuffList, buffEntry];
        await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

        await setRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, [], campaignName);

        await resolveFrightfulAura(action, playerStats, campaignName, characters);

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} reactivated Avenging Angel by expending a level 5 spell slot.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[avengingAngel] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} activated by expending a level 5 spell slot!`,
                automation: auto,
            },
        };
    }

    // Activate
    await setRuntimeValue(playerName, AVENGING_ANGEL_KEY, true, campaignName);
    await setRuntimeValue(playerName, AVENGING_ANGEL_REST_KEY, true, campaignName);

    // Add flight buff: Fly Speed 60 feet, hover
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const buffEntry = {
        name: action.name,
        effect: 'avenging_angel_flight',
        duration: featWindow.buffDuration,
        flySpeed: auto.flySpeed || 60,
        hover: auto.hover || false,
    };
    const newBuffs = activeBuffs.some(b => b.name === action.name)
        ? activeBuffs
        : [...activeBuffs, buffEntry];
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    // Clear previous aura targets
    await setRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, [], campaignName);

    // Resolve Frightful Aura: apply frightened to enemies in Aura of Protection range
    await resolveFrightfulAura(action, playerStats, campaignName, characters);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${action.name} activated — Flight 60 ft (hover), Frightful Aura active for ${featWindow.timeWords}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[avengingAngel] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! You gain Fly Speed 60 feet (hover) and your Aura of Protection gains a Frightful Aura. Enemies in the aura must succeed on a Wisdom saving throw or become Frightened for 1 minute or until taking damage.`,
            automation: auto,
        },
    };
}

async function resolveFrightfulAura(action, playerStats, campaignName, characters) {
    const saveDc = buildSaveDc({ saveDc: 'ability', saveAbility: 'Charisma' }, playerStats);
    const playerName = playerStats.name;
    const featWindow = angelWindow(playerStats);

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary || !combatSummary.creatures) return;

    const allies = getAllyList(playerName);
    const auraTargets = [];

    // B7-B #22: EVERY write to the aura-tracking key rides ONE promise chain,
    // each step reading the CURRENT store value at write time (§6-#18 —
    // un-awaited same-tick POSTs race last-write-wins on the server; the local
    // store.set is synchronous, so a read-at-write inside the chain sees every
    // prior step's value). Two real race faces this closes:
    //  (1) a fast responder's player-save append can settle while this loop is
    //      still awaiting isWithinRange — the old un-awaited append was then
    //      CLOBBERED by the baseline write at the end of this loop;
    //  (2) two players answering simultaneously both read the same list and
    //      both appended only their own name — the losing POST dropped the
    //      other's entry (the list feeds contextBuilder's advantage-on-aura-
    //      target flag, so a dropped entry is a rules-relevant gap).
    let auraWriteChain = Promise.resolve();
    const appendAuraTarget = (creatureName) => {
        auraWriteChain = auraWriteChain.then(async () => {
            const currentTargets = getRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, campaignName) || [];
            if (currentTargets.includes(creatureName)) return;
            await setRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, [...currentTargets, creatureName], campaignName);
        });
        return auraWriteChain;
    };

    for (const creature of combatSummary.creatures) {
        if (creature.name === playerName) continue;
        if (allies.includes(creature.name)) continue;

        const inRange = await isWithinRange(playerName, creature.name, AURA_RANGE_FT);
        if (!inRange) continue;

        // Ruling #34(i) (owner DECIDED, SESSION 34 wave 2 — ledger #34(i)
        // deferred lane): the 2024 GENERAL condition-immunity rule (2024 PHB
        // p.28) — a creature immune to a condition AUTOMATICALLY SUCCEEDS on
        // effects imposing it, REGARDLESS of the source lane. Frightful Aura
        // imposes the Frightened condition, so a 2024 target immune to
        // Frightened automatically succeeds — all-or-nothing per #34(iv): no
        // save at all (no GM-side roll on the NPC face, no save prompt on the
        // player face), zero condition writes, no aura tracking, no expiration.
        // The roster rides the THREADED `characters` (the dispatcher threads it:
        // executeHandler → handle — automation/index.js:730), NEVER the
        // writer-less runtime 'characters' bucket (#1040's key finding); the
        // oracle reads the target by name only. Same gate idiom as
        // #1040/#1048/#1049/#1053/#1056. PER-TARGET: a mixed-immunity aura
        // skips only the immune targets.
        if (await isConditionImmune2024({ name: creature.name }, characters, 'frightened')) {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                targetName: creature.name,
                saveDc,
                saveType: 'WIS',
                success: true,
                description: `${creature.name} automatically succeeds on the WIS save against Frightful Aura (immune to the Frightened condition).`,
            }).catch((e) => { console.error("[avengingAngel] Error:", e); });
            continue;
        }

        const isNpc = !creature.type || creature.type === 'npc';

        if (isNpc) {
            const saveBonus = creature.saveBonuses?.wis ?? creature.saveBonuses?.wisdom ?? 0;
            const roll1 = rollD20();
            const total = roll1 + saveBonus;
            const success = total >= saveDc;

            sendSaveResult(campaignName, creature.name, {
                promptId: utils.guid(),
                success,
                roll: roll1,
                total,
                saveBonus,
                rawRolls: [roll1, roll1],
            });

            if (!success) {
                await applyFrightenedToCreature(creature.name, saveDc, campaignName);
                auraTargets.push(creature.name);

                addExpiration({ attackerName: playerName, targetName: creature.name, effects: [
                    { type: 'condition', condition: 'frightened' },
                    { type: 'avenging_angel_aura' },
                ], campaignName, rounds: featWindow.rounds, until: sweepClassForRounds(featWindow.rounds) });
            }
        } else {
            const { promise } = createSaveListener(campaignName, {
                targetName: creature.name,
                saveType: 'WIS',
                saveDc,
                dcSuccess: false,
            });

            // B7-B #22: async callback — the frightened write and the aura
            // append are AWAITED (§6-#18). A throw inside still lands on the
            // .catch below (async callbacks reject into it), so the rejected-
            // listener swallow leg is unchanged.
            promise.then(async (result) => {
                if (result.success === false) {
                    await applyFrightenedToCreature(creature.name, saveDc, campaignName);

                    addExpiration({ attackerName: playerName, targetName: creature.name, effects: [
                        { type: 'condition', condition: 'frightened' },
                        { type: 'avenging_angel_aura' },
                    ], campaignName, rounds: featWindow.rounds, until: sweepClassForRounds(featWindow.rounds) });

                    await appendAuraTarget(creature.name);

                    addEntry(campaignName, {
                        type: 'save_result',
                        characterName: playerName,
                        targetName: creature.name,
                        saveDc,
                        saveType: 'WIS',
                        success: false,
                        description: `${creature.name} failed WIS save. Frightened by Frightful Aura for 1 minute or until taking damage.`,
                    }).catch((e) => { console.error("[avengingAngel] Error:", e); });
                } else {
                    addEntry(campaignName, {
                        type: 'save_result',
                        characterName: playerName,
                        targetName: creature.name,
                        saveDc,
                        saveType: 'WIS',
                        success: true,
                        description: `${creature.name} succeeded on WIS save against Frightful Aura.`,
                    }).catch((e) => { console.error("[avengingAngel] Error:", e); });
                }
            }).catch((e) => { console.error("[avengingAngel] Error handling player save result:", e); });
        }
    }

    // Baseline: the NPC-failure list MERGES through the same chain — an append
    // that landed during the loop survives (read-at-write inside the chain),
    // and appends queued after this step (slow responders) stack on top.
    auraWriteChain = auraWriteChain.then(async () => {
        const currentTargets = getRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, campaignName) || [];
        const merged = [...new Set([...currentTargets, ...auraTargets])];
        await setRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, merged, campaignName);
    });
    await auraWriteChain;
}

async function applyFrightenedToCreature(targetName, saveDc, campaignName) {
    const conditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    // Don't duplicate
    if (conditions.some(c => String(c).toLowerCase() === 'frightened')) return;
    // B7-B #22: AWAIT the write (§6-#18) — the un-awaited same-tick POST could
    // race another activeConditions writer on the same target and the server's
    // last-write-wins would drop one condition. Both call sites await this
    // function (the NPC branch already did; the player .then is now async).
    await setRuntimeValue(targetName, 'activeConditions', [...conditions, 'frightened'], campaignName);
}


/**
 * Check if a creature is affected by the Avenging Angel Frightful Aura.
 * Returns true if the creature failed the save and is within the aura.
 */
export function isAuraTarget(playerName, targetName, campaignName) {
    const auraTargets = getRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, campaignName) || [];
    return auraTargets.includes(targetName);
}

/**
 * Check if Avenging Angel is currently active for a player.
 */
export function isActive(playerName, campaignName) {
    return getRuntimeValue(playerName, AVENGING_ANGEL_KEY, campaignName) === true;
}

/**
 * Clean up the Avenging Angel Frightful Aura tracking list when a creature takes damage.
 * The actual Frightened condition removal is handled by the generic code in applyDamage.js.
 */
export async function cleanupAuraTargetOnDamage(playerName, targetName, campaignName) {
    const auraTargets = getRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, campaignName) || [];
    if (!auraTargets.includes(targetName)) return;

    const newTargets = auraTargets.filter(t => t !== targetName);
    await setRuntimeValue(playerName, AVENGING_ANGEL_AURA_KEY, newTargets, campaignName);

    addEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: targetName,
        condition: 'Frightened',
        reason: 'took damage (Frightful Aura)',
        timestamp: Date.now(),
    }).catch((e) => { console.error("[avengingAngel] Error:", e); });
}
