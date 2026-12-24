import { toggleBuff, isBuffActive } from '../../common/buffToggle.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { isRageActive } from '../../../shared/isRageActive.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { armBuffBackstopClock } from '../../common/buffBackstopClock.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { handle as handleTeleport } from '../class-warlock/tempTeleportHandler.js';
import { handle as handleVowOfEnmity } from '../class-cleric-paladin/vowOfEnmityHandler.js';
import { handle as handleSacredWeapon } from '../class-cleric-paladin/sacredWeaponHandler.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCombatSummary, loadCombatSummary } from '../../../encounters/combatData.js';
import { evaluateAutoExpression, resolveNumericExpression } from '../../../combat/automation/automationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from './tempHpService.js'
import { cleanupWildShape } from '../class-druid/wildShapeCreatureBuilder.js';
import { hasUnlimitedWildShape } from '../../../rules/features/archdruidWildShapeService.js';
import { addEntry } from '../../../ui/logService.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { endDraconicFlightBuff } from '../../../rules/features/draconicFlightService.js';
import { resolveHalfSpeedFeet } from '../../../rules/core/speedUtils.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';

const FLY_SPEED_EFFECT = 'fly_speed_equals_walk_speed';

// CLA-096: the generic temp_buff lane never registered an expiration clock,
// so the 10-minute wings stood until a Long Rest. These helpers consume the
// automation JSON truth generically: duration→expiry-clock (owner duration law,
// AGENTS.md restated 2026-11-29 — supersedes the 2026-10 Infinity sentinel:
// authored ≥1-minute durations store the canonical FINITE count at 1 round = 6
// seconds (minutes×10 / hours×600) carrying the until:'combat' sweep marker,
// exactly what clauseDurationClock returns — like the siblings
// barkskinHandler/webAreaSaveHandler) and a long-rest-recharged used flag that
// survives early expiry/retract so the once-per-LR gate holds even after the buff
// is gone (the flag is re-armed via LONG_REST_RESOURCES).
function isLongRestFlightBuff(auto) {
    return auto?.effect === FLY_SPEED_EFFECT && auto?.recharge === 'long_rest';
}

function longRestBuffUsedKey(actionName) {
    const words = String(actionName).trim().split(/\s+/);
    const camel = words.map((w, i) => i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)).join('');
    return `${camel}Used`;
}

// Duration → expiry-clock verdict (barkskinHandler.parseBarkskinDurationExpiry /
// webAreaSaveHandler.parseWebDurationExpiry twin). Underscore enums normalize to
// spaces before the canonical zoneDurationClock parsers run ('10_minutes' →
// '10 minutes'). Pure sub-minute `N_rounds` values keep arming finite clocks;
// the disk flight durations (Aasimar "Heavenly Wings" `1_minute` → 10 rounds,
// Dragonborn "Draconic Flight" `10_minutes` → 100 rounds) and any ≥1-minute text
// ride clauseDurationClock's canonical owner-law shape — FINITE
// minutes×10 / hours×600 count + until:'combat' sweep marker (a new initiative
// roll, short rest, or long rest drains it even before the count matures;
// rounds: Infinity is RETIRED — never emitted or shadowed here).
// Indefinite/unparseable ⇒ null (no clock — MA-1215: never invent one).
function buffDurationToExpiry(duration) {
    const lower = String(duration || '').toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    return null;
}

const ADRENALINE_RUSH_USES_KEY = 'adrenalineRushUses';
const PSYCHIC_WHISPERS_FREE_KEY = 'psychicWhispersFreeUsed';
const PSYCHIC_WHISPERS_TARGETS_KEY = 'psychicWhispersTargets';

const TELEPORT_EFFECTS = new Set([
    'teleport_on_rage',
    'teleport_swap_with_illusion',
    'shadow_step_teleport',
    'moonlight_step_teleport',
    'bonus_teleport',
]);

// Effect → dedicated handler delegations performed before generic buff handling.
const EFFECT_DELEGATES = {
    // Vow of Enmity: delegate to dedicated handler
    vow_of_enmity: handleVowOfEnmity,
    // Sacred Weapon (CLA-301): delegate to dedicated Channel Divinity spend +
    // damage-type picker handler — the generic temp_buff path granted the buff
    // for free and dropped the options picker.
    sacred_weapon: handleSacredWeapon,
    // Adrenaline Rush: bonus action dash with temp HP, uses = proficiency_bonus, short_rest recharge
    bonus_action_dash: handleBonusActionDash,
    // Blessing of the Trickster: defer to modal for ally selection
    advantage_on_stealth: handleTricksterBlessing,
    // Corona of Light: defer to modal for enemy selection
    sunlight_aura: handleCoronaOfLight,
};

// No-fallback law (charter Class A — A10 psionic pool-fallback wave, the
// hitResolution PART 2(5) two-operand gate shape, fixpass⚠#371): the stored
// bucket coerces through Number(); the default leg (|| 0) is provably finite,
// so non-finite can ONLY be a corrupt stored bucket. NaN faces already fail
// the caller's `> 0` spend gate CLOSED, but +Infinity is the FAIL-OPEN face
// (Infinity > 0 → the spend would stamp Infinity − 1 = Infinity into the
// store, permanently — the gate never refuses again). Refuse LOUDLY (holder
// + raw face) and return null so the caller's psionic-pay branch refuses
// without a false exhaustion row (a corrupt store is NOT a uses-exhausted
// face — the psionicCorruptPoolRefusal sibling below carries the same law).
// Finiteness, not typeof; finite and numeric-string faces pass through.
function getPsionicEnergy(playerStats, campaignName) {
    const stored = getRuntimeValue(playerStats.name, 'psionicEnergy', campaignName);
    const defaultMax = playerStats._trackedResources?.psionicEnergy?.max || 0;
    const current = Number(stored ?? defaultMax);
    if (stored != null && !Number.isFinite(current)) {
        console.error('[buffHandler] Refusing Psionic Energy spend — stored psionicEnergy is not a finite number:', playerStats.name, stored);
        return null;
    }
    return current;
}

