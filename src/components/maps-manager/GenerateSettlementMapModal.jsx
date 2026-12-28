// @maintained-by-ai 2026-12-16
// GenerateSettlementMapModal — the third generate twin (settlement-maps plan
// Phase 6): the GenerateTerrainModal pattern (name/seed/grid validation, the
// shared useModalDismiss lane, the gen-modal-* shared child styling, the
// SEED_INPUT_PLACEHOLDER constant) plus the settlement knobs — board scale,
// size class, and the optional 1:1 settlement link (the GM-only settlements
// lane, the SettlementCreateOptions precedent). Generation runs the seeded
// settlementMapGenerator and folds roads/buildings/seed/generationOpts into
// the SAME settlement create POST the empty-map form uses — the server's
// settlement create gate (row shapes + the overlap backstop) validates the
// generated doc like any other.
import { useState, useEffect } from 'react';
import { generateSettlementMap } from '../../services/maps/settlementMapGenerator.js';
import { parseGridInput } from '../../services/maps/gridInput.js';
import { parseSeedInput, SEED_INPUT_PLACEHOLDER } from '../../services/maps/seedInput.js';
import { loadSettlements } from '../../services/campaign/settlementsService.js';
import {
    FEET_PER_CELL_OPTIONS,
    SETTLEMENT_GRID_MIN,
    SETTLEMENT_GRID_MAX,
    SETTLEMENT_SIZE_CLASSES,
} from '../../config/settlementConfig.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import './gen-modal-shared.css';
import './GenerateSettlementMapModal.css';

// Display-only size hints (the recommended board range per class — the modal
// never clamps to them; the generator stays honest at any size).
const SIZE_HINTS = {
    village: 'Recommended board 24–40 cells',
    town: 'Recommended board 30–60 cells',
    city: 'Recommended board 40–80 cells',
    metropolis: 'Recommended board 60–120 cells',
};

