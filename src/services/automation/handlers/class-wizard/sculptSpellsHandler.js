// Sculpt Spells (5e + 2024 Evocation wizard, public/data/classes.json +
// public/data/2024/classes.json — the book feature, registered
// sculpt_spells_allies_auto_save in PASSIVE_RULE_EFFECTS for BOTH rulesets;
// owner ruling 2026-12-19 BATCH 5 (:1097) + B1-1 rename 2026-12-20) execution
// lane. The row's automation.count_expression ('1 + spell_level') is the ONE
// canonical count shape, resolved through the house extraTokens idiom
// (tempHpBuffHandler Q4 2026-12-19 precedent; the spell_level token landed
// fixpass#780) with the CAST CONTEXT binding — the level the spell is cast AT.
// Cantrips carry their data level 0 (PHB p.117: '1 + the spell's level' → a
// cantrip protects exactly 1 creature; NO ||1 coercion — that made cantrips
// and 1st-level slots indistinguishable, the #755 residual). Unresolvable
// count → LOUD refusal, zero writes, never a fabricated value.
// The chooser/stamp/save-protection leg is the EXISTING soulstitch modal lane
// (the name-agnostic chooser #870 built this handler on): modalName
// 'soulstitchSpells' → SoulstitchSpellsModal → applySoulstitchSelection stamp
// (this file owns the apply counterpart, the confirm* pattern's handler-file
// home) → the stamp-driven save-side consumption (hasSoulstitchProtection in
// handleNpcSaveDamage / useLoggedDiceRollEventHandlers / handleAoeDamage /
// aoeService) is feature-name-agnostic — the log/popup carry action.name
// ('Sculpt Spells').
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { soulstitchStampKey } from '../../../../hooks/combat/loggedDiceRollUtils.js';
import { resolveDiceExpression, evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';

const EVOCATION_SCHOOL = 'evocation';

function resolveSpell(action) {
    return action.spell || action.payload?.spell;
}

function spellHasSave(spell, auto) {
    return !!(spell?.dc || auto?.saveType);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Sculpt Spells';

    // Check if this is an Evocation spell
    const spell = resolveSpell(action);
    const spellSchool = (spell?.school || '').toLowerCase();

    if (spellSchool !== EVOCATION_SCHOOL) {
        return null;
    }

    // Check if the spell has a save (dc field)
    if (!spellHasSave(spell, auto)) {
        return null;
    }

    // The cast context's level — the level the spell is cast AT. Cantrips are
    // level 0 in the spell data itself; NO ||1 coercion (the #755 residual).
    // Unbound (no slot level AND no spell level) → the spell_level token has
    // no pair → it survives verbatim → the refusal below fires; never a
    // fabricated value.
    const spellLevel = action.spellSlotLevel ?? spell.level;

    // Q4 idiom: the row's count_expression is the ONE canonical count shape —
    // the cast-context level binds to the spell_level token through the house
    // extraTokens idiom (healerKit precedent, healingHandler.js tend lane).
    const resolvedExpression = resolveDiceExpression(auto.count_expression, playerStats, undefined, { spellLevel });
    const maxSelections = evaluateAutoExpression(resolvedExpression, playerStats);
    if (!Number.isFinite(maxSelections) || maxSelections < 1) {
        console.error(`[sculptSpellsHandler] Refusing ${featureName} — count_expression "${auto.count_expression}" did not resolve to a number >= 1 (spellLevel: ${spellLevel}, resolved: "${resolvedExpression}")`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: `${featureName}: Could not calculate the number of protected creatures (${auto.count_expression}).`,
                automation: auto,
            },
        };
    }

    // Get combat context from in-memory cache (same source as initiative tracker)
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary?.creatures) {
        return null;
    }

    // CLA-321: "other creatures you can see" — the caster is never an eligible target.
    const eligibleTargets = combatSummary.creatures.filter(c => c.name !== playerName).map(c => c.name);

    return {
        type: 'modal',
        modalName: 'soulstitchSpells',
        payload: {
            action,
            playerStats,
            campaignName,
            mapName: _mapName,
            featureName,
            maxSelections,
            eligibleTargets,
            spellName: spell?.name || 'Unknown',
            spellSchool,
        },
    };
}

// The chooser modal's single-writer apply leg (CLA-321) — the soulstitch-named
// STAMP lane (soulstitchStampKey / hasSoulstitchProtection / clearSoulstitchStamp
// in loggedDiceRollUtils.js) is the shared, feature-name-agnostic mechanism both
// rulesets' Sculpt Spells rows ride; this is its write counterpart, owned here
// per the confirm* pattern (massHealHandler / searingVengeanceHandler precedent).
// Migrated from the retired soulstitchSpellsHandler.js with the B1-1 rename
// (owner ruling 2026-12-20: the misnomer name dies everywhere it is the
// FEATURE's name; the stamp lane keeps its lane identity).
export async function applySoulstitchSelection(action, playerStats, campaignName, selectedNames) {
    const featureName = action.name || 'Sculpt Spells';
    const playerName = playerStats.name;

    const persistentKey = soulstitchStampKey(playerName);

    if (!selectedNames || selectedNames.length === 0) {
        // CLA-321: declining the chooser protects no one this cast — clear any stale stamp.
        await setRuntimeValue(playerName, persistentKey, [], campaignName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No creatures chosen.`,
            },
        };
    }

    // CLA-321: per-cast stamp; consumed (cleared) when the cast resolves.
    await setRuntimeValue(playerName, persistentKey, selectedNames, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${featureName}: ${selectedNames.length} creature(s) chosen for automatic save success: ${selectedNames.join(', ')}`,
    }).catch((e) => { console.error("[sculptSpellsHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName}: ${selectedNames.join(', ')} automatically succeed on saves and take no damage.`,
            automation: action.automation,
        },
    };
}