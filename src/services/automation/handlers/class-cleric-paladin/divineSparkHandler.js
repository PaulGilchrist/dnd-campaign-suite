import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// CLA-092: fallback table mirrors public/data/2024/classes.json Cleric
// channel_divinity (lv2-5: 2, lv6-17: 3, lv18-20: 4) — used only when the
// character carries no class_levels entry for the current level.
function fallbackSparkChargesByLevel(level) {
    if (level >= 18) return 4;
    if (level >= 6) return 3;
    if (level >= 2) return 2;
    return 0;
}

function resolveSparkCharges(playerStats) {
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges');
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const maxCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges ?? fallbackSparkChargesByLevel(playerStats.level || 1);
    return storedCharges != null ? Number(storedCharges) : maxCharges;
}

// Refusal shape mirrors bewitchingMagicHandler.bewitchingRefusal (automation +
// divine_spark_refused + reason token, zero spend) with the infoPopup payload
// convention used by the no-charges branch below. ONE popup shape serves both
// commit doctrines: the RULE-BLOCKED faces (no charges / no target /
// self-target) keep their campaign-log row via divineSparkRefusal, while the
// W13-A console-only data-hole guard below reuses the popup helper WITHOUT a
// row (owner ruling 2026-12-29 — refusalLog.js:7-8).
function divineSparkRefusalPopup(action, message) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type || 'divine_spark',
            description: message,
            automation: action.automation,
        },
    };
}

