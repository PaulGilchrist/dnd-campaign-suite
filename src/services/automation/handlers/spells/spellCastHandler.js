import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getEmpoweredEvocationFeatures, getEmpoweredEvocationIntModifier } from '../../../../services/rules/spells/postCastRiderService.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Mantle of
// Majesty is CODE-STAMPED '1_minute' (this file's own authored duration literal,
// matching the 2024 College of Glamours feature text) ⇒ canonical parser ×10 ⇒
// {rounds:10, until:'combat'}. BACKSTOP ONLY — CONCENTRATION remains the primary
// ender (clearPendingExpirations, concentrationService.js:289, untouched); first
// seam wins.
const MANTLE_OF_MAJESTY_BACKSTOP_AUTHORED_DURATION = '1_minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

import { addExpiration } from '../../../rules/effects/expirations.js';
import storage from '../../../ui/storage.js';

function castLabels(auto) {
    const noConcLabel = auto.noConcentration ? ' Does not require Concentration.' : '';
    const durLabel = auto.duration ? ` Duration: ${auto.duration.replace('_', ' ')}.` : '';
    return { noConcLabel, durLabel };
}

// CLA-388: Wild Companion (Druid lv2, 2024) — "expend a spell slot or a use of
// Wild Shape to cast Find Familiar without Material components". Route to the
// WildCompanion chooser modal (registered in useCharActionsAutomation modalMap +
// CharActionModals render) so payment happens BEFORE the free-cast grant stamp.
// Refuse at both-zero with popup + wild_companion_refused log (CLA-359 shape).
function hasAnySpellSlotAvailable(playerStats, playerName, campaignName) {
    for (let lvl = 1; lvl <= 9; lvl++) {
        const slotKey = `spell_slots_level_${lvl}`;
        const max = playerStats.spellAbilities?.[slotKey] || 0;
        const stored = getRuntimeValue(playerName, slotKey, campaignName);
        const available = stored != null ? Number(stored) : max;
        if (available > 0) return true;
    }
    return false;
}

function resolveWildShapeMax(playerStats) {
    const tracked = playerStats._trackedResources?.wildShapeUses?.max;
    if (tracked) return tracked;
    const levelEntry = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    return (levelEntry ? levelEntry.wild_shape : 0) || 0;
}

