import { useEffect, useState } from 'react';
import { loadEncounters, formatEncounterName } from '../../services/encounters/encountersService.js';

// Encounter panel (encounter-map-bindings, owner ruling 2026-12-28): the
// POI panel's sibling rail — a SAVED encounter is dragged from HERE onto a
// hex, the idiom the GM already knows for POIs. The builder's place-on-map
// modal is RETIRED with this panel: the owner ruled the GM places
// encounters while LOOKING at the map, never blind from the builder.
// Rows carry `encounter:<name>` in text/plain; HexMap.handleDrop's
// encounter branch writes the placedEncounters row (hidden by default —
// the ambush-safe owner ruling; the marker menu reveals). GM-gated at the
// host: placement is a GM act and the server 403s a LAN editor write.
function EncounterPanel({ campaignName, open, onClose }) {
    // null = the open-time load is in flight (the EncounterPlaceOnMap
    // list-face precedent: loading / failed / empty / rows — one face at a
    // time, never a silent blank).
    const [encounters, setEncounters] = useState(null);
    const [loadError, setLoadError] = useState(null);

    useEffect(() => {
        if (!open) return undefined;
        let cancelled = false;
        setEncounters(null);
        setLoadError(null);
        loadEncounters(campaignName)
            .then((data) => {
                if (!cancelled) setEncounters(data.encounters || []);
            })
            .catch((err) => {
                if (!cancelled) setLoadError(err.message || 'Failed to load encounters');
            });
        return () => { cancelled = true; };
    }, [open, campaignName]);

    // The open gate lives INSIDE the component (the DeleteFromMapModal
    // pending precedent) so the host's render stays branch-free — a closed
    // panel fetches nothing and mounts nothing.
    if (!open) return null;

    // The POIPanel drag-ghost idiom (clone → offscreen → setDragImage →
    // remove on the next tick — the allowlisted drag-ghost cleanup category).
    const createDragGhost = (e, label) => {
        const ghost = document.createElement('div');
        ghost.textContent = label;
        ghost.className = 'encounter-drag-ghost';
        document.body.appendChild(ghost);
        e.dataTransfer.setDragImage(ghost, 12, 12);
        setTimeout(() => document.body.removeChild(ghost), 0);
    };

    return (
        <div className="poi-panel encounter-panel no-print" data-testid="encounter-panel">
            <button className="poi-panel-close" onClick={onClose} aria-label="Close encounters panel">
                <i className="fa-solid fa-times"></i>
            </button>

            <div className="poi-panel-content">
                {loadError ? (
                    <div className="encounter-panel-note encounter-panel-error" role="alert" data-testid="encounter-panel-error">
                        {loadError}
                    </div>
                ) : encounters === null ? (
                    <div className="encounter-panel-note" data-testid="encounter-panel-loading">
                        Loading encounters...
                    </div>
                ) : encounters.length === 0 ? (
                    <div className="encounter-panel-note" data-testid="encounter-panel-empty">
                        No saved encounters yet — build one in the Encounter Builder, then drag it onto a hex.
                    </div>
                ) : encounters.map((encounter) => {
                    const label = formatEncounterName(encounter.name);
                    return (
                        <div
                            key={encounter.name}
                            className="poi-panel-item encounter-panel-item"
                            data-testid="encounter-panel-row"
                            draggable
                            onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', `encounter:${encounter.name}`);
                                createDragGhost(e, label);
                            }}
                            title={`Drag "${label}" onto the map to place it`}
                        >
                            <i className="fa-solid fa-crosshairs encounter-panel-icon" aria-hidden="true"></i>
                            <span>{label}</span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default EncounterPanel;
