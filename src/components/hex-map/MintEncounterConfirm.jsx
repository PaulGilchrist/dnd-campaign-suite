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
function MintEncounterConfirm({ pending, onCancel, onConfirm }) {
    if (!pending) return null;
    return (
        <DeleteConfirmModal
            titleId="encounter-mint-confirm-title"
            title="Start Encounter"
            confirmLabel="Yes, Start"
            onCancel={onCancel}
            onConfirm={onConfirm}
        >
            Create the encounter arena &quot;<strong>{pending.arenaName}</strong>&quot;? It opens as a new map.
        </DeleteConfirmModal>
    );
}

export default MintEncounterConfirm;