// CLA-201: the standalone "Instinctive Pounce:" row rides the generic
// temp_buff lane, which stamped a 10-minute phantom buff with no movement
// effect, no rage prerequisite, and no log. RAW: the movement happens ONLY
// as part of the Bonus Action that enters Rage (advisory stamped there by
// combatStanceHandler). Never grant a buff here — refuse outside Rage,
// advisory-remind while raging, both logged.
async function gateRageBonusMovement(action, auto, playerStats, campaignName) {
    const playerName = playerStats.name;
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const rageActive = isRageActive(activeBuffs);
    const slug = String(action.name).toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const popup = (description) => ({
        type: 'popup',
        payload: { type: 'automation_info', name: action.name, automationType: auto.type, description, automation: auto },
    });
    if (!rageActive) {
        const description = `${action.name} refused — requires Rage to be active. You can move up to half your Speed as part of the Bonus Action you take to enter your Rage.`;
        await addEntry(campaignName, {
            type: 'automation',
            automationType: `${slug}_refused`,
            characterName: playerName,
            name: action.name,
            description,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[buffHandler] Error logging rage_bonus_movement refusal:', e); });
        return popup(description);
    }
    const maxMove = resolveHalfSpeedFeet(playerStats);
    const description = `${action.name}: as part of entering your Rage you can move up to ${maxMove} feet. Move your token on the combat map.`;
    await addEntry(campaignName, {
        type: 'automation',
        automationType: `${slug}_advisory`,
        characterName: playerName,
        name: action.name,
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] Error logging rage_bonus_movement advisory:', e); });
    return popup(description);
}

// fixpass#1061 (ledger #34(i) deferred lane): `characters` is the
// computedCharacters roster threaded from executeHandler's 5th arg — the
// TELEPORT_EFFECTS seam forwards it to the teleport handler, whose
// shadow_step leg consults the 2024 Blinded-immunity oracle at its save seam.
// max-params: the 6th param is that roster thread; the positional signature
// mirrors the fleet handler contract (action, auto, playerStats, campaignName,
// _mapName) and this is a pure forwarding seam, so an options-object
// conversion would restructure it for no gain — scoped exception (the
// attackRiderHandler applyRiderOption precedent).
// eslint-disable-next-line max-params
async function checkBuffGates(action, auto, playerStats, campaignName, _mapName, characters) {
    if (auto?.effect === 'rage_bonus_movement') {
        return gateRageBonusMovement(action, auto, playerStats, campaignName);
    }

    // dash_action trigger: temporary speed bonus
    if (auto?.trigger === 'dash_action' && auto?.effect === 'speed_bonus') {
        const dashPopup = await handleDashSpeedBonus(action, auto, playerStats, campaignName);
        if (dashPopup) return dashPopup;
    }

    // Check requiredLevel before allowing the buff (e.g., Draconic Flight at level 5)
    if (auto?.requiredLevel && playerStats.level < auto.requiredLevel) {
        // W13=A refusal row (popup kept): 'insufficient_level' — the fleet
        // level-gate token (celestialRevelationHandler precedent). Before any
        // activation — "Nothing spent." honest.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'insufficient_level',
            why: `requires character level ${auto.requiredLevel} (you are level ${playerStats.level}).`,
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires character level ${auto.requiredLevel}. You are level ${playerStats.level}.`,
                automation: auto,
            },
        };
    }

    // Check long rest recharge for traits with no explicit uses field
    const longRestPopup = buildLongRestRechargePopup(action, auto, playerStats, campaignName);
    if (longRestPopup) return longRestPopup;

    if (TELEPORT_EFFECTS.has(auto?.effect)) {
        // fixpass#1061: the `characters` roster (executeHandler's 5th arg) rides
        // into the teleport lane — the shadow_step_teleport leg consults the
        // 2024 Blinded-immunity oracle at its save seam (tempTeleportHandler).
        return handleTeleport(action, playerStats, campaignName, _mapName, characters);
    }

    return null;
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation;

    const delegate = auto?.effect ? EFFECT_DELEGATES[auto.effect] : null;
    if (delegate) {
        return delegate(action, playerStats, campaignName, _mapName);
    }

    const gatePopup = await checkBuffGates(action, auto, playerStats, campaignName, _mapName, characters);
    if (gatePopup) return gatePopup;

    // Telepathic Speech: defer to modal for target selection
    if (auto?.effect === 'telepathic_speech') {
        // CLA-276: Psychic Whispers is the multi-target psionic variant
        // (data declares multiTarget + targets cap + psionic die cost)
        if (auto?.multiTarget) {
            return handlePsychicWhispers(action, playerStats, campaignName, _mapName);
        }
        return handleTelepathicSpeech(action, playerStats, campaignName, _mapName);
    }

    let targetName = resolveWillingTargetName(auto, playerStats, campaignName);

    // Wild Shape: uses gate applies to the ON leg only — toggling OFF must
    // always be able to end the form, even at 0 uses (CLA-391).
    if (auto?.effect === 'shape_shift') {
        return handleShapeShift(action, auto, playerStats, campaignName, targetName);
    }

    // Tracked uses consumption for temp_buff features that declare uses (e.g., Psychic Veil: 1 use per Long Rest)
    const gate = await gateTrackedBuffUses(action, auto, playerStats, campaignName);
    if (gate.popup) return gate.popup;
    const usesKey = gate.usesKey ?? null;
    const usesRemaining = gate.usesRemaining ?? null;

    const retractPopup = tryRetractLongRestFlightBuff({ action, auto, playerStats, targetName, campaignName });
    if (retractPopup) return retractPopup;

    const { wasActive } = toggleBuff(
        playerStats.name,
        action.name,
        auto,
        campaignName,
        targetName
    );

    // Consumption happens on activation only; toggling OFF does not refund the use.
    const usesAfterActivation = await consumeBuffUse({ usesKey, usesRemaining, wasActive, playerStats, action, campaignName });

    await applyGenericBuffSideEffects({ action, auto, playerStats, targetName, campaignName, wasActive });

    return buildBuffTogglePopup({ action, auto, playerStats, targetName, wasActive, usesKey, usesAfterActivation });
}

// CLA-096: a long-rest-recharge flight buff already standing = retract
// ("until you retract the wings (no action required)") — same-shape OFF-leg
// exemption as the Wild Shape CLA-391 precedent. The use is NOT refunded;
// re-activation after retract/expire refuses until the Long Rest re-arm.
// Triage head #20: the gate (isLongRestFlightBuff) and the strip
// (isDraconicFlightBuff) agree on the family identity — the fly EFFECT, any
// name (both disk rows ride it) — and the service's false return is HONORED:
// a no-op strip never rides a "toggled OFF" popup; the generic name-match
// toggle lane takes the OFF leg over instead, with a loud error.
function tryRetractLongRestFlightBuff({ action, auto, playerStats, targetName, campaignName }) {
    if (!isLongRestFlightBuff(auto) || !isBuffActive(targetName, action.name, campaignName)) return null;
    const retracted = endDraconicFlightBuff(targetName, campaignName, 'retracted');
    if (!retracted) {
        console.error(`[buffHandler] ${action.name}: retract strip found no standing ${FLY_SPEED_EFFECT} buff — falling through to the generic toggle`);
        return null;
    }
    return buildBuffTogglePopup({ action, auto, playerStats, targetName, wasActive: true, usesKey: null, usesAfterActivation: null });
}

async function gateTrackedBuffUses(action, auto, playerStats, campaignName) {
    if (auto?.uses == null && auto?.usesMax == null) return {};
    const usesMax = resolveBuffUsesMax(auto, playerStats);
    const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
    const gate = await gateBuffUses({ action, auto, playerStats, campaignName, usesMax, usesKey });
    if (gate.popup) return { popup: gate.popup };
    return { usesKey, usesRemaining: gate.usesRemaining };
}

async function consumeBuffUse({ usesKey, usesRemaining, wasActive, playerStats, action, campaignName }) {
    if (usesKey == null || wasActive) return null;
    const usesAfterActivation = Math.max(0, usesRemaining - 1);
    await setRuntimeValue(playerStats.name, usesKey, usesAfterActivation, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} activated ${action.name} (${usesAfterActivation} use${usesAfterActivation !== 1 ? 's' : ''} remaining).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] Tracked buff activation log error:', e); });
    return usesAfterActivation;
}

function resolveWillingTargetName(auto, playerStats, campaignName) {
    if (auto?.target !== 'willing_creature') return playerStats.name;
    const combatSummary = getCombatSummary(campaignName);
    const target = combatSummary ? getTargetFromAttacker(combatSummary, playerStats.name) : null;
    return target ? target.name : playerStats.name;
}

function buildLongRestRechargePopup(action, auto, playerStats, campaignName) {
    if (!(auto?.recharge === 'long_rest' && !auto?.uses)) return null;
    const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const buffActive = activeBuffs.some(b => b.name === action.name);
    const used = getRuntimeValue(playerStats.name, longRestBuffUsedKey(action.name), campaignName) === true;
    // CLA-096: a used flag outliving the buff keeps the once-per-LR gate
    // honest after the rounds clock or a retract drops the buff. While the
    // buff still stands the click is a retract (handled on the OFF leg).
    if (isLongRestFlightBuff(auto) && buffActive && used) return null;
    if (!buffActive && !used) return null;
    const refusalPopup = {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} has been used and cannot be used again until a Long Rest.`,
            automation: auto,
        },
    };
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${String(action.name).toLowerCase().replace(/\s+/g, '_')}_refused`,
        automationDetail: 'long_rest',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} attempted ${action.name} but it has been used and cannot be used again until a Long Rest.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] Long rest refusal log error:', e); });
    return refusalPopup;
}

async function applyGenericBuffSideEffects({ action, auto, playerStats, targetName, campaignName, wasActive }) {
    if (auto?.effect === 'invisible') {
        applyInvisibilityToggle(action, targetName, playerStats, campaignName, wasActive);
    }

    if (auto?.effect === 'see_invisibility') {
        logSeeInvisibilityToggle(action, playerStats, campaignName, wasActive);
    }

    if (auto?.effect === 'haste') {
        await handleHasteToggle(action, playerStats, targetName, campaignName, wasActive);
    }

    if (!wasActive && auto?.tempHpExpression) {
        const amount = resolveNumericExpression(auto.tempHpExpression, playerStats);
        if (typeof amount === 'number' && amount > 0) {
            setTempHp(playerStats.name, amount, campaignName);
            // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
            // digest #7; ruling 4.5 conversion): temp HP is neither the heal
            // hp_change family nor a bare ability_use — a buff side-effect
            // grant rides temp_hp with the family's canonical stamps. (Census:
            // no disk row routes here today — every tempHpExpression row takes
            // a dedicated lane — the row keeps the face honest if one ever does.)
            addEntry(campaignName, {
                type: 'temp_hp',
                targetName: playerStats.name,
                amount,
                sourceName: action.name,
                description: `${playerStats.name} gains ${amount} temporary hit points from ${action.name}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[buffHandler:log-error]', e); });
        }
    }

    if (!wasActive && isLongRestFlightBuff(auto)) {
        await applyLongRestFlightActivation(action, auto, playerStats, campaignName);
    }
}

