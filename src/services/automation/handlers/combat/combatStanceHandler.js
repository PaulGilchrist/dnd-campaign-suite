import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { isRageActive } from '../../../shared/isRageActive.js';
import { grantTempHpOnRage } from '../buffs/tempHpBuffHandler.js';
import { clearExtendedFlag } from '../class-warlock/tempTeleportHandler.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { resolveHalfSpeedFeet } from '../../../rules/core/speedUtils.js';

// B5-13 no-fallback resolver (fixpass#1259): the retired `?? 2` default
// FABRICATED 2 Channel Divinity uses on any row that authors none — levels the
// book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd) received
// a fake grant. Absent authorship is a corrupt row, not a grant: loud
// console.error + honest refusal (max 0 → the exhaustion gate refuses with
// no_channel_divinity_charges, zero writes). Never fabricate.
function resolveMaxChannelDivinityCharges(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    if (authoredCharges == null) {
        console.error('[combatStanceHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredCharges;
}

function resolveResistanceTypes(resistanceTypes) {
    return resistanceTypes.flatMap(rt => {
        if (rt === 'all_except_force_necrotic_psychic_radiant') {
            return ['acid', 'bludgeoning', 'cold', 'fire', 'lightning', 'piercing', 'poison', 'slashing', 'thunder'];
        }
        return rt;
    });
}

function getOptionProperty(option, prop, defaultValue) {
    const val = option[prop];
    return val != null ? val : defaultValue;
}

function isWearingArmor(playerStats) {
    const formula = playerStats.armorClassFormula || '';
    return formula.includes('Armor (');
}

// Path of the Wild Heart rage-companion stances: lv3 Rage of the Wilds
// (Bear/Eagle/Wolf) and lv14 Power of the Wilds (Falcon/Lion/Ram) are both
// chosen "whenever you activate your Rage" — they require an active Rage,
// consume NO separate rage use, re-open their chooser on re-click, and log
// the wild-form selection. Keep both rows on this one lane.
const WILD_HEART_STANCE_NAMES = ['Rage of the Wilds', 'Power of the Wilds'];

function isWildHeartStance(action) {
    return WILD_HEART_STANCE_NAMES.includes(action.name);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const wasActive = activeBuffs.some(b => b.name === action.name);

    if (wasActive && !isWildHeartStance(action)) {
        if (auto.effect === 'create_illusion' && playerStats.automation?.passives?.some(p => p.effect === 'enhanced_distraction_and_healing')) {
            return {
                type: 'modal',
                modalName: 'healingIllusion',
                payload: { action, playerStats, campaignName, _mapName },
            };
        }
        const newBuffs = activeBuffs.filter(b => b.name !== action.name);
        if (action.name === 'Rage') {
            // CLA-378: leftover Vitality of the Tree temp HP must vanish when Rage ends.
            const strippedTargets = (getRuntimeValue(playerName, 'vitalityOfTheTreeGrantedTargets', campaignName) || [])
                .map(g => (g && g.target) || g)
                .filter(Boolean);
            const remainingBuffs = newBuffs.filter(b => b.name !== 'Rage of the Gods');
            clearExtendedFlag(playerName, campaignName);
            await setRuntimeValue(playerName, 'activeBuffs', remainingBuffs, campaignName);
            await setRuntimeValue(playerName, 'tempHp', 0, campaignName);
            await setRuntimeValue(playerName, 'vitalityOfTheTreeAvailable', false, campaignName);
            await setRuntimeValue(playerName, 'vitalityOfTheTreeRageRound', null, campaignName);
            await setRuntimeValue(playerName, 'vitalityOfTheTreeGrantedTargets', null, campaignName);
            for (const targetName of strippedTargets) {
                await setRuntimeValue(targetName, 'tempHp', 0, campaignName);
            }
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Rage',
                description: `${playerName}'s Rage ended. Vitality of the Tree temporary hit points vanish${strippedTargets.length > 0 ? ` for ${strippedTargets.join(', ')}` : ''}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[combatStanceHandler:log-error]", e); });
        } else {
            await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);
        }
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} ended`,
                automation: auto,
            },
        };
    }

    if (isWildHeartStance(action)) {
        return {
            type: 'modal',
            modalName: 'combatStance',
            payload: { action, playerStats, campaignName },
        };
    }

    const options = auto.options || [];
    if (options.length > 0) {
        return {
            type: 'modal',
            modalName: 'combatStance',
            payload: { action, playerStats, campaignName },
        };
    }

    return activateStance(action, playerStats, campaignName, null);
}

export async function applyStanceOption(action, playerStats, campaignName, optionName) {
    const auto = action.automation;
    const options = auto.options || [];
    const chosenOption = options.find(o => o.name === optionName);
    if (!chosenOption) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `Invalid option: ${optionName}`,
                automation: auto,
            },
        };
    }
    return activateStance(action, playerStats, campaignName, chosenOption);
}

