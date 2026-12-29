import React, { useState, useCallback, useMemo } from 'react';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { triggerSleep, resolveSleepHpPoolSpell } from '../../../../services/rules/features/sleepService.js';

function SleepModal({
    action,
    spell,
    playerStats,
    campaignName,
    saveType,
    saveDc,
    characters,
    metamagicHeighten,
    hpPool,
    onClose,
}) {
    const [heightenTarget, setHeightenTarget] = useState(null);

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

    const handleCreatureSelectionConfirm = useCallback(async (selectedNames) => {
        // B5-13 no-fallback law (Class A, Batch #481): validate-first — a missing/
        // corrupt spell prop refuses here (loud console.error + honest refusal, ZERO
        // writes) instead of laundering the old fabricated { name: action.name,
        // level: 1 } object into triggerSleep's slot-consumption lane (the
        // shieldOfFaithHandler #1078 / classRules2024 refuse-to-fabricate shape;
        // console-only per refusalLog.js — a data-hole guard, never a refusal-log
        // row). Unreachable in production (the producer always sets spell: fullSpell
        // — modalSpells.js handleSleep) — converted per the no-fallback law anyway.
        // onClose is the honest exit — the picker's committed latch would otherwise
        // strand a dishonest "Effects are being applied" note on a confirm that
        // cast nothing.
        if (!spell || typeof spell !== 'object') {
            console.error('[SleepModal] refusing to fabricate — the spell prop is missing or corrupt; no fabricated level-1 spell object, no cast, zero writes:', spell);
            onClose();
            return;
        }

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            // Class D log honesty (Batch #481): the row names the saveType the
            // render honors below (`saveType || 'WIS'`), not a hardcoded "WIS".
            description: `${action.name}: Selecting ${selectedNames.length} target(s) for ${saveType || 'WIS'} save (DC ${saveDc}).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SleepModal] Error logging feature use:', e); });

        await triggerSleep({
            spell,
            metaCtx: { spellSaveDc: saveDc, selectedTargets: selectedNames, heightenTarget },
            playerStats,
            campaignName,
            mapName: null,
            characters
        });

        onClose();
    }, [campaignName, playerStats, action.name, saveDc, saveType, spell, heightenTarget, characters, onClose]);

    // S247 FACE 2 (owner ruling 2026-12-23) — the 5e HP-pool face's confirm:
    // resolveSleepHpPoolSpell rolls the 5d8 pool + resolves ascending-current-HP
    // coverage over the selected creatures (the table declares the 20-foot sphere
    // — the app's list-selection AoE doctrine, the 2024 face is the precedent).
    // The cast/pool/condition rows are logged by the service itself (no separate
    // "Selecting" row — the cast row IS the confirm record). NO save fields ride
    // this face (5e Sleep has no save).
    const handleHpPoolConfirm = useCallback(async (selectedNames) => {
        await resolveSleepHpPoolSpell({
            spell,
            metaCtx: { selectedTargets: selectedNames },
            playerStats,
            campaignName,
            characters,
        });
        onClose();
    }, [campaignName, playerStats, spell, characters, onClose]);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    // S247 FACE 2 — the hpPool payload flag discriminates the two faces
    // (handleSleep sets it on the 5e no-dc row; the 2024 save row carries dc +
    // no flag). All hooks above run unconditionally (rules-of-hooks); the branch
    // is render-only. The 5e face has NO save, so it omits the Heightened Spell
    // target picker (Heightened only affects saves — CreatureSelectionModal
    // guards the heighten props).
    if (hpPool) {
        return (
            <CreatureSelectionModal
                title={action.name}
                icon="fa-moon"
                targets={eligibleTargets}
                description={`Select the creatures within 20 feet of the point you choose. This spell has no save — roll 5d8: the total is how many hit points of creatures it can affect, applied in ascending order of their current hit points (ignoring unconscious creatures).`}
                note={`Starting with the lowest current hit points, each affected creature falls <strong>Unconscious</strong> until the spell ends, it takes damage, or someone uses an action to shake or slap it awake. Subtract each creature's hit points from the total before moving on — a creature's hit points must be equal to or less than the remaining total to be affected. Undead and creatures immune to being charmed aren't affected.`}
                confirmLabel={action.name}
                confirmIcon="fa-moon"
                onConfirm={handleHpPoolConfirm}
                onSkip={handleCreatureSelectionSkip}
            />
        );
    }

    return (
        <CreatureSelectionModal
            title={action.name}
            icon="fa-moon"
            targets={eligibleTargets}
            description={`Select creatures in the 5-foot-radius Sphere. Each must make a <strong>${saveType || 'WIS'}</strong> saving throw (DC ${saveDc}).`}
            note={`On a failed save, target becomes <strong>Incapacitated</strong> until the end of its next turn, then repeats the save — failing again means <strong>Unconscious</strong> for the duration. The spell ends on a target early if it takes damage or is shaken awake. Creatures that don't sleep (elves, undead, constructs) or are immune to Exhaustion automatically succeed.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`}
            confirmLabel={action.name}
            confirmIcon="fa-moon"
            onConfirm={handleCreatureSelectionConfirm}
            onSkip={handleCreatureSelectionSkip}
            metamagicHeighten={metamagicHeighten}
            heightenTarget={heightenTarget}
            setHeightenTarget={setHeightenTarget}
        />
    );
}

export default SleepModal;
