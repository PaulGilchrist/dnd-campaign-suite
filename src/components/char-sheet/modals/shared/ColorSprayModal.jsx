// S291 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented"): the 5e Color Spray HP-pool face — the Class C family-extension
// of S247's SleepModal hpPool face. The 2014 PHB p.222 Color Spray is a NO-SAVE
// hit-point-pool spell (#1264 stripped the 5e row's fabricated save block
// markers-only); this modal collects the creatures the table declares to be in
// the 15-foot cone originating from the caster (the app's list-selection AoE
// doctrine — the S247 Sleep "point you choose" handling is the precedent) and
// its confirm routes to resolveColorSprayHpPoolSpell (the pool roll + the
// ascending-current-HP resolution + the Blinded staging are the service's).
// The 2024 Color Spray save face is a DIFFERENT lane (the row carries dc — it
// declines handleColorSpray and keeps its landed save-path lane); this modal is
// SINGLE-FACE, so it carries no face discriminator and NO save fields /
// Heightened picker (5e Color Spray has no save — Heightened affects saves only).
import React, { useCallback, useMemo } from 'react';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { resolveColorSprayHpPoolSpell } from '../../../../services/rules/features/colorSprayService.js';

function ColorSprayModal({
    action,
    spell,
    playerStats,
    campaignName,
    onClose,
}) {
    const combatSummary = getCombatSummary(campaignName);

    const eligibleTargets = useMemo(() => {
        if (!combatSummary?.creatures) return [];
        return combatSummary.creatures
            .filter(c => c.name !== playerStats.name)
            .map(c => ({
                name: c.name,
                type: c.type,
                currentHp: c.currentHp,
                maxHp: c.maxHp,
            }));
    }, [combatSummary, playerStats.name]);

    // S291 — the confirm: resolveColorSprayHpPoolSpell rolls the 6d10 pool +
    // resolves ascending-current-HP coverage over the selected creatures (the
    // table declares the 15-foot cone — the app's list-selection AoE doctrine,
    // the S247 Sleep precedent). The cast/pool/condition rows are logged by the
    // service itself (no separate "Selecting" row — the cast row IS the confirm
    // record, the S247 Sleep-face shape). NO save fields ride this face.
    const handleConfirm = useCallback(async (selectedNames) => {
        await resolveColorSprayHpPoolSpell({
            spell,
            metaCtx: { selectedTargets: selectedNames },
            playerStats,
            campaignName,
        });
        onClose();
    }, [campaignName, playerStats, spell, onClose]);

    const handleSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    return (
        <CreatureSelectionModal
            title={action.name}
            icon="fa-spray-can-sparkles"
            targets={eligibleTargets}
            description={`Select the creatures in the 15-foot cone originating from you. This spell has no save — roll 6d10: the total is how many hit points of creatures it can affect, applied in ascending order of their current hit points (ignoring unconscious creatures and creatures that can't see).`}
            note={`Starting with the lowest current hit points, each affected creature is <strong>Blinded</strong> until the spell ends. Subtract each creature's hit points from the total before moving on — a creature's hit points must be equal to or less than the remaining total to be affected.`}
            confirmLabel={action.name}
            confirmIcon="fa-spray-can-sparkles"
            onConfirm={handleConfirm}
            onSkip={handleSkip}
        />
    );
}

export default ColorSprayModal;