function hasEnhancedDistraction(playerStats) {
    const passives = playerStats.automation?.passives || [];
    return passives.some(p => p.effect === 'enhanced_distraction_and_healing');
}

function logWildHeartFormChoice(isWildHeart, action, chosenOption, playerName, campaignName) {
    if (!isWildHeart || !chosenOption) return;
    addEntry(campaignName, {
        type: 'automation',
        automationType: action.name,
        creatureName: playerName,
        description: `Selected ${chosenOption.name} wild form`,
    }).catch((e) => { console.error("[combatStanceHandler:log-error]", e); });
}

function buildStanceDescription({ action, auto, maxUses, currentUses, chosenOption, playerStats, playerName, campaignName }) {
    if (chosenOption) {
        return describeChosenOption(chosenOption, playerStats, playerName, campaignName);
    }
    let description = maxUses > 0
        ? `${action.name} activated (${currentUses - 1}/${maxUses} uses remaining)`
        : `${action.name} activated`;
    if (auto._instinctivePounce) {
        description += `\n\n${auto._instinctivePounce}`;
    }
    if (auto.effect === 'create_illusion') {
        description += ' While active, you can cast spells as though you were in the illusion\'s space.';
    }
    return description;
}

async function activateStance(action, playerStats, campaignName, chosenOption) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const maxUses = auto.uses || 0;

    const isWildHeart = isWildHeartStance(action);

    const gate = await consumeStanceResource({ action, auto, playerStats, campaignName, isWildHeart, maxUses });
    if (gate.popup) return gate.popup;
    const currentUses = gate.currentUses;

    const resistanceTypes = chosenOption
        ? resolveResistanceTypes(getOptionProperty(chosenOption, 'resistanceTypes', []))
        : (auto.resistanceTypes || []);

    const isImprovedDuplicity = auto.effect === 'create_illusion' && hasEnhancedDistraction(playerStats);

    const buff = buildStanceBuff({ action, auto, chosenOption, playerStats, resistanceTypes, isImprovedDuplicity });

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const newBuffs = [...activeBuffs, buff];
    // CLA-378: for Rage the buff write is deferred until after the triggerOnRage
    // temp HP grant so its full-store POST is the last (superset) write (§6-#18).
    if (action.name !== 'Rage') {
        await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);
    }

    logWildHeartFormChoice(isWildHeart, action, chosenOption, playerName, campaignName);

    const specialActions = playerStats.automation?.specialActions || [];

    if (action.name === 'Rage') {
        const rageModal = await runRageActivation(auto, playerStats, newBuffs, specialActions, campaignName);
        if (rageModal) return rageModal;
    }

    const illusionModal = resolveIllusionFollowUp(action, auto, playerStats, isImprovedDuplicity, campaignName);
    if (illusionModal) return illusionModal;

    if (chosenOption && chosenOption.effect === 'teleport') {
        return {
            type: 'modal',
            modalName: 'teleport',
            payload: { action, playerStats, campaignName, triggeredByElementalStride: true },
        };
    }

    const description = buildStanceDescription({ action, auto, maxUses, currentUses, chosenOption, playerStats, playerName, campaignName });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

function stanceRefusal(action, auto, description) {
    return {
        popup: {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description,
                automation: auto,
            },
        },
    };
}

// Resource gates for stance activation: Wild Heart prerequisite, tracked uses,
// Channel Divinity, or rage-point pool. Returns { popup } to refuse activation.
async function consumeStanceResource({ action, auto, playerStats, campaignName, isWildHeart, maxUses }) {
    const playerName = playerStats.name;

    if (isWildHeart) {
        const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
        const activeBuffs = Array.isArray(stored) ? stored : [];
        const hasRageActive = isRageActive(activeBuffs);
        if (!hasRageActive) {
            // W13=A refusal row (popup kept): 'not_raging' — fleet precedent
            // reactionDebuffHandler branchesOfTheTree. Zero spend.
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_raging', why: 'Rage is not active.' });
            return stanceRefusal(action, auto, `${action.name} requires Rage to be active.`);
        }
        return { currentUses: 0 };
    }

    if (maxUses > 0) {
        const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
        const storedValue = getRuntimeValue(playerName, usesKey, campaignName);
        const currentUses = Number(storedValue ?? maxUses);
        // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
        // run2#1831 precedent): a non-numeric uses bucket coerces to NaN through
        // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the
        // decrement would write NaN into the runtime store. Refuse loudly naming
        // the defect, ZERO writes; never repair or silently coerce the corrupt
        // bucket. Finite faces (numeric strings included) are untouched — this
        // checks finiteness, not typeof.
        if (storedValue != null && !Number.isFinite(currentUses)) {
            console.error('[combatStanceHandler] Refusing tracked-uses spend — stored uses bucket is not a finite number:', playerName, usesKey, storedValue);
            return stanceRefusal(action, auto, `${action.name} has been used and cannot be used again until a Long Rest.`);
        }
        if (currentUses <= 0) {
            // W13=A refusal row (popup kept): <stance-slug>_refused, zero spend.
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
            return stanceRefusal(action, auto, `${action.name} has been used and cannot be used again until a Long Rest.`);
        }
        await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
        return { currentUses };
    }

    if (auto.resourceCost === 'channel_divinity') {
        return consumeChannelDivinityCharge(action, auto, playerStats, campaignName, playerName);
    }

    return consumeRagePointResource(action, auto, playerStats, campaignName, playerName);
}

