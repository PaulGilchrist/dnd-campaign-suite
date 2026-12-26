// @maintained-by-ai
// The toolbar button that opens the ResizeMapModal (plan map-resize.md) — the
// one door the GM uses to grow or shrink a map toward a diagonal corner. Mounted
// by the hex / indoor / settlement editor toolbars (GM-gated at the host). The
// overlay is position:fixed, so nesting the modal inside the toolbar chrome is
// harmless (the CarveWorldMapModal precedent).
//
// Render-only-when-applicable (the Regenerate doctrine): an atlas-locked map —
// a carved Faerûn section or the published world overview, stamped `worldAtlas`
// — gets NO resize button at all. Its grid edges already sit on adjacent atlas
// sections this campaign does not hold, so growing or shrinking it would invent
// geography the atlas does not contain (the server refuses it regardless; the
// button simply never offers the door).
import { useState } from 'react';
import ResizeMapModal from './ResizeMapModal.jsx';

function ResizeControl({ campaignName, mapName, mapType, gridSize, hexCols, locked, onResized }) {
    const [open, setOpen] = useState(false);

    if (locked) return null;

    return (
        <>
            <button
                type="button"
                className="resize-map-btn"
                onClick={() => setOpen(true)}
                title="Resize map"
                aria-label="Resize map"
                data-testid="resize-map-btn"
            >
                <i className="fa-solid fa-expand" aria-hidden="true"></i> <span className="tb-label">Resize</span>
            </button>
            {open && (
                <ResizeMapModal
                    campaignName={campaignName}
                    mapName={mapName}
                    mapType={mapType}
                    gridSize={gridSize}
                    hexCols={hexCols}
                    onClose={() => setOpen(false)}
                    onResized={onResized}
                />
            )}
        </>
    );
}

export default ResizeControl;
