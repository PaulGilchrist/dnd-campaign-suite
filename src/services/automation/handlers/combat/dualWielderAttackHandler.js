import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';

// FT-104: Dual Wielder (2024 feats.json, Enhanced Dual Wielding) — exactly
// ONE extra attack as a Bonus Action on your own turn with a different melee
// weapon lacking Two-Handed, damage dice only (+magic), once per turn.
// Was mis-routed to the monk Flurry handler (bonus_attacks → 3 Unarmed
// attacks copied from attacks[0]). Mirrors the verified CLA-393
// (Wrath of the Sea) gate shape and the verified CLA-382/CLA-399
// (bonusActionAttackHandler) attack_roll leg shape.
const USED_ROUND_KEY = '_DualWielder_UsedRound';
const DW_ROW_NAME = 'Dual Wielder Extra Attack';

// No-fallback law (charter Class A) — the #1045-family row validator (the
// bonusActionAttackHandler.js:26-28 house idiom): a valid attack row's string
// faces (damage type) must be present and non-blank; a corrupt/absent face
// refuses, never fabricates a default.
function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim() !== '';
}

function refusalPopup(action, reason) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type,
            description: reason,
            automation: action.automation,
        },
    };
}

async function logRefusal(action, playerName, campaignName, reason) {
    await addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'dual_wielder_refused',
        name: action.name,
        description: `${action.name} refused — ${reason}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[dualWielderAttackHandler:log-error]', e); });
}

// FT-104: the off-hand melee attack row built by attackCalc2024
// (weaponType gate + different-weapon + non-Two-Handed enforced at build).
function pickDualWielderRow(playerStats) {
    return (playerStats.attacks || []).find(a =>
        a.name === DW_ROW_NAME && a.weaponType === 'melee'
        && !(a.properties || []).some(p => String(p).toLowerCase() === 'two-handed')
    ) || null;
}

// Returns { reason } on refusal, { csFresh, currentRound, dwRow, target } on pass.
async function checkGates(action, playerStats, campaignName) {
    const playerName = playerStats.name;

    // CLA-371/CLA-393: fresh combat context for the turn gate + round latch;
    // getCurrentCombatRound MUST thread campaignName (playbook §31).
    const csFresh = await getCombatContext(campaignName);
    if (!csFresh) {
        return { reason: `No combat context found. Cannot use ${action.name}.` };
    }

    const currentRound = getCurrentCombatRound(campaignName);

    // Gate 1 — once-per-turn latch (cleared at round wrap in initiative.jsx
    // + navigationHandlers PLAYER_ROUND_LATCH_KEYS). W11(a) single-shape read.
    const usedRound = getRuntimeValue(playerName, USED_ROUND_KEY, campaignName)?.round;
    if (usedRound === currentRound) {
        return { reason: 'Once per turn — the Dual Wielder extra attack has already been used this round.' };
    }

    // Gate 2 — own turn only ("later on the same turn" is your own turn).
    // Turn-walk authority is __initiative__.lastAppliedTurnStartCreature
    // ("<round>:<name>", §MN-007) — cs.activeCreatureName is a stale mirror.
    const gate = getRuntimeValue('__initiative__', 'lastAppliedTurnStartCreature', campaignName) || csFresh.activeCreatureName;
    const ownerName = String(gate || '').includes(':') ? String(gate).split(':').slice(1).join(':') : (gate || '');
    if (ownerName && ownerName !== playerName) {
        return { reason: `It is ${ownerName}'s turn — Enhanced Dual Wielding is a Bonus Action on your own turn.` };
    }

    // Gate 3 — an off-hand melee weapon must be wielded (row from the sheet).
    const dwRow = pickDualWielderRow(playerStats);
    if (!dwRow) {
        return { reason: 'You must be wielding two melee weapons (the second lacking the Two-Handed property, at least one Light).' };
    }
    const target = getTargetFromAttacker(csFresh, playerName);
    if (!target?.name) {
        return { reason: 'No target selected — set the Target dropdown on your initiative card first.' };
    }

    return { csFresh, currentRound, dwRow, target };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const playerName = playerStats.name;

    const gates = await checkGates(action, playerStats, campaignName);
    if (gates.reason) {
        await logRefusal(action, playerName, campaignName, gates.reason);
        return refusalPopup(action, gates.reason);
    }
    const { currentRound, dwRow, target } = gates;

    // No-fallback law (charter Class A — the #1045/#1098 attack-lane family,
    // the bonusActionAttackHandler weapon-row guard's twin): every attack row
    // the builders author carries damageType (equipment.json census
    // 2026-12-22: every weapon declares damage_type; the DW off-hand row
    // derives it at attackCalc2024 buildDualWielderAttack), so a typeless DW
    // row is corrupt-only. The retired `|| 'Slashing'` payload tail would have
    // fabricated a type into the attack payload (resistance resolution +
    // damage log/popup). Validate-first LOUD refusal BEFORE any write (the
    // once-per-turn latch stamp and the ability_use entry below never run),
    // zero writes, no refusal-log row (refusalLog.js:7-8 W13-A — a corrupt
    // row is NOT a feature-refusal row; console-only; the owner overrode the
    // earlier "the lane's one refusal channel is honest for it" design that
    // rode this face through the dual_wielder_refused row).
    if (!isNonEmptyString(dwRow.damageType)) {
        console.error('[dualWielderAttackHandler] Refusing — the Dual Wielder row carries no damageType (a fabricated damage type is forbidden):', playerStats.name, dwRow);
        return refusalPopup(action, `${action.name} could not be used — its Dual Wielder attack row carries no damage type. Nothing was spent.`);
    }

    // No-fallback law (charter Class A — the bonusActionAttackHandler
    // weapon-row guard's twin, fixpass#1052 sibling faces): the
    // `hitBonus ?? (playerStats.proficiency || 0)` tail is DELETED —
    // buildDualWielderAttack (attackCalc2024.js) always stamps hitBonus
    // (ability modifier + proficiency + magic bonus), so a DW row missing
    // it is corrupt-only: the tail laundered raw proficiency (no ability
    // modifier) into a fabricated to-hit that reaches the attack_roll
    // verdict (d20 + bonus vs AC → hit/miss + hp_change + log).
    // Finiteness, not typeof — a legal 0 bonus rides through untouched.
    // Validate-first LOUD refusal BEFORE any write (the once-per-turn
    // latch stamp, the ability_use entry, and the attack_roll below never
    // run), zero writes, no refusal-log row (refusalLog.js:7-8 W13-A — a
    // corrupt row is NOT a feature-refusal row; console-only).
    if (!Number.isFinite(dwRow.hitBonus)) {
        console.error('[dualWielderAttackHandler] Refusing — the Dual Wielder row carries no usable hitBonus (a fabricated to-hit is forbidden):', playerStats.name, dwRow);
        return refusalPopup(action, `${action.name} could not be used — its Dual Wielder attack row carries no usable hit bonus. Nothing was spent.`);
    }

    // CLA-371: serialize the latch — awaited stamp BEFORE the attack resolves
    // so a second same-round click reads the stamped round and is refused.
    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(playerName, USED_ROUND_KEY, { round: currentRound, activeCreature: playerName }, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${action.name} — one Bonus Action off-hand ${dwRow.weaponName || 'melee weapon'} attack on ${target.name} (damage dice only, no ability modifier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[dualWielderAttackHandler:log-error]', e); });

    // Verified CLA-399 attack_roll leg: single adjudicated attack vs the armed
    // target via the shared attack pipeline (rolls, hit/miss, hp_change).
    return {
        type: 'attack_roll',
        payload: {
            attack: {
                name: `${DW_ROW_NAME} (${dwRow.weaponName || 'Off-Hand'})`,
                type: 'Bonus Action',
                range: dwRow.range ?? 5,
                // Validated above (Class A — a row missing hitBonus refuses
                // before any write; never a fabricated to-hit here).
                hitBonus: dwRow.hitBonus,
                damage: dwRow.damage,
                // Validated above (Class A — a typeless DW row refuses before
                // any write; never a fabricated default here).
                damageType: dwRow.damageType,
                autoDamageFormula: dwRow.damage,
                autoDamageName: `${DW_ROW_NAME} (${dwRow.weaponName || 'Off-Hand'})`,
            },
            targetName: target.name,
            sourceName: action.name,
        },
    };
}
