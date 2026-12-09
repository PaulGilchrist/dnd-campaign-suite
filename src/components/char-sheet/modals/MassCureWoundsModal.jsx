import CreatureSelectionModal from './shared/CreatureSelectionModal.jsx';
import { reanchorTargetsToLiveBoard } from '../../../services/automation/handlers/healing/liveTargetHp.js';

// Heal lane (backlog 2026-12-09 run CL MCW-picker improve): mirror the Aura of
// Vitality / Healing Word host pattern — candidates re-anchor onto live board
// HP (which also stamps dead rows) and the picker arms liveHp + fullHpCue, so
// every row shows its live HP (`Name 50/103 HP (49%)`) and full-HP candidates
// are disclosed `At full HP` before the commit CTA. The cues inform only; the
// commit/ledger lane is untouched.
export default function MassCureWoundsModal({
    creatureTargets,
    maxTargets,
    campaignName,
    onConfirm,
    onSkip,
}) {
    return (
        <CreatureSelectionModal
            title="Mass Cure Wounds"
            icon="fa-heart"
            targets={reanchorTargetsToLiveBoard(creatureTargets.map(name => ({ name, type: 'creature' })), campaignName)}
            maxTargets={maxTargets}
            description="Choose up to 6 allies within 30 feet to heal."
            confirmLabel="Cure"
            confirmIcon="fa-heart"
            campaignName={campaignName}
            liveHp={true}
            fullHpCue={true}
            onConfirm={onConfirm}
            onSkip={onSkip}
        />
    );
}
