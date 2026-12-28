import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';

// Shared helpers for save-based area spells (Stinking Cloud, Web).

export function spellNoticePopup(name, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            description,
        },
    };
}

// Selected targets from metaCtx; if none, all creatures in the area.
export function resolveSelectedSpellTargets(cs, action) {
    const selectedTargetNames = action.metaCtx?.targets || cs.creatures.map(c => c.name);
    return cs.creatures.filter(c => selectedTargetNames.includes(c.name));
}

// Register concentration for this spell on the combat summary.
export function registerSpellConcentration(campaignName, casterName, spellName, playerStats) {
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) return;
    // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration DC
    // IS the caster's spell-save DC (8 + PB + spellcasting-ability mod — the
    // cached builder value), never an invented formula. Class A (gated item 2):
    // the retired `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt
    // row — loud refusal + skip the stamp, never a fabricated concentration DC.
    const concentrationDc = playerStats.spellAbilities?.saveDc;
    if (!concentrationDc) {
        console.error(`[areaSpellUtils] ${spellName}: playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):`, playerStats.name);
        return;
    }
    addConcentration(combatSummary, casterName, spellName, concentrationDc);
    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}