// CLA-096: activation stamps the long-rest use flag first (awaited, then
// the clock — full-store snapshots supersede so no §39 un-awaited race),
// registers the ONE expiry clock (owner duration law 2026-11-29: disk
// durations '1_minute'/'10_minutes' arm the canonical FINITE count at
// 1 round = 6 seconds — 10 / 100 rounds — carrying the until:'combat'
// sweep marker, so a new initiative roll, short rest, or long rest drains
// it even before the count matures; rounds: Infinity is RETIRED; an
// unparseable/missing duration arms NO clock — designed-immortal dead-hold
// ruling, backlog :367 / fixpass#30, guard below), and logs the activation
// (project rule: every automation logs).
async function applyLongRestFlightActivation(action, auto, playerStats, campaignName) {
    const name = playerStats.name;
    await setRuntimeValue(name, longRestBuffUsedKey(action.name), true, campaignName);
    const expiry = buffDurationToExpiry(auto.duration);
    // Designed-immortal dead-hold ruling (backlog :367 / fixpass#30): an
    // unparseable/missing duration arms NO clock — this buff is designed-
    // immortal (stands until manual removal; no despawn clock is intended),
    // and addExpiration's `rounds ?? Infinity` default would land a DEAD
    // hold (no expireOnCreatureName anchor, no sweep marker — never fires,
    // never matures; store pollution). Precedent: monsterSummon.js
    // armDurationClockIfEnforced writes NOTHING on unparseable durations.
    // The buff itself still applies and persists — only the dead entry stops.
    if (expiry) {
        addExpiration({ attackerName: name, targetName: name, effects: [
            { type: FLY_SPEED_EFFECT }
        ], campaignName, rounds: expiry.rounds, until: expiry.until });
    }
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: name,
        abilityName: action.name,
        description: `${name} activated ${action.name}: spectral wings sprout (Fly Speed equals Speed, ${auto.duration}; once until a Long Rest).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] Draconic Flight activation log error:', e); });
}

function buildBuffTogglePopup({ action, auto, playerStats, targetName, wasActive, usesKey, usesAfterActivation }) {
    const displayTarget = targetName === playerStats.name ? 'yourself' : targetName;
    // BATCH-D (lane G12d, G12c-2=A): the `|| '10 min'` code-side word was a
    // fabricated display for the 6 durationless temp_buff rows (Shadow Step
    // family) whose builder duration is now the ABSENT '' idiom. Absent
    // renders NO duration segment (usesDisplay conditional twin).
    const durationDisplay = auto.duration || '';
    const usesDisplay = usesKey != null && !wasActive
        ? ` (${usesAfterActivation} use${usesAfterActivation !== 1 ? 's' : ''} remaining)`
        : '';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: wasActive
                ? `${action.name} toggled OFF`
                : `${action.name} activated on ${displayTarget}${durationDisplay ? ` (${durationDisplay})` : ''}${usesDisplay}`,
            automation: auto,
        },
    };
}

// FT-105 Charger (Improved Dash): stamp the CLA-067 Dash-speed shape —
// effect:'speed_boost' + speedBonus consumed by charSummaryCalc's
// buffSpeedBonus fold — via ONE merged write awaited BEFORE the popup
// returns (§39). Expiry is a single name-scoped remove_active_buff anchor
// firing at the character's next turn-start (same-round expiry never fires,
// playbook §38 — accepted MA-0995/MA-1147 family residual; RAW is "for
// that action").
async function handleDashSpeedBonus(action, auto, playerStats, campaignName) {
    const bonusMatch = String(auto.bonus || '0 ft').match(/(\d+)/);
    const bonusAmount = bonusMatch ? parseInt(bonusMatch[1], 10) : 0;
    if (bonusAmount <= 0) return null;

    const name = playerStats.name;
    const storedBuffs = getRuntimeValue(name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    const cleaned = buffs.filter(b => !(b.name === action.name && (b.effect === 'speed_boost' || b.tempBuff)));
    await setRuntimeValue(name, 'activeBuffs', [
        ...cleaned,
        { name: action.name, effect: 'speed_boost', speedBonus: bonusAmount, duration: auto.duration || 'same_action' },
    ], campaignName);
    addExpiration({ attackerName: name, targetName: name, effects: [
        { type: 'remove_active_buff', buffName: action.name },
    ], campaignName, rounds: undefined, expireOnCreatureName: name });
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: name,
        abilityName: action.name,
        description: `${action.name}: +${bonusAmount} ft Speed for this Dash action (speed_boost).`,
    }).catch((e) => { console.error("[buffHandler:log-error]", e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name}: +${bonusAmount} ft Speed for this Dash action.`,
            automation: auto,
        },
    };
}