async function handleWildCompanion(action, auto, playerStats, campaignName) {
    const playerName = playerStats.name;
    const anySlotAvailable = hasAnySpellSlotAvailable(playerStats, playerName, campaignName);
    const maxWS = resolveWildShapeMax(playerStats);
    const storedWS = getRuntimeValue(playerName, 'wildShapeUses', campaignName);
    const currentWS = storedWS != null ? Number(storedWS) : maxWS;

    if (!anySlotAvailable && currentWS <= 0) {
        const reason = 'Wild Companion requires expending a spell slot or a use of Wild Shape — none remaining.';
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'wild_companion_refused',
            name: action.name,
            description: `${action.name} refused — ${reason}`,
        }).catch((e) => { console.error('[spellCastHandler:log-error]', e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: reason,
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'wildCompanion',
        payload: { action, playerStats, campaignName },
    };
}

// Mantle of Majesty: set activeBuffs for concentration-gated free cast
async function handleMantleOfMajesty(action, auto, playerStats, campaignName) {
    const activeBuffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffsArray = Array.isArray(activeBuffs) ? activeBuffs : [];
    if (buffsArray.some(b => b.name === 'Mantle of Majesty')) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} is already active.`,
                automation: auto,
            },
        };
    }
    const newBuffs = [...buffsArray, { name: 'Mantle of Majesty', effect: 'mantle_of_majesty', duration: '1_minute' }];
    await setRuntimeValue(playerStats.name, 'activeBuffs', newBuffs, campaignName);
    addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
        { type: 'remove_active_buff', buffName: 'Mantle of Majesty' }
    ], campaignName, ...clauseDurationClock(MANTLE_OF_MAJESTY_BACKSTOP_AUTHORED_DURATION) });

    // Set concentration on combat summary so initiative tracker shows it
    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration
        // DC IS the caster's spell-save DC (the cached builder value), never an
        // invented formula. Class A (gated item 2): the retired
        // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row —
        // loud refusal + skip the stamp.
        const dc = playerStats.spellAbilities?.saveDc;
        if (!dc) {
            console.error('[spellCast] Mantle of Majesty: playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', playerStats.name);
        } else {
            addConcentration(combatSummary, playerStats.name, 'Mantle of Majesty', dc);
            storage.set('combatSummary', combatSummary, campaignName);
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        }
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} activated Mantle of Majesty. Command is now available as a free bonus action for 1 minute or until concentration ends.`,
    }).catch((e) => { console.error("[spellCast] Error:", e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} activated! Command is now available as a free bonus action for 1 minute or until concentration ends.`,
            automation: auto,
        },
    };
}

// fixpass#604 (head #18): the Channel-Divinity-expended claim is DATA-GATED —
// it renders ONLY on rows whose auto.resourceCost actually pays Channel
// Divinity; a no-cost row (the Star Map shape) gets the neutral grant copy
// instead. A popup must never claim a spend the state doesn't record — the
// same honest-copy law rechargeTextFor follows for recharge prose.
function channelDivinityClaimFor(auto) {
    if (auto.resourceCost === 'channel_divinity') return '<b>Channel Divinity expended.</b><br/>';
    return '';
}

async function activateWarGodsBlessing(action, auto, playerStats, campaignName) {
    if (!(auto.noConcentration && Array.isArray(auto.spell) && auto.spell.length > 1)) return null;
    await setRuntimeValue(playerStats.name, '_War_Gods_Blessing_active', true, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} activated ${action.name} for 1 minute. ${auto.spell.join(' and ')} can be cast without expending a spell slot or requiring Concentration.`,
    }).catch((e) => { console.error("[spellCast] Error:", e); });
    return {
        type: 'popup',
        payload: {
            html: `<b>${action.name}</b><br/>${action.description || ''}<br/><br/>${channelDivinityClaimFor(auto)}For 1 minute, you can cast <b>${auto.spell.join(' and ')}</b> without expending a spell slot. The spells do not require Concentration.<br/><br/><em>Open your spell sheet and cast them normally — no spell slot will be consumed.</em>`,
        },
    };
}