function GenerateSettlementMapModal({
    campaignName,
    initialMapName = '',
    initialSettlementId = '',
    initialSizeClass = 'village',
    isLocalhost,
    onClose,
    onMapCreated,
}) {
    const [mapName, setMapName] = useState(initialMapName);
    const [gridSize, setGridSize] = useState(40);
    const [feetPerCell, setFeetPerCell] = useState(10);
    const [sizeClass, setSizeClass] = useState(initialSizeClass);
    const [seed, setSeed] = useState('');
    const [settlementId, setSettlementId] = useState(initialSettlementId);
    const [settlementOptions, setSettlementOptions] = useState([]);
    const [generating, setGenerating] = useState(false);
    const [error, setError] = useState(null);

    // F11 family law (Item 7): shared Escape/backdrop dismiss, blocked while a
    // generation is in flight (the twins' law).
    const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } = useModalDismiss(
        onClose,
        { disabled: generating, panelSelector: '.maps-manager-modal' }
    );

    // The settlements lane is consulted ONLY for the GM (the create-form's
    // dropdown gate, mirrored): a visitor tab sees no link field at all.
    useEffect(() => {
        if (!isLocalhost) return;
        let cancelled = false;
        (async () => {
            try {
                const data = await loadSettlements(campaignName);
                if (!cancelled) setSettlementOptions(data.settlements || []);
            } catch (err) {
                console.error('Failed to load settlements for the generator:', err);
            }
        })();
        return () => { cancelled = true; };
    }, [campaignName, isLocalhost]);

    // Editing any field clears a stale error banner (the twins' law).
    const editName = (event) => { setError(null); setMapName(event.target.value); };
    const editGrid = (event) => { setError(null); setGridSize(Number(event.target.value)); };
    const editSeed = (event) => { setError(null); setSeed(event.target.value); };
    const editFeet = (event) => { setError(null); setFeetPerCell(Number(event.target.value)); };
    const editSize = (event) => { setError(null); setSizeClass(event.target.value); };
    const editSettlement = (event) => { setError(null); setSettlementId(event.target.value); };

    const handleGenerate = async () => {
        const name = mapName.trim();
        if (!name) {
            setError('Map name cannot be empty');
            return;
        }

        // The settlement grid bounds (20..120 — the config clamp law), blocked
        // inline BEFORE generating (the terrain twin's block law).
        const gridInput = parseGridInput(gridSize, SETTLEMENT_GRID_MIN, SETTLEMENT_GRID_MAX);
        if (gridInput.error) {
            setError(gridInput.error);
            return;
        }
        const typedGridSize = gridInput.gridSize;

        // A non-numeric seed is refused inline, never silently randomized
        // (the SD 2026-11-12 law). Seed 0 is valid.
        const seedInput = parseSeedInput(seed);
        if (seedInput.error) {
            setError(seedInput.error);
            return;
        }

        setGenerating(true);
        try {
            const result = await generateSettlementMap({
                gridSize: typedGridSize,
                // Blank normalizes to undefined (the terrain-twin `?? undefined`
                // handoff law): the parse's null would ride past the generator's
                // `seed !== undefined` guard as a VALID seed (mulberry32(null)
                // ≡ seed 0 — every unseeded town identical). The generator then
                // draws its OWN random seed and reports it back as result.seed
                // (SD 2026-11-12); a typed seed (0 included) passes verbatim.
                seed: seedInput.seed ?? undefined,
                sizeClass,
            });
            await mapsService.createMap(campaignName, name, {
                type: 'settlement',
                gridSize: typedGridSize,
                feetPerCell,
                settlementId: settlementId || undefined,
                roads: result.roads,
                buildings: result.buildings,
                // The generator's real effective seed (typed or random) so the
                // map is reproducible from the document on disk.
                seed: result.seed,
                generationOpts: result.generationOpts,
            });
            onMapCreated();
            onClose();
        } catch (err) {
            setError(err.message || 'Failed to generate settlement');
        } finally {
            setGenerating(false);
        }
    };

    return (
        <div
            className="maps-manager-modal-overlay"
            onKeyDown={handleKeyDown}
            onMouseDown={handleOverlayMouseDown}
            onClick={handleOverlayClick}
        >
            <div className="maps-manager-modal settlement-gen-modal">
                <h3>Generate Settlement Map</h3>

                {error && <div className="maps-manager-error">{error}</div>}

                <div className="gen-modal-form">
                    <label className="gen-modal-field">
                        <span>Map Name</span>
                        <input
                            type="text"
                            value={mapName}
                            onChange={editName}
                            placeholder="e.g. Ironhaven"
                            autoFocus
                        />
                    </label>

                    <label className="gen-modal-field">
                        <span>Size Class</span>
                        <select className="settlement-gen-select" value={sizeClass} onChange={editSize} aria-label="Settlement size class">
                            {SETTLEMENT_SIZE_CLASSES.map((c) => (
                                <option key={c.id} value={c.id}>{c.label}</option>
                            ))}
                        </select>
                        <span className="gen-modal-hint">{SIZE_HINTS[sizeClass]}</span>
                    </label>

                    <label className="gen-modal-field">
                        <span>Grid Size</span>
                        <input
                            type="number"
                            min={SETTLEMENT_GRID_MIN}
                            max={SETTLEMENT_GRID_MAX}
                            value={gridSize}
                            onChange={editGrid}
                        />
                        <span className="gen-modal-hint">
                            {gridSize} × {gridSize} cells · {gridSize * feetPerCell} ft across
                        </span>
                    </label>

                    <label className="gen-modal-field">
                        <span>Board Scale</span>
                        <select className="settlement-gen-select" value={feetPerCell} onChange={editFeet} aria-label="Settlement board scale — feet per cell">
                            {FEET_PER_CELL_OPTIONS.map((f) => (
                                <option key={f} value={f}>{f} ft / cell</option>
                            ))}
                        </select>
                    </label>

                    <label className="gen-modal-field">
                        <span>Seed (optional)</span>
                        <input
                            type="text"
                            value={seed}
                            onChange={editSeed}
                            placeholder={SEED_INPUT_PLACEHOLDER}
                        />
                    </label>

                    {isLocalhost && (
                        <label className="gen-modal-field">
                            <span>Link to Settlement (optional)</span>
                            <select className="settlement-gen-select" value={settlementId} onChange={editSettlement} aria-label="Link this map to a settlement">
                                <option value="">— none —</option>
                                {settlementOptions.map((s) => (
                                    <option key={s.name} value={s.name}>{s.name}</option>
                                ))}
                            </select>
                        </label>
                    )}
                </div>
                <div className="gen-modal-note">
                    Generates a town: a cobbled main road with branching alleys, plots faced toward the
                    streets, one market square, and size-class-weighted building types. The same seed
                    always rebuilds the same town.
                </div>
                <div className="maps-manager-modal-actions">
                    <button onClick={onClose} disabled={generating}>
                        Cancel
                    </button>
                    <button
                        className="gen-modal-generate-btn"
                        onClick={handleGenerate}
                        disabled={!mapName.trim() || generating}
                    >
                        {generating ? 'Generating...' : 'Generate'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default GenerateSettlementMapModal;