// Wild Shape ON leg is zero-write — it only shows the form chooser; the buff, use
// spend, form and activation log all land on CONFIRM (CharSheet handleWildShapeConfirm
// → activateWildShape), so dismissing the chooser with Cancel leaves nothing behind
// (mirrors the monsterShapeShift decline lane and the polymorph confirm lane).
// OFF leg cleans up (CLA-391: ungated, 0 uses may always end the form).
// 5e lv20 Archdruid (CLA-013): the refusal gate is skipped (unlimited uses) and the
// OFF leg logs an explicit free-revert token. 2024 hosts never match the helper.
async function handleShapeShift(action, auto, playerStats, campaignName, targetName) {
    const storedWSBuffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const formActive = (Array.isArray(storedWSBuffs) ? storedWSBuffs : []).some(b => b.name === action.name);
    const unlimitedWS = hasUnlimitedWildShape(playerStats);
    if (!formActive && !unlimitedWS) {
        const maxWS = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.wild_shape || 0;
        const currentWS = Number(getRuntimeValue(playerStats.name, 'wildShapeUses', campaignName) ?? maxWS);
        if (currentWS <= 0) {
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'wild_shape_refused',
                characterName: playerStats.name,
                creatureName: playerStats.name,
                name: action.name,
                description: `${action.name}: No Wild Shape uses remaining.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[buffHandler] Wild Shape refusal log error:', e); });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `${action.name}: No Wild Shape uses remaining.`,
                    automation: auto,
                },
            };
        }
    }

    if (!formActive) {
        // ON leg — chooser only: zero store writes, zero log rows. A Cancel
        // (or a mid-chooser tab close) must leave activeBuffs byte-identical.
        return {
            type: 'popup',
            payload: {
                type: 'wild_shape_select',
                action: action,
                playerStats: playerStats,
                campaignName: campaignName,
            },
        };
    }

    // OFF leg — the form is active: release it. toggleBuff removes the
    // shape_shift buff by name; cleanupWildShape strips the form payload.
    toggleBuff(
        playerStats.name,
        action.name,
        auto,
        campaignName,
        targetName
    );

    cleanupWildShape(playerStats.name, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} deactivated Wild Shape.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] Wild Shape log error:', e); });

    if (unlimitedWS) {
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'shape_shift_reverted',
            automationDetail: 'archdruid_free_revert',
            characterName: playerStats.name,
            creatureName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} reverts to normal form for free (Archdruid — no action or bonus action required, CLA-013). No Wild Shape use consumed.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[buffHandler] Archdruid revert log error:', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} toggled OFF`,
            automation: auto,
        },
    };
}

function resolveBuffUsesMax(auto, playerStats) {
    if (typeof auto.usesMax === 'number') return auto.usesMax;
    if (typeof auto.uses === 'number') return auto.uses;
    if (typeof auto.uses === 'string' && /^\d+$/.test(auto.uses)) return parseInt(auto.uses, 10);
    if (auto.uses === 'proficiency_bonus') return playerStats.proficiency || 0;
    return 1;
}

