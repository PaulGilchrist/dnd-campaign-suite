import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { createSaveListener, buildSaveDc } from '../../common/savePrompt.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { findLastAttack, rollbackSpellEffects } from '../../common/damageRollback.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
const SPELL_THIEF_BLOCK_KEY = 'spellThiefBlocked';
const SPELL_THIEF_STOLEN_KEY = 'spellThiefStolen';
const SPELL_THIEF_BLOCKED_LIST_KEY = '_spellThiefBlockedList';
const SPELL_THIEF_STOLEN_LIST_KEY = '_spellThiefStolenList';
const SPELL_THIEF_CASTER_BLOCK_KEY = '_spellThiefCasterBlock';

// CLA-325: monster-card cast stamps carry the MONSTER action label ("3. Frost Ray"),
// not a spells.json name — strip the leading action number so block keys, the stolen
// list and the spellCalc2024 injection (which resolves against allSpells) all agree.
export function normalizeStolenSpellName(name) {
    return String(name || '').replace(/^\d+\.\s*/, '').trim();
}

function getBlockedSpellKey(casterName, spellName) {
    return `${SPELL_THIEF_BLOCK_KEY}_${casterName}_${spellName}`;
}

function getStolenSpellKey(casterName, spellName) {
    return `${SPELL_THIEF_STOLEN_KEY}_${casterName}_${spellName}`;
}

async function addBlockedSpell(thiefName, casterName, spellName, campaignName) {
    await setRuntimeValue(thiefName, getBlockedSpellKey(casterName, spellName), true, campaignName);
    const list = getRuntimeValue(thiefName, SPELL_THIEF_BLOCKED_LIST_KEY, campaignName);
    const entries = list ? JSON.parse(list) : [];
    if (!entries.some(e => e.casterName === casterName && e.spellName === spellName)) {
        entries.push({ casterName, spellName });
        await setRuntimeValue(thiefName, SPELL_THIEF_BLOCKED_LIST_KEY, JSON.stringify(entries), campaignName);
    }

    const casterList = getRuntimeValue(casterName, SPELL_THIEF_CASTER_BLOCK_KEY, campaignName);
    const casterEntries = casterList ? JSON.parse(casterList) : [];
    if (!casterEntries.some(e => e.thiefName === thiefName && e.spellName === spellName)) {
        casterEntries.push({ thiefName, spellName });
        await setRuntimeValue(casterName, SPELL_THIEF_CASTER_BLOCK_KEY, JSON.stringify(casterEntries), campaignName);
    }
}

async function addStolenSpell(playerName, casterName, spellName, campaignName) {
    await setRuntimeValue(playerName, getStolenSpellKey(casterName, spellName), true, campaignName);
    const list = getRuntimeValue(playerName, SPELL_THIEF_STOLEN_LIST_KEY, campaignName);
    const entries = list ? JSON.parse(list) : [];
    if (!entries.some(e => e.casterName === casterName && e.spellName === spellName)) {
        entries.push({ casterName, spellName });
        await setRuntimeValue(playerName, SPELL_THIEF_STOLEN_LIST_KEY, JSON.stringify(entries), campaignName);
    }
}

function resolveStolenSpellName(action, attackEvent) {
    return normalizeStolenSpellName(action.spellName || attackEvent.attackName || attackEvent.damageName || 'unknown spell');
}

