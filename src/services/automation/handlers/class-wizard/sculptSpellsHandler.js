// Sculpt Spells (5e Evocation wizard, public/data/classes.json — the level-2
// subclass feature) execution lane — owner ruling 2026-12-19 BATCH 5 (:1097).
// The row's automation.count_expression ('1 + spell_level') is the ONE canonical
// count shape, resolved through the house extraTokens idiom (tempHpBuffHandler
// Q4 2026-12-19 precedent; the spell_level token landed fixpass#780) with the
// CAST CONTEXT binding — the level the spell is cast AT. Cantrips carry their
// data level 0 (PHB p.117: '1 + the spell's level' → a cantrip protects
// exactly 1 creature; NO ||1 coercion — that made cantrips and 1st-level slots
// indistinguishable, the #755 residual). Unresolvable count → LOUD refusal,
// zero writes, never a fabricated value.
// The chooser/stamp/save-protection leg is the EXISTING soulstitch modal lane
// (the 2024 twin of this same book feature): modalName 'soulstitchSpells' →
// SoulstitchSpellsModal → applySoulstitchSelection stamp → the stamp-driven
// save-side consumption (hasSoulstitchProtection in handleNpcSaveDamage /
// useLoggedDiceRollEventHandlers / handleAoeDamage / aoeService) is
// feature-name-agnostic — the log/popup carry action.name ('Sculpt Spells').
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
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