async function gateBuffUses({ action, auto, playerStats, campaignName, usesMax, usesKey }) {
    const storedUses = getRuntimeValue(playerStats.name, usesKey, campaignName);
    const usesRemaining = storedUses != null ? Number(storedUses) : usesMax;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric uses bucket coerces to NaN through
    // Number(), and `NaN > 0` is FALSE — but the `|| buffActiveBefore` disjunct
    // and the psionic-pay branch below can still let NaN ride through to
    // consumeBuffUse, whose Math.max(0, NaN − 1) clamp RETURNS NaN (Math.max
    // with a NaN argument is NaN) and WRITES it. The default leg is provably
    // finite (resolveBuffUsesMax), so non-finite can ONLY be a corrupt stored
    // bucket. Refuse loudly with the leg's own popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a uses-exhausted row).
    // Finiteness, not typeof.
    if (!Number.isFinite(usesRemaining)) {
        console.error('[buffHandler] Refusing tracked buff activation — stored uses bucket is not a finite number:', playerStats.name, usesKey)
        return {
            popup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} has been used and cannot be used again until a Long Rest.`,
                    automation: auto,
                },
            },
        };
    }

    const storedBuffsBefore = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffActiveBefore = (Array.isArray(storedBuffsBefore) ? storedBuffsBefore : []).some(b => b.name === action.name);

    if (usesRemaining > 0 || buffActiveBefore) {
        return { popup: null, usesRemaining };
    }

    // Psionic-pay escape hatch (A10 wave): getPsionicEnergy refuses a corrupt
    // stored bucket with null (it logged the defect loudly) — refuse the
    // activation here with the leg's own popup, ZERO writes, and NO
    // no_uses_remaining row (a corrupt store is NOT a uses-exhausted face —
    // the sibling corrupt-usesRemaining guard above carries the same law).
    // A finite pool keeps the pay-per-activation spend; a genuine 0 falls
    // through to the exhaustion refusal below. Single read (the pre-A10 shape
    // read the bucket twice).
    if (auto.resourceCost === 'psionic_energy') {
        const psionicCurrent = getPsionicEnergy(playerStats, campaignName);
        if (psionicCurrent == null) {
            return {
                popup: {
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: action.name,
                        automationType: auto.type,
                        description: `${action.name} could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.`,
                        automation: auto,
                    },
                },
            };
        }
        if (psionicCurrent > 0) {
            await setRuntimeValue(playerStats.name, 'psionicEnergy', psionicCurrent - 1, campaignName);
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: action.name,
                // The die PAYS for this activation: the gate returns the exhausted
                // usesRemaining and consumeBuffUse's max(0, -1) clamp keeps 0, so
                // no use is ever banked — the former "restore a use" claim
                // described a restore that never happened. Copy follows the
                // healingHandler "expended 1 X to use Y" spend idiom (existing
                // twin); the data's "expend a die to restore" nets to pay-per-use.
                description: `${playerStats.name} expended 1 Psionic Energy Die to use ${action.name}. Psionic Energy: ${psionicCurrent - 1}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[buffHandler] Psionic spend log error:', e); });
            return { popup: null, usesRemaining };
        }
    }

    // Economy-exhausted refusals leave a campaign log row (every-automation-
    // logs constitution; W13=A fleet pattern via logFeatureRefusal — same
    // no_uses_remaining token the sibling tracked-uses gates carry, why
    // mirroring the popup's Long Rest copy).
    logFeatureRefusal(campaignName, {
        featureName: action.name,
        characterName: playerStats.name,
        reason: 'no_uses_remaining',
        why: 'no uses remaining (recharges on a Long Rest).',
    });
    return {
        popup: {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} has been used and cannot be used again until a Long Rest.`,
                automation: auto,
            },
        },
    };
}

// S314 — the Hide reveal marker's identity, re-stated on the GRANT side (the
// S311 precedent, invisibilityShared.js:18-19): the SAME name+effect pair
// hideCheckService.withHideStealthMarker stamps (hideCheckService.js:80-81,
// :93) and hiddenRevealService's leg-2 gate keys on (hiddenRevealService.js
// :32-33, :42, :66-79). Re-stated rather than imported because the marker's
// source-of-truth modules are hide-lane files outside this fix's fence (the
// S311 restatement idiom — each grant-lane module carries its own copy).
// NOT the Trickster's-Blessing advantage_on_stealth row: the marker keys on
// BOTH name AND effect (hiddenRevealService.js:42), so a differently-named
// advantage row is never matched.
const HIDE_MARKER_NAME = 'Hide';
const HIDE_MARKER_EFFECT = 'advantage_on_stealth';

// S316 — the veil's identity on the GRANT side (re-stated per the S311/S314
// idiom; the ender service carries its own copy of the buff-row name).
// WHY the veil never arms the `_activeInvisibility_` latch: that latch is the
// Invisibility SPELL's — it arms the spell's hostile-action ender seams
// (attack roll / cast / damage / initiative; invisibilityService.
// endInvisibilityOnHostileAction, ~20 call sites repo-wide). The 2024 PHB
// Soulknife 13 text ends the veil on damage DEALT / a forced save / dismiss /
// its 1 hour — NOT on a bare attack, a cast, or initiative (the 2024 text
// replaced the 2014 UA's "ends if you make an attack"). Arming the latch for
// the veil would cut it short on a MISS and log a false "Invisibility ends"
// row (and strand its buff row — the spell ender filters buff names by
// 'Invisibility'). The veil's own ender family lives in
// psychicVeilService.endPsychicVeil, keyed on the veil's buff row. The latch
// stays armed for this lane's other member whose book text IS
// attack/cast-ended (2014 Channel Divinity: Cloak of Shadows) and for the
// Invisibility spell lane proper.
const PSYCHIC_VEIL_FEATURE_NAME = 'Psychic Veil';

// S314 — action-first signature: the release row names the granting feature
// (the logSeeInvisibilityToggle / handleHasteToggle action-first idiom).
function applyInvisibilityToggle(action, targetName, playerStats, campaignName, wasActive) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const invisKey = `_activeInvisibility_${targetName}`;
    if (!wasActive) {
        // S314 — the Hide reveal marker release (the S311 marker-FIRST ownership
        // transfer, mirrored from invisibilityShared.js resolveGrantBuffs
        // :86-103). While the marker stands on the target, hiddenRevealService
        // leg 2 (:66-79) removes the bare 'invisible' condition BY NAME on ANY
        // Hide terminator — so a marker left under this grant lets an
        // attack/cast/DAMAGE-taken terminator cut the grant's duration short
        // (Psychic Veil's own text ends it on damage DEALT / a forced save,
        // Channel Divinity: Cloak of Shadows on attack/cast — NOT on damage
        // taken; BOOK > DATA > CODE). toggleBuff has already stamped the grant
        // buff row above; this lane's release is ONE coherent read-modify-write
        // (sync, no await between read and write — the S311 atomicity) that
        // retires the marker the moment the invisibility lands: from here the
        // grant's duration governs the condition.
        const storedBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName);
        const activeBuffs = Array.isArray(storedBuffs) ? storedBuffs : [];
        const releasedHideMarker = activeBuffs.some(b => b && b.name === HIDE_MARKER_NAME && b.effect === HIDE_MARKER_EFFECT);
        if (releasedHideMarker) {
            setRuntimeValue(targetName, 'activeBuffs',
                activeBuffs.filter(b => !(b && b.name === HIDE_MARKER_NAME && b.effect === HIDE_MARKER_EFFECT)),
                campaignName);
        }
        if (!conditions.some(c => String(c).toLowerCase() === 'invisible')) {
            setRuntimeValue(targetName, 'activeConditions', [...conditions, 'invisible'], campaignName);
        }
        // S316 — the veil never rides the Invisibility spell latch (see the
        // PSYCHIC_VEIL_FEATURE_NAME rationale above): its grant stamps the
        // condition but arms NO latch; the veil's own keyed ender
        // (endPsychicVeil) governs its ends, and its 1-hour rest-end rides the
        // restRules' keyed endPsychicVeil compensation.
        if (action.name !== PSYCHIC_VEIL_FEATURE_NAME) {
            setRuntimeValue('campaign', invisKey, playerStats.name, campaignName);
        }
        // S314 — the marker release is its OWN honest row (a distinct state
        // change: the Hide reveal marker left the target's buff list). Emitted
        // ONLY when the marker was actually present and removed — an inert
        // grant (no marker) never fabricates a row (the S311 idiom,
        // invisibilityShared.js:162-169).
        if (releasedHideMarker) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: targetName,
                abilityName: action.name,
                description: `${targetName}'s Hide reveal marker was released — ${action.name}'s invisibility now governs the Invisible condition, so Hide's auto-reveal terminators (attack / cast / damage taken) no longer cut its duration short; the feature's duration is the feature's.`,
            }).catch((e) => { console.error('[buffHandler] Hide marker release log error:', e); });
        }
    } else {
        const filtered = conditions.filter(c => String(c).toLowerCase() !== 'invisible');
        if (filtered.length !== conditions.length) {
            setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
        }
        setRuntimeValue('campaign', invisKey, null, campaignName);
    }
}