// fixpass#18 NaN-GATE validate-first gate for Spell Thief's uses bucket. Returns
// the refusal popup when the bucket is corrupt (non-finite) or exhausted, null
// when a use is available. EXTRACTED from handle() to keep it decision-neutral
// under the complexity ratchet (#295 law) — the NaN-GATE validate-first guard
// adds a refusal path the ratchet-capped handle() cannot carry inline.
// Behaviour-preserving: both popups are byte-identical to the inline form.
function gateSpellThiefUses({ featureName, auto, storedUses, currentUses, playerName, usesKey }) {
    const noUsesPopup = {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName} has no uses remaining. Recharges after a Long Rest.`,
            automation: auto,
        },
    };
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric uses bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the exhaustion gate below would PASS and
    // the decrement would write NaN into the runtime store. Refuse loudly naming
    // the defect, ZERO writes. Finite faces untouched — finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error('[spellThiefHandler] Refusing uses spend — stored uses bucket is not a finite number:', playerName, usesKey, storedUses);
        return noUsesPopup;
    }
    if (currentUses <= 0) {
        return noUsesPopup;
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Spell Thief';

    const usesKey = getRuntimeUsesKey(featureName);
    const storedUses = getRuntimeValue(playerName, usesKey);
    const currentUses = storedUses != null ? Number(storedUses) : 1;

    const usesRefusal = gateSpellThiefUses({ featureName, auto, storedUses, currentUses, playerName, usesKey });
    if (usesRefusal) return usesRefusal;

    // CLA-325: trigger gate (mirrors the Counterspell reaction gate and the
    // CLA-315 Slow Fall refusal pattern) — the Reaction may only be taken
    // immediately after a SPELL cast by ANOTHER creature that targeted the thief.
    // Refusals spend nothing and log to the campaign log.
    // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
    // the hand-rolled spell_thief_refused row (name: not abilityName:, no machine
    // reason, no 'Nothing spent.') is replaced by the fleet logFeatureRefusal row
    // — popups stay byte-identical; every gate sits BEFORE the uses spend below.
    const refuse = (popupText, reason, why) => {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason, why });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: popupText,
                automation: auto,
            },
        };
    };

    const cs = await getCombatContext(campaignName);
    if (!cs) {
        return refuse(`${featureName} requires an active combat. Select a creature in combat and try again.`, 'no_active_combat', 'requires an active combat — select a creature in combat and try again.');
    }

    // Intentional non-attack reader — ungated per ruling 2026-12-19 :1119.
    // Feature text (2024 classes.json): "Immediately after a creature casts a spell
    // targeting you or including you in its area, take Reaction…" — the trigger is
    // a SPELL CAST, not an attack roll. This lane already carries its own event-class
    // gate (isSpellOrigin below: rollType 'spell-save' / isSpellDamage /
    // saveType+saveDc), so the #803 attack-only rollType gate does NOT apply.
    const lastAttack = await findLastAttack(campaignName);
    const attackEvent = lastAttack.attackEvent;
    if (!attackEvent) {
        return refuse(`${featureName} — no recent spell cast to respond to.`, 'no_recent_spell', 'no recent spell cast to respond to.');
    }

    if (!isSpellOrigin(attackEvent)) {
        return refuse(`${featureName} — the most recent attack was not a spell cast. No spell to steal.`, 'not_a_spell', 'the most recent attack was not a spell cast — no spell to steal.');
    }

    const casterName = action.casterName || attackEvent.attackerName || null;
    if (!casterName) {
        return refuse(`${featureName} — could not identify the spellcaster.`, 'caster_unidentified', 'could not identify the spellcaster.');
    }
    if (casterName === playerName) {
        return refuse(`${featureName} responds to another creature's spell — you cannot steal from yourself.`, 'own_spell', 'responds to another creature\'s spell — you cannot steal from yourself.');
    }

    if (!didTargetThief(attackEvent, playerName)) {
        return refuse(`${featureName} — the most recent spell did not target you.`, 'not_target_of_last_attack', 'the most recent spell did not target you.');
    }

    const casterCreature = cs.creatures?.find(c => c.name === casterName);
    if (!casterCreature) {
        return refuse(`${featureName} — ${casterName} is not in combat.`, 'caster_not_in_combat', `${casterName} is not in combat.`);
    }
    const isMonsterCaster = casterCreature.type !== 'player';

    const spellName = resolveStolenSpellName(action, attackEvent);

    const saveDc = buildSaveDc(auto, playerStats);

    // Backlog fix-then-pin (run2#1749): the prompt/success/failure descriptions
    // below render the automation's save ability — the stock row (2024
    // classes.json Spell Thief, saveType INT) renders byte-identically.
    // No-fallback law (charter Class A — item 26 self-adjudication 2026-12-22,
    // fixpass#1216 S134; executes the #1166 §4 owner-short-list prescription):
    // the retired `|| 'INT'` tail fabricated INT for ANY automation row that
    // lost saveType, and the run2#1749 pin ("missing automation.saveType
    // defaulting to INT") blessed that fabrication. Census: the sole disk row
    // (public/data/2024/classes.json Spell Thief — 2024-only feature) AUTHORS
    // saveType "INT", so the tail was corrupt-only. A row without one refuses
    // loudly: console.error + the fleet refusal row + popup, ZERO writes —
    // before the save listener, the use row, and the uses spend (W13=A
    // player-facing row-corrupt refusal, the S94a precedent). The proven value
    // rides through to logThiefSave, whose own second tail is retired with it.
    if (!auto.saveType) {
        console.error('[spellThiefHandler] Refusing — automation row carries no saveType (never fabricate):', action);
        return refuse(`${featureName} — the automation row defines no saving throw.`, 'saveType_missing', 'the automation row defines no saving throw.');
    }
    const saveType = auto.saveType;

    const { promise } = createSaveListener(campaignName, {
        targetName: casterName,
        saveType,
        saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} — ${casterName} must make ${saveType} save (DC ${saveDc}) or lose the spell.`,
    }).catch((e) => { console.error("[spellThief] Error:", e); });

    const saveResult = await promise;
    const success = saveResult.success;

    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

    logThiefSave({ campaignName, featureName, playerName, casterName, saveDc, saveType, saveResult, success });

    const resultDescription = await resolveThiefSaveOutcome({
        success, attackEvent, cs, campaignName, featureName, playerName, casterName, spellName, saveDc, saveType, isMonsterCaster,
    });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: resultDescription,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — save resolved + uses spent (committed use); charges the reaction
    };
}

async function resolveThiefSaveOutcome({ success, attackEvent, cs, campaignName, featureName, playerName, casterName, spellName, saveDc, saveType, isMonsterCaster }) {
    if (success) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${casterName} succeeded on ${saveType} save (DC ${saveDc}). ${featureName} has no effect.`,
        }).catch((e) => { console.error("[spellThief] Error:", e); });
        return `${casterName} succeeded on ${saveType} save (DC ${saveDc}). ${featureName} has no effect.`;
    }

    const negationNote = await stealSpell({ attackEvent, cs, campaignName, featureName, playerName, casterName, spellName, saveDc, saveType, isMonsterCaster });
    return `${casterName} failed ${saveType} save (DC ${saveDc}). Spell negated.${negationNote} ${playerName} steals ${spellName} for 8 hours.`;
}