async function consumeChannelDivinityCharge(action, auto, playerStats, campaignName, playerName) {
    const storedCharges = getRuntimeValue(playerName, 'channelDivinityCharges', campaignName);
    const maxCharges = resolveMaxChannelDivinityCharges(playerStats);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom): a non-numeric
    // channelDivinityCharges bucket coerces to NaN through Number(), and
    // `NaN <= 0` is FALSE — the gate below would PASS and the spend would write
    // NaN into the runtime store. Refuse loudly naming the defect, ZERO writes.
    // Finite faces (numeric strings included) are untouched — finiteness, not typeof.
    if (storedCharges != null && !Number.isFinite(currentCharges)) {
        console.error('[combatStanceHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerName, storedCharges);
        return stanceRefusal(action, auto, 'No Channel Divinity charges remaining.');
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): <stance-slug>_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return stanceRefusal(action, auto, 'No Channel Divinity charges remaining.');
    }

    await setRuntimeValue(playerName, 'channelDivinityCharges', currentCharges - 1, campaignName);
    return { currentUses: 0 };
}

// Resolves a character's max Rage pool from class data (2024 `rages` field vs
// 5e `class_specific.rage_count`). EXTRACTED from consumeRagePointResource to
// keep that function decision-neutral under the complexity ratchet (#295 law) —
// the NaN-GATE validate-first guard adds a refusal path the ratchet-capped
// function cannot carry inline. fixpass#1259 twin shape (adjudication 2026-12-27
// #18 family): the index-based class_levels[level-1] read MISSED the level-matching
// row on sparse shapes — the fleet .find idiom (the resolveMaxChannelDivinityCharges
// twin above / trackedResources.js:237) reads the row BY LEVEL. Absent authorship
// is a corrupt row, not a grant: loud console.error + max 0 → the zero-pool gate
// in consumeRagePointResource refuses (W13=A row, zero writes). Never fabricate.
function resolveMaxRage(playerStats) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const is2024 = playerStats.rules === '2024';
    const authoredRage = is2024 ? classLevel?.rages : classLevel?.class_specific?.rage_count;
    if (authoredRage == null) {
        console.error('[combatStanceHandler] Refusing Rage max — class row authors no rage count:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredRage;
}

async function consumeRagePointResource(action, auto, playerStats, campaignName, playerName) {
    const resourceKey = auto.resourceKey || 'ragePoints';
    const storedResource = getRuntimeValue(playerName, resourceKey, campaignName);
    const maxRage = resolveMaxRage(playerStats);
    const currentResource = storedResource != null ? Number(storedResource) : (playerStats._trackedResources?.ragePoints?.current ?? maxRage);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric resource bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the spend
    // would write NaN into the runtime store. Refuse loudly naming the defect,
    // ZERO writes; never repair or silently coerce the corrupt bucket. Finite faces
    // (numeric strings included) are untouched — this checks finiteness, not typeof.
    if (storedResource != null && !Number.isFinite(currentResource)) {
        console.error('[combatStanceHandler] Refusing resource spend — stored bucket is not a finite number:', playerName, resourceKey, storedResource);
        return stanceRefusal(action, auto, `No ${action.name} uses remaining.`);
    }

    if (currentResource <= 0) {
        // W13=A refusal row (popup kept): rage-point pool face — 'no_rage_uses'
        // per the fleet no_<resource>_uses pattern (initiativeHandler's
        // no_bardic_inspiration_uses); why mirrors the popup. Zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_rage_uses', why: `no ${action.name} uses remaining.` });
        return stanceRefusal(action, auto, `No ${action.name} uses remaining.`);
    }

    await setRuntimeValue(playerName, resourceKey, currentResource - 1, campaignName);
    return { currentUses: 0 };
}

function buildBaseStanceBuff(action, auto, chosenOption, isImprovedDuplicity, resistanceTypes) {
    return {
        name: action.name,
        effect: auto.effect || 'stance',
        duration: auto.duration || '1_minute',
        resistanceTypes,
        advantages: auto.advantages || [],
        damageBonusExpression: auto.damageBonusExpression || '',
        blocksSpellcasting: auto.blocksSpellcasting || false,
        optionName: chosenOption ? chosenOption.name : null,
        noArmor: chosenOption ? (chosenOption.noArmor || false) : false,
        range: chosenOption ? (chosenOption.range || null) : null,
        flySpeed: null,
        reactionSave: null,
        isImprovedDuplicity,
    };
}

const STANCE_OPTION_EFFECTS = {
    ice_walk: () => ({ effect: 'ice_walk' }),
    speed_boost: opt => ({ effect: 'speed_boost', speedBonus: opt.speedBonus || 10 }),
    fly_speed: () => ({ effect: 'fly_speed_equals_walk_speed', flySpeed: 'equals_walk_speed' }),
    teleport: opt => ({ effect: 'teleport_ready', teleportDistance: opt.teleportDistance || '30 ft' }),
};

function buildStanceBuff({ action, auto, chosenOption, playerStats, resistanceTypes, isImprovedDuplicity }) {
    const buff = buildBaseStanceBuff(action, auto, chosenOption, isImprovedDuplicity, resistanceTypes);

    if (chosenOption && chosenOption.flySpeed) {
        const blockedByArmor = chosenOption.noArmor && isWearingArmor(playerStats);
        if (!blockedByArmor) {
            buff.effect = 'fly_speed_equals_walk_speed';
            buff.flySpeed = chosenOption.flySpeed;
        }
    } else if (!chosenOption && auto.flySpeed) {
        buff.flySpeed = auto.flySpeed;
    }

    const applyOptionEffect = chosenOption && STANCE_OPTION_EFFECTS[chosenOption.effect];
    if (applyOptionEffect) Object.assign(buff, applyOptionEffect(chosenOption));

    if (auto.reactionSave) {
        buff.reactionSave = auto.reactionSave;
    }
    return buff;
}

// CLA-378: rage anchor writes, charmed/frightened clear, triggerOnRage temp HP
// surge, then the last (superset) activeBuffs POST. Returns a follow-up modal if any.
async function runRageActivation(auto, playerStats, newBuffs, specialActions, campaignName) {
    const playerName = playerStats.name;

    const currentRound = getCurrentCombatRound(campaignName);
    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(playerName, 'vitalityOfTheTreeRageRound', { round: currentRound, activeCreature: playerName }, campaignName);
    await setRuntimeValue(playerName, 'vitalityOfTheTreeGrantedTargets', null, campaignName);
    await setRuntimeValue(playerName, 'vitalityOfTheTreeAvailable', false, campaignName);

    const currentConditions = getRuntimeValue(playerName, 'activeConditions', campaignName) || [];
    if (Array.isArray(currentConditions)) {
        const filtered = currentConditions.filter(c => {
            const lower = String(c).toLowerCase();
            return lower !== 'charmed' && lower !== 'frightened';
        });
        if (filtered.length !== currentConditions.length) {
            await setRuntimeValue(playerName, 'activeConditions', filtered, campaignName);
        }
    }

    let surgeAmount = 0;
    let surgeName = '';
    for (const sa of specialActions) {
        if (sa.triggerOnRage) {
            // CLA-378: awaited so the temp HP write lands before the buff POST (§6-#18 race).
            const amount = await grantTempHpOnRage({ name: sa.name, automation: sa }, playerStats, campaignName);
            if (typeof amount === 'number' && amount > 0) {
                // Dedicated temp-HP row class (owner ruling 2026-12-20
                // W-LOGFAMILY, digest #7; ruling 4.5 conversion — composite
                // split): the surge grant rides temp_hp with the family's
                // canonical stamps, PER actual grant; the ability_use Rage row
                // below keeps the activation summary (sibling row — no context
                // lost).
                addEntry(campaignName, {
                    type: 'temp_hp',
                    targetName: playerName,
                    amount,
                    sourceName: sa.name,
                    description: `${playerName} gains ${amount} temporary hit points from ${sa.name} on entering Rage.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error('[combatStanceHandler:log-error]', e); });
            }
            if (typeof amount === 'number' && amount > surgeAmount) {
                surgeAmount = amount;
                surgeName = sa.name;
            }
        }
    }

    // Last (superset) full-store POST: carries buffs + rage anchor + surge THP together.
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    const teleportFeature = specialActions.find(sa => sa.effect === 'teleport_on_rage');

    // CLA-201: the pounce advisory is resolved and logged BEFORE the
    // teleport_on_rage modal return so the number still reaches the log,
    // and uses the canonical half-Speed (rules-folded playerStats.speed,
    // race JSON fallback) instead of a hardcoded 30 fallback.
    const instinctivePounce = specialActions.find(sa => sa.effect === 'rage_bonus_movement');
    const pounceFeet = instinctivePounce ? resolveHalfSpeedFeet(playerStats) : 0;

    let description = `${playerName} activated Rage.`;
    if (surgeAmount > 0) {
        description += ` ${surgeName} (Vitality Surge) grants ${surgeAmount} temporary hit points.`;
    }
    if (instinctivePounce) {
        description += ` ${instinctivePounce.name}: can move up to ${pounceFeet} feet as part of entering Rage (move your token).`;
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Rage',
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[combatStanceHandler:log-error]", e); });

    if (teleportFeature) {
        return {
            type: 'modal',
            modalName: 'teleport',
            payload: { action: teleportFeature, playerStats, campaignName, triggeredByRage: true },
        };
    }

    if (instinctivePounce) {
        auto._instinctivePounce = `${instinctivePounce.name}: You can move up to ${pounceFeet} feet as part of entering your Rage. Move your token on the combat map.`;
    }
    return null;
}

function resolveIllusionFollowUp(action, auto, playerStats, isImprovedDuplicity, campaignName) {
    if (auto.effect !== 'create_illusion') return null;
    if (isImprovedDuplicity) {
        return {
            type: 'modal',
            modalName: 'invokeDuplicity',
            payload: { action, playerStats, campaignName },
        };
    }
    const illusionTeleport = (playerStats.automation?.specialActions || []).find(sa => sa.effect === 'teleport_swap_with_illusion');
    if (illusionTeleport) {
        // CLA-366: automation.specialActions entries are FLAT automation
        // objects — re-wrap as {name, automation} so TeleportModal sees
        // effect:'teleport_swap_with_illusion' and renders the swap panel
        // instead of the generic Rage teleport chooser.
        return {
            type: 'modal',
            modalName: 'teleport',
            payload: { action: { name: illusionTeleport.name, automation: illusionTeleport }, playerStats, campaignName, triggeredByDuplicity: true },
        };
    }
    return null;
}

const STANCE_OPTION_DESCRIPTIONS = {
    Bear: () => 'Resistance to Acid, Bludgeoning, Cold, Fire, Lightning, Piercing, Poison, Slashing, Thunder',
    Eagle: () => 'You can take the Disengage and Dash action as part of this Bonus Action. While raging, you can take a Bonus Action to do both again.',
    Wolf: () => 'While raging, allies have Advantage on attack rolls against enemies within 5 feet of you.',
    Falcon: () => 'While raging, you have a Fly Speed equal to your Speed if you are not wearing armor.',
    Lion: () => 'While raging, enemies within 5 feet of you have Disadvantage on attack rolls against targets other than you or another Barbarian with this option active.',
    Ram: () => 'While raging, you can cause a Large or smaller creature to have the Prone condition when you hit it with a melee attack.',
    Cold: () => 'Ice Walk: You can walk across and climb icy or wet surfaces without needing to make an Ability Check. You ignore difficult terrain that is composed of ice or snow.',
    Fire: (option) => `Speed Boost: Your Speed increases by ${option.speedBonus || 10} feet.`,
    Lightning: () => 'Fly Speed: You gain a Fly Speed equal to your Speed for 1 round.',
    Thunder: (option) => `Teleport: You can teleport up to ${option.teleportDistance || '30 ft'} to an unoccupied space you can see.`,
};

function describeChosenOption(chosenOption, playerStats, playerName, campaignName) {
    const optionEffects = [];
    const describe = STANCE_OPTION_DESCRIPTIONS[chosenOption.name];
    if (describe) {
        optionEffects.push(describe(chosenOption));
    }
    if (chosenOption.name === 'Falcon' && chosenOption.flySpeed && chosenOption.noArmor && isWearingArmor(playerStats)) {
        optionEffects.push('Blocked because you are wearing armor.');
    }
    const remainingRage = Number(getRuntimeValue(playerName, 'ragePoints', campaignName) ?? 0);
    return `${chosenOption.name} chosen. ${optionEffects.join(' ')} (${remainingRage} Rage use(s) remaining)`;
}