function logSeeInvisibilityToggle(action, playerStats, campaignName, wasActive) {
    const description = wasActive
        ? `${playerStats.name} deactivated See Invisibility.`
        : `See Invisibility activated for 1 hour. You can see invisible creatures and objects within 30 feet.`;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] See Invisibility log error:', e); });
}

async function handleHasteToggle(action, playerStats, targetName, campaignName, wasActive) {
    if (!wasActive) {
        // G2 D1=B: the former designed-hold emitter is folded into the shared
        // buffBackstopClock emitter (third Haste lane). auto.effect === 'haste'
        // gate upstream proves the automation row; authored 'Concentration, up
        // to 1 minute' ⇒ {rounds:10, until:'combat'} backstop; concentration
        // stays the primary ender (whichever seam/clock hits first ends it).
        armBuffBackstopClock({ attackerName: playerStats.name, targetName, buffName: action.name, durationText: action.automation?.duration, campaignName });
        return;
    }
    const storedConditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'speed_zero');
    if (filtered.length !== conditions.length) {
        await setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    }
}

async function handleCoronaOfLight(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check if corona is already active
    const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    const wasActive = activeBuffs.some(b => b.effect === 'sunlight_aura');

    if (wasActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} is already active. It expires after 1 minute (10 rounds) or on a short/long rest.`,
                automation: auto,
            },
        };
    }

    // Fetch fresh creature targets from server (exclude self)
    const combatSummary = await loadCombatSummary(campaignName);
    const creatureTargets = combatSummary?.creatures
        ? combatSummary.creatures
            .filter(c => c.name !== playerName)
        : [];

    return {
        type: 'modal',
        modalName: 'coronaEnemySelection',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
        },
    };
}

function resolveAdrenalineUsesMax(auto, playerStats) {
    if (auto.uses === 'proficiency_bonus') return playerStats.proficiency || 0;
    if (typeof auto.uses === 'number') return auto.uses;
    return auto.usesMax != null ? auto.usesMax : 1;
}

// Rolls once and returns the amount so the log/popup describe the exact
// value that was applied (dice formulas stay consistent).
function applyDashTempHp(auto, playerStats, playerName, campaignName) {
    if (auto?.bonusEffect !== 'temp_hp' || !auto?.bonusExpression) return 0;
    const tempHpAmount = resolveNumericExpression(auto.bonusExpression, playerStats);
    if (typeof tempHpAmount === 'number' && tempHpAmount > 0) {
        setTempHp(playerName, tempHpAmount, campaignName);
        return tempHpAmount;
    }
    return 0;
}

async function handleBonusActionDash(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Adrenaline Rush';

    const usesKey = ADRENALINE_RUSH_USES_KEY;

    const usesMax = resolveAdrenalineUsesMax(auto, playerStats);

    const stored = getRuntimeValue(playerName, usesKey, campaignName);
    const usesRemaining = stored != null ? Number(stored) : usesMax;
    const canUse = usesRemaining > 0;

    if (!canUse) {
        // Economy-exhausted refusal leaves a campaign log row (every-automation-
        // logs constitution; W13=A fleet pattern via logFeatureRefusal — same
        // no_uses_remaining token the sibling tracked-uses gates carry, why
        // mirroring the popup's Short-or-Long-Rest recharge copy).
        logFeatureRefusal(campaignName, {
            featureName,
            characterName: playerName,
            reason: 'no_uses_remaining',
            why: 'no uses remaining (recharges on a Short or Long Rest).',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: `${featureName} has no uses remaining. Recharges on a Short or Long Rest.`,
                automation: auto,
            },
        };
    }

    const tempHpAmount = applyDashTempHp(auto, playerStats, playerName, campaignName);

    const newUses = usesRemaining - 1;
    await setRuntimeValue(playerName, usesKey, newUses, campaignName);

    const tempHpDesc = tempHpAmount > 0
        ? ` Gained ${tempHpAmount} temporary hit points.`
        : '';

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${featureName}: Dash as a Bonus Action.${tempHpDesc} (${newUses} use${newUses !== 1 ? 's' : ''} remaining).`,
    }).catch((e) => { console.error("[buffHandler:log-error]", e); });

    if (tempHpAmount > 0) {
        // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
        // digest #7; ruling 4.5 conversion — composite split): the dash grant
        // rides temp_hp with the family's canonical stamps; the ability_use
        // row above keeps the Dash event (sibling row — no context lost).
        addEntry(campaignName, {
            type: 'temp_hp',
            targetName: playerName,
            amount: tempHpAmount,
            sourceName: featureName,
            description: `${playerName} gains ${tempHpAmount} temporary hit points from ${featureName} (Dash as a Bonus Action).`,
        }).catch((e) => { console.error("[buffHandler:log-error]", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName}: You take the Dash action as a Bonus Action.${tempHpDesc} (${newUses} use${newUses !== 1 ? 's' : ''} remaining).`,
            automation: auto,
        },
    };
}

async function handleTricksterBlessing(action, playerStats, campaignName, _mapName) {
    // Owner ruling #45 (digest #45 rec — "fix the bucket read + rule re-use =
    // re-grant (not toggle-off) per RAW"; wave 77 "all as recommended + nothing
    // deferred"): the caster-bucket "already active" guard is RETIRED. It read
    // the CASTER's activeBuffs while the blessing lives on the TARGET's bucket
    // (the confirm leg, useCharActionsModalHandlers.handleTricksterBlessingConfirm),
    // so the popup never fired for ally targets and re-use toggled the ally's
    // buff OFF. Re-use is now RE-GRANT (not toggle-off) per RAW — "or until you
    // use this feature again" reads as re-grant, not revoke — and the
    // "already active" state is handled at confirm time on the TARGET's bucket.
    // The picker always opens.
    const combatSummary = await loadCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];
    const allyTargets = allCreatures
        .filter(c => c.type === 'player' || c.type === 'npc' || c.type === 'monster')
        .map(c => ({
            name: c.name,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            size: c.size,
            type: c.type,
        }));

    return {
        type: 'modal',
        modalName: 'tricksterBlessing',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets: allyTargets,
        },
    };
}

async function handleTelepathicSpeech(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Telepathic Speech';

    const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    const wasActive = activeBuffs.some(b => b.name === featureName);

    if (wasActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} is already active.`,
                automation: auto,
            },
        };
    }

    const combatSummary = await loadCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];
    const creatureTargets = allCreatures
        .filter(c => c.name !== playerName)
        .map(c => ({
            name: c.name,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            size: c.size,
            type: c.type,
        }));

    return {
        type: 'modal',
        modalName: 'telepathicSpeech',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
        },
    };
}