// Spell-origin: PC spell pipeline stamps rollType 'spell-save'; monster-card
// save attacks stamp isSpellDamage (CLA-324) or a saveType/saveDc pair.
function isSpellOrigin(attackEvent) {
    return attackEvent.rollType === 'spell-save'
        || attackEvent.isSpellDamage === true
        || (attackEvent.saveDc != null && !!attackEvent.saveType);
}

function didTargetThief(attackEvent, playerName) {
    return attackEvent.targetName === playerName
        || (attackEvent.affectedTargets || []).includes(playerName);
}

// fixpass#1216 S134: the roll-log row consumes the handle()-level
// validate-first-PROVEN saveType (threaded by the caller) — the second
// `auto.saveType || 'INT'` fabrication site is retired with the first; there
// is exactly ONE saveType derivation in this lane, and it refuses first.
function logThiefSave({ campaignName, featureName, playerName, casterName, saveDc, saveType, saveResult, success }) {
    addEntry(campaignName, {
        type: 'roll',
        name: featureName,
        characterName: playerName,
        rollType: 'save-damage',
        targetName: casterName,
        saveDc,
        saveType,
        saveResult: success ? 'success' : 'failure',
        total: saveResult.total ?? 0,
        rolls: [saveResult.roll ?? 0],
        bonus: saveResult.saveBonus ?? 0,
        formula: `1d20${saveResult.saveBonus !== 0 ? '+' + saveResult.saveBonus : ''}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[spellThief] Error:", e); });
}

// CLA-325: "negate spell" — retroactively roll back the cast's damage,
// conditions and target effects via the verified Counterspell consumer
// (rollbackSpellEffects works off the monster-card / spell-save lastAttack
// stamps, same retroactive-negation model as Shield / Illusory Self).
async function stealSpell({ attackEvent, cs, campaignName, featureName, playerName, casterName, spellName, saveDc, saveType, isMonsterCaster }) {
    const rolledBack = await rollbackSpellEffects(attackEvent, campaignName, featureName, cs);

    let negationNote = '';
    if (rolledBack.damageHealed > 0 || rolledBack.conditionsRemoved.length > 0 || rolledBack.effectsRemoved > 0) {
        negationNote = ` ${rolledBack.damageHealed} HP restored, ${rolledBack.conditionsRemoved.length} condition(s) and ${rolledBack.effectsRemoved} effect(s) rolled back.`;
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${featureName} negated '${spellName}' — ${rolledBack.damageHealed} HP restored, ${rolledBack.conditionsRemoved.length} condition(s) removed, ${rolledBack.effectsRemoved} target effect(s) cleared.`,
        }).catch((e) => { console.error("[spellThief] Error:", e); });
    }

    await addBlockedSpell(playerName, casterName, spellName, campaignName);
    await addStolenSpell(playerName, casterName, spellName, campaignName);

    // CLA-325 (e) — advisory model (owner decision 2026-09-07): the caster-block key
    // is recorded and IS enforced on player spell lists (spellCalc2024 filters them),
    // but there is no monster-path consumer — a blocked MONSTER recasting the stolen
    // spell is GM-enforced, not engine-enforced. The log states this honestly.
    const blockNote = isMonsterCaster
        ? ` ${casterName} is blocked from recasting ${spellName} for 8 hours (recorded; GM-enforced for monsters).`
        : ` ${casterName} cannot cast ${spellName} for 8 hours.`;

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${casterName} failed ${saveType} save (DC ${saveDc}). Spell negated.${negationNote} ${playerName} steals ${spellName} for 8 hours.${blockNote}`,
    }).catch((e) => { console.error("[spellThief] Error:", e); });

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    return negationNote;
}

export function isBlockedBySpellThief(playerName, casterName, spellName) {
    const blockedKey = getBlockedSpellKey(casterName, spellName);
    const blocked = getRuntimeValue(playerName, blockedKey);
    return blocked === true;
}

export function hasStolenSpell(playerName, casterName, spellName) {
    const stolenKey = getStolenSpellKey(casterName, spellName);
    const stolen = getRuntimeValue(playerName, stolenKey);
    return stolen === true;
}
