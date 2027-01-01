import { useState } from 'react';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';

// The party-marker "Start Encounter" door's named-confirm tier — the arena-mint
// sibling of the unified confirm family (PlacedEncounterConfirms START + the
// indoor EncounterTokenConfirmModals pair): minting an arena map is disruptive
// (a new map enters the Maps list and the board chain-navigates into it), so
// the marker's right-click never fires it bare. The gate lives INSIDE this
// hoisted component (the DeleteFromMapModal pending precedent) so HexMap's
// render stays branch-free. Cancel is inert; confirm mints exactly as today
// (same arena name/slug/grid/placement lane) and only then writes the audit
// row (useMintEncounterConfirm).
//
// Water-hex mints carry a TRANSPORT row (owner 2026-12-31: outside travel mode
// the live boat flag does not exist, so the door cannot know deck-vs-swim):
// Swimming = underwater scene, Boat = ship-deck scene. The same segmented pair
// the TravelPanel transport row uses (classes + icons reused); while travel is
// ACTIVE the live flag only seeds the default.
function MintEncounterConfirm({ pending, onCancel, onConfirm, boat = false }) {
    // The live travel boat flag only SEEDS the default (while travel is active
    // the party's declared transport wins); outside travel mode there is no
    // live flag and the GM declares it here.
    const [waterMode, setWaterMode] = useState(boat ? 'boat' : 'swim');
    if (!pending) return null;
    const isWater = pending.terrainType === 'water';
    return (
        <DeleteConfirmModal
            titleId="encounter-mint-confirm-title"
            title="Start Encounter"
            confirmLabel="Yes, Start"
            onCancel={onCancel}
            onConfirm={() => onConfirm(isWater ? waterMode : null)}
        >
            <>
                Create the encounter arena &quot;<strong>{pending.arenaName}</strong>&quot;? It opens as a new map.
                {isWater && (
                    <span className="travel-panel-horseback mint-water-mode">
                        <span className="travel-panel-label">Party:</span>
                        <button
                            type="button"
                            className={`travel-horseback-btn ${waterMode === 'swim' ? 'active' : ''}`}
                            onClick={() => setWaterMode('swim')}
                            title="In the water on foot — the encounter opens as an underwater scene"
                        >
                            <i className="fa-solid fa-person-swimming"></i>
                            Swimming
                        </button>
                        <button
                            type="button"
                            className={`travel-horseback-btn travel-boat-btn ${waterMode === 'boat' ? 'active' : ''}`}
                            onClick={() => setWaterMode('boat')}
                            title="Aboard a vessel — the encounter opens as a ship-deck scene"
                        >
                            <i className="fa-solid fa-ship"></i>
                            Boat
                        </button>
                    </span>
                )}
            </>
        </DeleteConfirmModal>
    );
}

export default MintEncounterConfirm;