export async function confirmTelepathicSpeech(action, playerStats, campaignName, targetName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Telepathic Speech';

    const chaMod = getAbilityModifier(playerStats.abilities, 'CHA');
    const miles = Math.max(1, chaMod);
    const durationMinutes = playerStats.level;

    const { wasActive } = toggleBuff(
        playerName,
        featureName,
        auto,
        campaignName,
        playerName
    );

    if (action.name === 'Awakened Mind') {
        if (!wasActive) {
            setRuntimeValue(playerName, 'awakenedMindTarget', targetName, campaignName);
        } else {
            setRuntimeValue(playerName, 'awakenedMindTarget', null, campaignName);
        }
    }

    if (!wasActive) {
        // OWNER RULING D5 (2026-11-29): Telepathic Speech "lasts minutes
        // equal to the caster's level — convert to rounds" at 1 round = 6 s.
        // The clock is already the rounds shape (minutes×10); it now carries
        // the sweep class DERIVED via sweepClassForRounds — every reachable
        // level (1–20 ⇒ 10–200 rounds) lands on the 'combat' rung. The clock
        // is the deterministic entry ender; the toggle-off leg above stays
        // the primary user-facing ender (it removes the buff keys).
        // Disk note: TWO level-minutes rows ride this lane — 2024 Sorcerer
        // "Telepathic Speech" (classes.json:10982, "Duration: minutes equal
        // to Sorcerer level") and 2024 Warlock "Awakened Mind"
        // (classes.json:12524, "Duration: minutes equal to Warlock level");
        // the 5e Awakened Mind row (classes.json:12832) authors NO duration
        // (Special/at-will). The code's playerStats.level mechanic is kept
        // as ruled.
        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'remove_active_buff', buffName: featureName }
        ], campaignName, rounds: durationMinutes * 10, until: sweepClassForRounds(durationMinutes * 10) });
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} activated ${featureName} with ${targetName} for ${miles} mile${miles !== 1 ? 's' : ''} (duration: ${durationMinutes} minute${durationMinutes !== 1 ? 's' : ''}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] Telepathic Speech log error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: wasActive
                ? `${featureName} deactivated.`
                : `${featureName} activated with ${targetName} (${miles} mile${miles !== 1 ? 's' : ''}, ${durationMinutes} minute${durationMinutes !== 1 ? 's' : ''} duration).`,
            automation: auto,
        },
    };
}

function resolvePsychicWhispersMaxTargets(auto, playerStats) {
    if (auto?.targets === 'proficiency_bonus') {
        return playerStats.proficiency || 1;
    }
    if (typeof auto?.targets === 'number') {
        return auto.targets;
    }
    return 1;
}

// No-fallback law (B5-13 family / charter Class A — A3b die-guard wave, the
// protectiveFieldHandler resolveValidatedPsionicDie template): validate-first
// gate on the resolver's die face, shared by BOTH Psychic Whispers legs
// below (the handle() picker open + confirmPsychicWhispers — the die rolls
// the link duration on EVERY leg, free use included, so both validate). The
// resolver refuses a corrupt/missing energy_die_type with a non-numeric face
// (the token survives verbatim — getPsionicEnergyDieSize returns null, no
// pair emitted); rolling the face as-is rolls NaN into the duration hours,
// and the pre-fix inline `|| 6` fabricated a d6. A valid die is used as-is;
// a corrupt/missing/non-positive die is refused LOUDLY (the helper names
// holder + raw face) and returns null — the caller's refusal grants nothing
// and spends nothing. (Behavior-preserving — the psionicCorruptPoolRefusal
// extraction idiom just below.)
function resolveValidatedPsionicDie(resolvedDie, playerName) {
    const dieSize = Number(resolvedDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(dieSize) || dieSize <= 0) {
        console.error('[buffHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:', playerName, resolvedDie);
        return null;
    }
    return dieSize;
}

async function handlePsychicWhispers(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Psychic Whispers';
    const maxTargets = resolvePsychicWhispersMaxTargets(auto, playerStats);

    const combatSummary = await loadCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];
    const creatureTargets = allCreatures
        .filter(c => c.name !== playerName)
        .map(c => ({
            name: c.name,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            size: c.size,
            type: c.type,
        }));

    // No-fallback law (A3b die-guard wave): validate-first on the resolver's
    // die face BEFORE it rides into the picker payload — the modal copy embeds
    // it (d<dieSize>) and confirmPsychicWhispers rolls it for the duration.
    // The helper logged the defect loudly and returns null; the refusal opens
    // no modal, grants nothing, spends nothing, and logs no row (developer
    // guard: corrupt data is not a feature face, so no W13=A row), zero writes.
    const resolvedDie = evaluateAutoExpression('psionic_energy_die', playerStats);
    const dieSize = resolveValidatedPsionicDie(resolvedDie, playerName);
    if (dieSize == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: `${featureName} could not be used — its Psionic Energy die is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'psychicWhispersTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            maxTargets,
            dieSize,
        },
    };
}

function hoursLabel(hours) {
    return `${hours} hour${hours !== 1 ? 's' : ''}`;
}

function relinkTelepathicTargets(playerName, featureName, buffAuto, finalTargets, campaignName) {
    // Re-activation replaces the previous link: drop stale targets first.
    const storedPrevious = getRuntimeValue(playerName, PSYCHIC_WHISPERS_TARGETS_KEY, campaignName);
    const previousTargets = Array.isArray(storedPrevious) ? storedPrevious : [];
    for (const staleName of previousTargets) {
        if (!finalTargets.includes(staleName) && isBuffActive(staleName, featureName, campaignName)) {
            toggleBuff(staleName, featureName, buffAuto, campaignName);
        }
    }

    const { wasActive } = toggleBuff(playerName, featureName, buffAuto, campaignName);
    if (wasActive) {
        // toggleBuff removed the existing buff on re-activation — re-apply refreshed duration.
        toggleBuff(playerName, featureName, buffAuto, campaignName);
    }

    for (const targetName of finalTargets) {
        const { wasActive: targetWasActive } = toggleBuff(targetName, featureName, buffAuto, campaignName);
        if (targetWasActive) {
            // Re-link: refresh the existing buff with the new duration.
            toggleBuff(targetName, featureName, buffAuto, campaignName);
        }
    }
}

// NaN-GATE validate-first guard as an extracted helper (complexity-ratchet law:
// confirmPsychicWhispers sits at the ceiling, and the guard is +2 — the
// #360 payWithRagePointOrRefuse/gateSpellThiefUses extraction precedent):
// fixpass#18 idiom, healingPoolHandler run2#360 — a non-numeric psionicEnergy
// bucket coerces to NaN through Number(), and `NaN <= 0` is FALSE — the caller's
// gate would PASS and the paid leg would write NaN−1 into psionicEnergy. The
// free-use leg never consults nor writes the pool, so it is exempt
// (conditionHandler's gatedByChannelDivinityCharges precedent — guard only
// where the corrupt value can reach a write). The default leg is provably
// finite (|| 0), so non-finite can ONLY be a corrupt stored bucket. Refuse
// loudly naming the defect, ZERO writes, no refusal-log row. Finiteness, not
// typeof. Returns the refusal popup, or null when the pool is finite or the
// use is free.
function psionicCorruptPoolRefusal({ isFreeUse, poolBefore, featureName, auto, playerName }) {
    if (isFreeUse || Number.isFinite(poolBefore)) return null;
    console.error('[buffHandler] Refusing Psionic Energy spend — stored psionicEnergy is not a finite number:', playerName)
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName}: No Psionic Energy remaining. Recharges on a Short or Long Rest.`,
            automation: auto,
        },
    };
}

