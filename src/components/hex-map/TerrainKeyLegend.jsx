import { useState } from 'react';
import { TERRAIN_TYPES } from '../../config/outdoorConfig.js';

// P2-03: the board's terrain key — a colour→biome card over the 2D hex board.
// The palette swatches in the toolbar only appear while a paint tool is armed
// (and name nothing but a tooltip); a player reading a generated world had no
// way to resolve a hex colour to a biome. This card is the ONE key: every
// TERRAIN_TYPES entry (the config palette source — never a second copy of the
// swatches) as swatch + name, collapsible.
//
// Per-client view state (local useState, default OPEN so the key is
// discoverable on first sight) — the CoordinateLegend precedent: legend state
// never reads or writes the server. Mounted inside .hex-map-canvas (2D only;
// the 3D stage swaps the subtree wholesale).
function TerrainKeyLegend() {
    const [open, setOpen] = useState(true);
    return (
        <div className="terrain-key no-print">
            <button
                type="button"
                className="terrain-key-toggle"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                title={open ? 'Collapse terrain key' : 'Expand terrain key'}
            >
                <i className="fa-solid fa-map" aria-hidden="true" /> Terrain key
            </button>
            {open && (
                <ul className="terrain-key-list">
                    {TERRAIN_TYPES.map((t) => (
                        <li key={t.id}>
                            {/* Data-driven swatch colour — the EditorTools
                                terrain-swatch precedent (the fill rides the
                                config palette, not a stylesheet). */}
                            <span className="terrain-key-swatch" style={{ backgroundColor: t.fill }} />
                            <span className="terrain-key-name">{t.name}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

export default TerrainKeyLegend;
