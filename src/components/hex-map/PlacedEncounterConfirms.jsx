import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';

// The two named-confirm tiers for placed-encounter marker actions
// (encounter-map-bindings Phase 1, owner ruling 2026-12-28): START — joining
// initiative is the most disruptive act in the game, so a map-side right-click
// never fires it bare — and DELETE — the placement row leaves the map while
// the SAVED encounter survives (map-side acts never destroy campaign assets;
// the copy says so). The gate lives INSIDE this hoisted component (the
// DeleteFromMapModal pending precedent) so HexMap's render stays branch-free.
function PlacedEncounterConfirms({
    pendingStart, pendingDelete,
    onStartCancel, onStartConfirm,
    onDeleteCancel, onDeleteConfirm,
}) {
    return (
        <>
            {pendingStart && (
                <DeleteConfirmModal
                    titleId="placed-encounter-start-title"
                    title="Start Encounter"
                    confirmLabel="Yes, Start"
                    onCancel={onStartCancel}
                    onConfirm={onStartConfirm}
                >
                    Start &quot;<strong>{pendingStart.title}</strong>&quot;? Its monsters join the initiative board.
                </DeleteConfirmModal>
            )}
            {pendingDelete && (
                <DeleteConfirmModal
                    titleId="placed-encounter-delete-title"
                    title="Delete Placement"
                    confirmLabel="Yes, Delete"
                    onCancel={onDeleteCancel}
                    onConfirm={onDeleteConfirm}
                >
                    Delete the &quot;<strong>{pendingDelete.title}</strong>&quot; placement from this map? The saved encounter stays in the Encounter Builder.
                </DeleteConfirmModal>
            )}
        </>
    );
}

export default PlacedEncounterConfirms;