// Behavior-preserving extraction (complexity-ratchet law — the NaN-GATE guard
// pushed confirmPsychicWhispers over the ceiling and the baseline is never
// raised): the activation commit tail (cost/link copy, ability_use row, popup)
// moved out byte-for-byte.
async function commitPsychicWhispersActivation({ isFreeUse, poolBefore, defaultMax, dieSize, dieRoll, hours, finalTargets, playerName, featureName, auto, campaignName }) {
    // Zero-target face (owner ruling 2026-12-17, #466 sibling): the spend gates
    // on the non-empty slice, so the honest cost record is 'nothing expended' —
    // never a die-expenditure or free-use claim.
    const costText = finalTargets.length === 0
        ? 'No targets selected — nothing expended.'
        : isFreeUse
            ? 'Free first use after Long Rest — no Psionic Energy Die expended.'
            : `Expended 1 Psionic Energy Die. Psionic Energy: ${poolBefore - 1}/${defaultMax}.`;
    const linkText = finalTargets.length > 0
        ? `${finalTargets.join(', ')} can speak telepathically with ${playerName}`
        : 'no creatures were linked';

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} activated ${featureName}: Rolled d${dieSize} for ${hoursLabel(hours)} — ${linkText} (within 35 feet). ${costText}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[buffHandler] Psychic Whispers log error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName} activated: ${linkText} for ${hoursLabel(hours)} (Rolled d${dieSize}: ${dieRoll}). ${costText}`,
            automation: auto,
        },
    };
}

export async function confirmPsychicWhispers(action, playerStats, campaignName, targetNames) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Psychic Whispers';
    const maxTargets = resolvePsychicWhispersMaxTargets(auto, playerStats);
    const finalTargets = (targetNames || []).slice(0, maxTargets);

    // First use after a Long Rest is free: the flag is nulled by LONG_REST_RESOURCES,
    // so anything other than `true` means no die has been spent since the last rest.
    const freeFlag = getRuntimeValue(playerName, PSYCHIC_WHISPERS_FREE_KEY, campaignName);
    const isFreeUse = freeFlag !== true;

    const defaultMax = playerStats._trackedResources?.psionicEnergy?.max || 0;
    const poolBefore = Number(getRuntimeValue(playerName, 'psionicEnergy', campaignName) ?? defaultMax);

    const corruptPoolRefusal = psionicCorruptPoolRefusal({ isFreeUse, poolBefore, featureName, auto, playerName });
    if (corruptPoolRefusal) return corruptPoolRefusal;

    if (!isFreeUse && poolBefore <= 0) {
        // Economy-exhausted refusal leaves a campaign log row (every-automation-
        // logs constitution; W13=A fleet pattern via logFeatureRefusal — the
        // exhausted resource is the Psionic Energy pool, so the reason is the
        // existing no_psionic_energy token guardedMindHandler's psionic gate
        // carries, not the per-feature no_uses_remaining token; why mirrors the
        // popup's Short-or-Long-Rest copy).
        logFeatureRefusal(campaignName, {
            featureName,
            characterName: playerName,
            reason: 'no_psionic_energy',
            why: 'no Psionic Energy remaining (recharges on a Short or Long Rest).',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: `${featureName}: No Psionic Energy remaining. Recharges on a Short or Long Rest.`,
                automation: auto,
            },
        };
    }

    // No-fallback law (A3b die-guard wave): validate-first on the resolver's
    // die face BEFORE the roll — the die rolls the link duration on EVERY leg
    // (free use included), and a corrupt face rolls NaN hours. The helper
    // logged the defect loudly and returns null; the refusal rolls nothing,
    // spends nothing (neither spend face), grants nothing (no relink, no
    // stored-link write), and logs no row (developer guard: corrupt data is
    // not a feature face, so no W13=A row), zero writes. Sits below the pool
    // gates (their faces keep their ordering above) and above the FT-046
    // slice-then-latch commit.
    const resolvedDie = evaluateAutoExpression('psionic_energy_die', playerStats);
    const dieSize = resolveValidatedPsionicDie(resolvedDie, playerName);
    if (dieSize == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: `${featureName} could not be used — its Psionic Energy die is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    const dieRoll = Math.floor(Math.random() * dieSize) + 1;
    const hours = dieRoll;

    // FT-046 slice-then-latch idiom (owner ruling 2026-12-17, #466 sibling
    // confirmEncouragingSong; shape precedent confirmBolsteringPerformance in
    // tempHpBuffHandler.js): the ENTIRE mutation commit gates on a NON-EMPTY
    // target slice — BOTH spend faces (the free-use flag stamp AND the
    // psionicEnergy decrement), the relink grant, and the stored-link write.
    // A zero-target confirm spends nothing, grants nothing, revokes nothing;
    // only the honest ability_use row + popup commit (linkText 'no creatures
    // were linked', costText 'nothing expended').
    if (finalTargets.length > 0) {
        if (isFreeUse) {
            await setRuntimeValue(playerName, PSYCHIC_WHISPERS_FREE_KEY, true, campaignName);
        } else {
            await setRuntimeValue(playerName, 'psionicEnergy', poolBefore - 1, campaignName);
        }

        // Class A #1151 (S67): the retired `casting_time: auto?.casting_time ||
        // '1 action'` face is DELETED — INERT census: ZERO consumers read a buff
        // row's castingTime anywhere (the log-row entry.castingTime and the
        // metamagic pending.castingTime are separate lanes; the telepathic_speech
        // buff expiry is duration-driven). The buff row now carries buffToggle's
        // honest castingTime: '' mapping for the absent field.
        const buffAuto = {
            effect: 'telepathic_speech',
            duration: hoursLabel(hours),
        };

        relinkTelepathicTargets(playerName, featureName, buffAuto, finalTargets, campaignName);

        await setRuntimeValue(playerName, PSYCHIC_WHISPERS_TARGETS_KEY, [...finalTargets], campaignName);
    }

    return commitPsychicWhispersActivation({ isFreeUse, poolBefore, defaultMax, dieSize, dieRoll, hours, finalTargets, playerName, featureName, auto, campaignName });
}