function resolveChannelDivinityMaxCharges(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    // B5-13 no-fallback guard (fixpass#1259): the retired `?? 2` default
    // FABRICATED 2 Channel Divinity uses on any row that authors none — levels
    // the book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd)
    // received a fake grant. Absent authorship is a corrupt row, not a grant:
    // loud console.error + honest refusal (max 0 → the exhaustion gate refuses
    // with no_channel_divinity_charges, zero writes). Never fabricate.
    if (authoredCharges == null) {
        console.error('[spellCastHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredCharges;
}

// Returns a popup response to return from handle, or null to continue the cast flow.
async function handleChannelDivinity(action, auto, playerStats, campaignName) {
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges');
    const maxCharges = resolveChannelDivinityMaxCharges(playerStats);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric channelDivinityCharges bucket coerces
    // to NaN through Number(), and `NaN <= 0` is FALSE — the gate below would
    // PASS and the spend line would write NaN−1 into the charge bucket. The
    // default leg is provably finite (authored charges, guarded to 0 when
    // absent — fixpass#1259), so non-finite can ONLY be a corrupt stored bucket. Refuse loudly naming the
    // defect with the leg's own popup, ZERO writes, no refusal-log row (a
    // corrupt store is NOT a uses-exhausted row). Finiteness, not typeof.
    if (!Number.isFinite(currentCharges)) {
        console.error('[spellCastHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): <feature-slug>_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    const newCharges = currentCharges - 1;
    await setRuntimeValue(playerStats.name, 'channelDivinityCharges', newCharges, campaignName);

    // War God's Blessing: state-based activation, not per-spell tracking
    const warGodPopup = await activateWarGodsBlessing(action, auto, playerStats, campaignName);
    if (warGodPopup) return warGodPopup;

    // Reset per-spell used flags when activating a channel divinity free_spell
    if (auto.perSpellTracking && auto.spell) {
        const spells = Array.isArray(auto.spell) ? auto.spell : [auto.spell];
        for (const sn of spells) {
            const usedKey = `_${action.name.replace(/\s+/g, '_')}_${sn.replace(/\s+/g, '_')}_used`;
            const freeKey = `_${action.name.replace(/\s+/g, '_')}_${sn.replace(/\s+/g, '_')}_freeCast`;
            await setRuntimeValue(playerStats.name, usedKey, null, campaignName);
            await setRuntimeValue(playerStats.name, freeKey, null, campaignName);
        }
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} activated ${action.name}, gaining free casts of ${spells.join(' or ')}. Channel Divinity charges: ${newCharges}.`,
        }).catch((e) => { console.error("[spellCast] Error:", e); });
    }

    return null;
}

async function handleUsesExpressionFreeCast(action, auto, playerStats, campaignName, spellName) {
    const { noConcLabel, durLabel } = castLabels(auto);
    const freeCastKey = `_${action.name.replace(/\s+/g, '_')}_freeCastCount`;
    const currentCount = Number(getRuntimeValue(playerStats.name, freeCastKey, campaignName) ?? auto.usesMax);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric free-cast counter coerces to NaN
    // through Number(), and `NaN <= 0` is FALSE — the gate below would PASS and
    // the spend line would write NaN−1 into the counter. Non-finite comes from
    // a corrupt stored counter or missing automation uses data — both data
    // defects; the default leg (auto.usesMax) is class/automation data. Refuse
    // loudly naming the defect with the leg's own popup, ZERO writes, no
    // refusal-log row. Finiteness, not typeof.
    if (!Number.isFinite(currentCount)) {
        console.error('[spellCastHandler] Refusing free cast — stored free-cast counter is not a finite number:', playerStats.name, freeCastKey)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No free casts remaining. Finish a Long Rest to regain them.',
                automation: auto,
            },
        };
    }

    if (currentCount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No free casts remaining. Finish a Long Rest to regain them.',
                automation: auto,
            },
        };
    }

    const newCount = currentCount - 1;
    await setRuntimeValue(playerStats.name, freeCastKey, newCount, campaignName);

    return {
        type: 'popup',
        payload: {
            html: `<b>${action.name}</b><br/>${action.description || ''}<br/><br/><b>Free cast of:</b> ${spellName} (${newCount} remaining).${noConcLabel}${durLabel}<br/><br/><em>Open your spell sheet and cast ${spellName} normally — no spell slot will be consumed.</em>`,
        },
    };
}

function rechargeTextFor(auto, fallback) {
    if (auto.recharge === 'short_rest') return 'Finish a Short Rest to regain them.';
    if (auto.recharge === 'short_or_long_rest') return 'Finish a Short or Long Rest to regain them.';
    return fallback;
}

async function handleUsesRechargeFreeCast(action, auto, playerStats, campaignName, spellName) {
    const { noConcLabel, durLabel } = castLabels(auto);
    const freeCastKey = `_${action.name.replace(/\s+/g, '_')}_freeCastCount`;
    const currentCount = Number(getRuntimeValue(playerStats.name, freeCastKey, campaignName) ?? auto.uses);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric free-cast counter coerces to NaN
    // through Number(), and `NaN <= 0` is FALSE — the gate below would PASS and
    // the spend line would write NaN−1 into the counter. Non-finite comes from
    // a corrupt stored counter or missing automation uses data — both data
    // defects; the default leg (auto.uses) is class/automation data. Refuse
    // loudly naming the defect with the leg's own popup, ZERO writes, no
    // refusal-log row. Finiteness, not typeof.
    if (!Number.isFinite(currentCount)) {
        console.error('[spellCastHandler] Refusing free cast — stored free-cast counter is not a finite number:', playerStats.name, freeCastKey)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No free casts remaining. ${rechargeTextFor(auto, 'Finish a Long Rest to regain them.')}`,
                automation: auto,
            },
        };
    }

    if (currentCount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No free casts remaining. ${rechargeTextFor(auto, 'Finish a Long Rest to regain them.')}`,
                automation: auto,
            },
        };
    }

    const newCount = currentCount - 1;
    await setRuntimeValue(playerStats.name, freeCastKey, newCount, campaignName);

    return {
        type: 'popup',
        payload: {
            html: `<b>${action.name}</b><br/>${action.description || ''}<br/><br/><b>Free cast of:</b> ${spellName} (${newCount} remaining).${noConcLabel}${durLabel}<br/><br/><em>Open your spell sheet and cast ${spellName} normally — no spell slot will be consumed.</em>`,
        },
    };
}

async function handleMultiSpellFreeCast({ action, auto, playerStats, campaignName, spellNames, spellLabel }) {
    const { noConcLabel, durLabel } = castLabels(auto);

    if (auto.perSpellTracking) {
        const availableSpells = [];
        for (const sn of spellNames) {
            const usedKey = `_${action.name.replace(/\s+/g, '_')}_${sn.replace(/\s+/g, '_')}_used`;
            const used = getRuntimeValue(playerStats.name, usedKey, campaignName);
            if (!used) {
                const freeKey = `_${action.name.replace(/\s+/g, '_')}_${sn.replace(/\s+/g, '_')}_freeCast`;
                const stored = getRuntimeValue(playerStats.name, freeKey, campaignName);
                if (!stored) {
                    await setRuntimeValue(playerStats.name, freeKey, true, campaignName);
                }
                availableSpells.push(sn);
            }
        }

        if (availableSpells.length === 0) {
            const rechargeText = rechargeTextFor(auto, 'Finish a Long Rest to regain them.');
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `All spells from this feature have been used. ${rechargeText}`,
                    automation: auto,
                },
            };
        }

        return {
            type: 'popup',
            payload: {
                html: `<b>${action.name}</b><br/>${action.description || ''}<br/><br/><b>Available free casts:</b> ${availableSpells.join(', ')}<br/><br/><em>Open your spell sheet and cast one — no spell slot will be consumed.</em>`,
            },
        };
    }

    const freeCastKey = `_${action.name.replace(/\s+/g, '_')}_freeCast`;
    const storedSpells = getRuntimeValue(playerStats.name, freeCastKey, campaignName);
    if (!storedSpells) {
        await setRuntimeValue(playerStats.name, freeCastKey, spellNames, campaignName);
    }

    return {
        type: 'popup',
        payload: {
            html: `<b>${action.name}</b><br/>${action.description || ''}<br/><br/>${channelDivinityClaimFor(auto)}You can now cast <b>${spellLabel}</b> without expending a spell slot.${noConcLabel}${durLabel}<br/><br/><em>Open your spell sheet and cast ${spellLabel} normally — no spell slot will be consumed.</em>`,
        },
    };
}

async function lookupSpellData(playerStats, spellName) {
    const knownSpell = (playerStats.spellAbilities?.spells || []).find(s => s.name === spellName);
    if (knownSpell) return knownSpell;
    try {
        const spellsUrl = playerStats.rules === '2024' ? '/data/2024/spells.json' : '/data/spells.json';
        const response = await fetch(spellsUrl);
        const allSpells = await response.json();
        return allSpells.find(s => s.name === spellName);
    } catch (error) { console.warn('[spellCastHandler] Spell not found in spell data:', error); }
    return null;
}

// fix#1468(a) guard mirror (#68 census 2026-12-14): missing passives DEGRADE loud,
// never die — pre-fix the unguarded selector throw (postCastRiderService.js:243-246)
// killed the whole free-cast automation lane (no roll, no popup) for any caster whose
// automation.passives is absent (the #68 live-captured face). Zero-term degrade: the
// EE adder is forfeited, the spell rolls its raw formula. The canonical resolver
// (damageCalculation.js:51 resolveEmpoweredEvocationIntMod) is not exported, so this
// mirrors the #68 guard shape locally per the census directive. Signed fold: the
// caller's gate is `!== 0`, never `> 0` (damageCalculation-cla120.test.js T4).
function resolveEmpoweredEvocationIntMod(playerStats) {
    const passives = playerStats.automation?.passives;
    if (passives == null) {
        console.error('[spellCastHandler] empoweredEvocationPassives: playerStats.automation.passives is missing');
        return 0;
    }
    const hasEmpoweredEvoc = getEmpoweredEvocationFeatures(playerStats).length > 0;
    return hasEmpoweredEvoc ? getEmpoweredEvocationIntModifier(playerStats) : 0;
}

// The first-key (lowest slot level) damage formula — the canonical extraction
// shared by buildSpellDamageRoll and handle()'s corrupt-row guard (single
// source of truth; the septet's "uses the lowest listed slot level" semantics
// live here).
function firstSlotDamageFormula(spellData) {
    const slotDmg = spellData?.damage?.damage_at_slot_level;
    return slotDmg ? slotDmg[Object.keys(slotDmg)[0]] : null;
}

// No-fallback law (charter Class A — the searingVengeanceHandler
// resolveAutomationDamageType / guardianOfFaithHandler isAuthoredText family):
// the spell row's authored damage type, null when absent/corrupt — the caller
// refuses loudly, never fabricates. Census (2026-12-22): both rulesets author
// the type on every formula-bearing row. The lone historical exception — 5e
// Prismatic Spray's typeless formula (seven rays, seven types — no single type
// exists) — was RETIRED by fixpass #1145's B4 sub-option-damage schema: the
// row joined the 2024 twin's prismatic_spray automation lane (per-ray types
// resolved in prismaticSprayHandler) and its typeless damage face retired to
// null. ZERO typeless formula rows remain in the spell DB, so a formula-bearing
// row without a type is corrupt-only (the guard stays as the corrupt-row
// backstop — the no-fallback law is not retired).
function resolveSpellDamageType(spellData) {
    const damageType = spellData?.damage?.damage_type;
    return typeof damageType === 'string' && damageType.trim() !== '' ? damageType : null;
}

function buildSpellDamageRoll(spellName, spellData, playerStats) {
    if (!spellData?.damage) return null;
    const formula = firstSlotDamageFormula(spellData);
    if (!formula) return null;

    const empEvocIntMod = resolveEmpoweredEvocationIntMod(playerStats);
    const spellSchool = (spellData.school || '').toLowerCase();
    const isEvocation = spellSchool === 'evocation';
    // CLA-120: idempotent fold — never stack a second [Empowered Evocation] term.
    // fix#1468(a): `!== 0` so a negative INT mod still folds ('1d10 - 1 [Empowered
    // Evocation]' — diceRoller.js:87 parses [+-]\d+ modifier segments only, so the
    // negative face renders ' - N' via Math.abs); the no-feature face returns 0 from
    // the resolver, so the old hasEmpoweredEvoc conjunct folds into the scalar.
    const shouldApplyEmpoweredEvoc = isEvocation && empEvocIntMod !== 0 && !formula.includes('[Empowered Evocation]');

    const resolvedFormula = shouldApplyEmpoweredEvoc
        ? `${formula} ${empEvocIntMod > 0 ? '+' : '-'} ${Math.abs(empEvocIntMod)} [Empowered Evocation]`
        : formula;
    const result = rollExpression(resolvedFormula);
    if (!result) return null;

    return {
        type: 'roll',
        payload: {
            rollType: 'damage',
            name: spellName,
            formula: resolvedFormula,
            total: result.total,
            rolls: result.rolls,
            modifier: result.modifier,
            contextConfig: {
                // Validated at handle()'s corrupt-row guard (Class A — the
                // retired `|| 'Radiant'` tail fabricated a type into the roll
                // payload for rows that lack one); never a fabricated default
                // here.
                damageType: spellData.damage.damage_type,
                attackerName: playerStats.name,
            },
        },
    };
}

async function grantFreeCastPopup({ action, auto, playerStats, campaignName, spellName, spellNames }) {
    const { noConcLabel, durLabel } = castLabels(auto);
    const freeCastKey = `_${action.name.replace(/\s+/g, '_')}_freeCast`;
    const storedSpells = getRuntimeValue(playerStats.name, freeCastKey, campaignName);
    if (!storedSpells) {
        await setRuntimeValue(playerStats.name, freeCastKey, spellNames, campaignName);
    }

    return {
        type: 'popup',
        payload: {
            html: `<b>${action.name}</b><br/>${action.description || ''}<br/><br/><b>Free cast of:</b> ${spellName}${noConcLabel}${durLabel}`,
        },
    };
}

function isMantleOfMajestyCast(action, auto) {
    return action.name === 'Mantle of Majesty' && auto.type === 'free_spell' && !!auto.concentration;
}

// Counter-based free cast routes, evaluated in original order.
const FREE_CAST_ROUTES = [
    // uses_expression (counter-based free casts, e.g. "WIS modifier_min_1")
    { match: (auto) => auto.uses_expression && auto.usesMax, run: handleUsesExpressionFreeCast },
    // plain uses + recharge (fixed counter-based free casts, e.g. Paladin's Smite uses: 1, recharge: long_rest)
    { match: (auto) => auto.uses != null && auto.recharge && !auto.uses_expression, run: handleUsesRechargeFreeCast },
];

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    // fixpass#600 (Q3): auto.spell is a string on single-spell autos, an ARRAY
    // on multi-spell autos (live: HexWarlock Shadow Magic ['False Life',
    // 'Invisibility'] on the uses route; Star Map ['Guidance','Guiding Bolt'],
    // builder-enriched with usesMax, onto the uses_expression route). The raw
    // array fell through the producers' template literals as JS toString —
    // 'False Life,Invisibility' (comma, NO space). Normalize to the spaced
    // free-cast label: the SAME join(' or ') the multi lane composes as
    // spellLabel below — free-cast copy where the caster casts ONE of them
    // ("cast X or Y normally"); ' and ' is War God's Blessing's
    // simultaneous-cast idiom (activateWarGodsBlessing), not this label.
    // Single-element arrays normalize to their own name (byte-identical copy;
    // the lookup below now matches the name instead of silently failing).
    const spellName = Array.isArray(auto.spell)
        ? auto.spell.join(' or ')
        : (auto.spell || action.name);

    if (auto.resourceCost === 'wild_companion') {
        return handleWildCompanion(action, auto, playerStats, campaignName);
    }

    if (isMantleOfMajestyCast(action, auto)) {
        return handleMantleOfMajesty(action, auto, playerStats, campaignName);
    }

    if (auto.resourceCost === 'channel_divinity') {
        const channelResult = await handleChannelDivinity(action, auto, playerStats, campaignName);
        if (channelResult) return channelResult;
    }

    // For multi-spell automation, use auto.spell array directly; otherwise use resolved spellName
    const spellNames = Array.isArray(auto.spell) ? auto.spell : [spellName];
    const spellLabel = spellNames.join(' or ');

    const freeCastRoute = FREE_CAST_ROUTES.find(route => route.match(auto));
    if (freeCastRoute) {
        return freeCastRoute.run(action, auto, playerStats, campaignName, spellName);
    }

    if (spellNames.length > 1) {
        return handleMultiSpellFreeCast({ action, auto, playerStats, campaignName, spellNames, spellLabel });
    }

    const spellData = await lookupSpellData(playerStats, spellName);

    // No-fallback law (charter Class A — the searingVengeance/guardianOfFaith
    // `|| 'Radiant'` family): a spell row carrying a damage formula but no
    // damage_type is corrupt — the retired `damage_type || 'Radiant'` tail in
    // buildSpellDamageRoll laundered a fabricated type into the roll payload's
    // contextConfig.damageType (downstream resistance resolution). Census
    // (2026-12-22): of 735 spell rows across both rulesets, every
    // formula-bearing row authors the type. The lone historical exception —
    // 5e Prismatic Spray's typeless formula (seven rays, seven types — no
    // single type exists) — was RETIRED by fixpass #1145's B4
    // sub-option-damage schema (the row joined the 2024 twin's
    // prismatic_spray automation lane; its typeless damage face retired to
    // null). ZERO typeless formula rows remain, so this face is corrupt-only:
    // refuse loudly BEFORE the roll with the press-facing refusal shape (popup
    // + refusal row, the searingVengeance confirm-lane precedent), zero
    // fabricated writes — no dice, no free-cast stamp.
    if (firstSlotDamageFormula(spellData) && !resolveSpellDamageType(spellData)) {
        console.error('[spellCastHandler] Refusing free cast — spell row carries a damage formula but no damage_type (never fabricate):', spellName);
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'damage_type_missing',
            why: `the damage type of spell '${spellName}' could not be resolved`,
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the damage type of spell '${spellName}' could not be resolved. Nothing rolled.`,
                automation: auto,
            },
        };
    }

    const damageRoll = buildSpellDamageRoll(spellName, spellData, playerStats);
    if (damageRoll) return damageRoll;

    return grantFreeCastPopup({ action, auto, playerStats, campaignName, spellName, spellNames });
}