function divineSparkRefusal(action, playerStats, campaignName, reason, message) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        abilityName: action.name,
        automationType: action.automation?.type || 'divine_spark',
        automationDetail: 'divine_spark_refused',
        reason,
        description: `${action.name} refused — ${reason}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[divineSparkHandler:refusal-log-error]', e); });
    return divineSparkRefusalPopup(action, message);
}

// No-fallback law (charter Class A — the #1098 automation-row Radiant family,
// the searingVengeanceHandler resolveAutomationDamageType twin): the validated
// damage-type pair (null = corrupt/missing — the caller refuses loudly, never
// fabricates; out-of-line to keep handle() inside the eslint complexity budget
// — the #1102 hoist precedent). The sole disk row (2024/classes.json Divine
// Spark — the ONLY ruleset that authors this feature) declares damageTypes
// ["Necrotic", "Radiant"], so a typeless/empty/blank-element pair is
// corrupt-only — never the fabricated `['Necrotic', 'Radiant']` default (the
// modal's own `damageTypes[0] || 'Radiant'`, DivineSparkModal.jsx:63, would
// fabricate the choice face on top of a fabricated pair).
function resolveSparkDamageTypes(auto) {
    const damageTypes = auto?.damageTypes;
    if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
    return damageTypes.every((t) => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    // Validate-first + W13-A data-hole shape (owner ruling 2026-12-29): the
    // sole disk row (2024/classes.json Divine Spark) declares the pair (the
    // 5e classes.json hit is only a name inside the Channel Divinity
    // resource_pool effects list — not an authored row), so a corrupt pair is
    // a DEVELOPER data-hole — console-only: loud console.error + honest popup,
    // NO campaign-log row, ZERO fabricated writes (no modal, no spend; the
    // 'damage_types_missing' machine token retired with the row —
    // refusalLog.js:7-8). The RULE-BLOCKED faces below (no charges, no target,
    // self-target) KEEP their rows.
    const damageTypes = resolveSparkDamageTypes(auto);
    if (!damageTypes) {
        console.error('[divineSparkHandler] Refusing press — automation row carries no usable damageTypes (never fabricate):', action.name);
        return divineSparkRefusalPopup(action,
            'Divine Spark refused — the automation row\'s damage types could not be resolved. Nothing spent.');
    }

    const currentCharges = resolveSparkCharges(playerStats);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): resolveSparkCharges coerces a non-numeric
    // channelDivinityCharges bucket to NaN through Number(), and `NaN <= 0` is
    // FALSE — the gate below would PASS and the modal payload would carry NaN
    // into DivineSparkModal's confirm spend. The default leg is provably finite
    // (class data ?? class_specific ?? level fallback), so non-finite can ONLY
    // be a corrupt stored bucket. Refuse loudly naming the defect, ZERO writes.
    // Finiteness, not typeof.
    if (!Number.isFinite(currentCharges)) {
        console.error('[divineSparkHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): divine_spark_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    // Validate-first guard (charter Class A no-fallback law — the modifier-
    // laundering face of the O-series census): the retired `wis?.bonus || 0`
    // tail at the formula site laundered a missing/corrupt Wisdom row to a
    // finite 0, fabricating the '1d8 + 0' formula that the modal's HEAL
    // branch (DivineSparkModal handleHeal) rolls into a resolving heal write
    // + charge spend WITHOUT ever consulting resolveSparkSaveDc — the DC
    // refusal gates the HARM branch only, so the formula face was LIVE on a
    // corrupt row, independent of that refusal. DIRECT-ROW inspection (family
    // shape — reactionDebuffHandler resolveStrModifier / resolveSparkSaveDc):
    // a missing row or undefined bonus coerces Number(undefined) → NaN, a
    // corrupt non-finite bonus coerces to NaN — both refuse here, BEFORE the
    // target seam. FAILS CLOSED: loud console.error + popup with defect-
    // naming copy, ZERO writes (no modal, no formula, no spend), NO
    // refusal-log row (W13-A data-hole-guard law — console-only). 0/negative
    // modifiers are RULES-TRUE and pass (the sign-aware fold below stays
    // byte-identical; the finite-coercion face — a numeric-string bonus — is
    // untouched, finiteness not typeof). The `Number(null) === 0` edge is the
    // recorded family-wide fence note (resolveStrModifier) — not tightened
    // here, so this lane stays exactly as strict as the family.
    const wisRow = playerStats.abilities?.find(a => a.name === 'Wisdom');
    const wisModifier = Number(wisRow?.bonus);
    if (!Number.isFinite(wisModifier)) {
        console.error('[divineSparkHandler] Refusing press — Wisdom bonus missing/corrupt (corrupt character row; never fabricate):', playerStats.name, { wisdomBonus: wisRow?.bonus });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} refused — the character's Wisdom bonus is missing or corrupt. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    // Rules text (public/data/2024/classes.json Cleric lv2): "another creature
    // you can see within 30 feet of yourself" — self is never a legal target.
    // Resolve the armed target BEFORE any resource decision (the old
    // `|| playerStats.name` fallback silently self-targeted). The charge
    // itself is NO LONGER spent here (2026-11-05 improve): spend moved to
    // branch-confirm in DivineSparkModal (SetConditionModal.handleApplyOverride
    // pattern, playbook §166) so Cancel/out-of-range refusals never burn a
    // charge and the spend log agrees with the spend.
    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || null;

    if (!targetName) {
        return divineSparkRefusal(action, playerStats, campaignName, 'no_target',
            'No target selected — Divine Spark requires another creature within 30 feet.');
    }

    if (targetName === playerStats.name) {
        return divineSparkRefusal(action, playerStats, campaignName, 'cannot_target_self',
            "You can't target yourself with Divine Spark — it requires another creature.");
    }

    // wisModifier: validated finite at the lane-entry guard above (never
    // re-read / re-laundered here — the retired double read is deleted).
    // fixpass#386 sign-aware construction at the template site (the #383
    // bonusAttacksHandler.js:35-37 idiom): a negative WIS modifier (score 8 =
    // −1 is ordinary) used to build '1d8 + -1' INLINE — diceRoller's
    // parseExpression strips ALL whitespace BEFORE its ([+-]\d+)+ tail match
    // (diceRoller.js:82-87), so '1d8+-1' can never match → rollExpression
    // NULL on BOTH the modal's heal (DivineSparkModal.jsx:130) and damage
    // (:190) branches. The negative fold consumes the authored '+';
    // non-negative folds stay byte-identical. #385's foldDiceToken cannot
    // reach this lane BY DESIGN — the handler builds from the numeric
    // modifier and the token never passes through buildDiceTokenPairs. ONE
    // shared formula covers both payload faces.
    const sparkFormula = wisModifier < 0 ? `1d8 - ${Math.abs(wisModifier)}` : `1d8 + ${wisModifier}`;

    return {
        type: 'modal',
        modalName: 'divineSpark',
        payload: {
            featureName: action.name,
            attackerName: playerStats.name,
            targetName,
            campaignName,
            // Charges visible at modal-open (stored value, or pool max when
            // the key is absent) — the modal spends at confirm from this base.
            channelDivinityCharges: currentCharges,
            healExpression: sparkFormula,
            damageExpression: sparkFormula,
            damageTypes,
            saveType: auto.saveType || 'CON',
            wisModifier,
        },
    };
}
