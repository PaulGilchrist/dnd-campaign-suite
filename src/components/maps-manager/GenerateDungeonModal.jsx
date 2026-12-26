import { useState, useEffect } from 'react';
import { generateDungeon, generateAdjacentDungeon } from '../../services/maps/dungeonGenerator.js';
import { parseGridInput } from '../../services/maps/gridInput.js';
import { parseSeedInput, SEED_INPUT_PLACEHOLDER } from '../../services/maps/seedInput.js';
import { loadDungeons } from '../../services/campaign/dungeonsService.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { FEET_PER_CELL } from '../../services/combat/movementBudget.js';
import './GenerateDungeonModal.css';
import './gen-modal-shared.css';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';

const MODE_OPTIONS = [
    { value: 'bsp', label: 'BSP Dungeon', icon: 'fa-solid fa-table-cells-large' },
    { value: 'adjacent', label: 'Room Adjacent', icon: 'fa-solid fa-layer-group' },
];

const LAYOUT_OPTIONS = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'linear', label: 'Linear' },
    { value: 'forking', label: 'Forking' },
    { value: 'winding', label: 'Winding' },
];

const CORRIDOR_OPTIONS = [
    { value: 'compact', label: 'Compact (rooms adjacent)' },
    { value: 'moderate', label: 'Moderate' },
    { value: 'sprawling', label: 'Sprawling (long halls)' },
];

function GenerateDungeonModal({ campaignName, initialMapName, initialDungeonId = '', isLocalhost, onClose, onMapCreated }) {
    const [mapName, setMapName] = useState(initialMapName || '');
    const [gridSize, setGridSize] = useState(30);
    const [density, setDensity] = useState(50);
    const [seed, setSeed] = useState('');
    const [generating, setGenerating] = useState(false);
    const [error, setError] = useState(null);
    // The OPTIONAL dungeon link (dungeons-lane plan Phase 1): a generated
    // dungeon map can be tied to a dungeons-lane record at creation (N maps →
    // 1 dungeon). The dropdown rides the GM-only dungeons lane, so it loads
    // only for the GM (the create-form's dropdown gate, mirrored); initialDungeonId
    // carries the create-form's current selection into the modal.
    const [dungeonId, setDungeonId] = useState(initialDungeonId);
    const [dungeonOptions, setDungeonOptions] = useState([]);

    useEffect(() => {
        if (!isLocalhost) return undefined;
        let cancelled = false;
        loadDungeons(campaignName)
            .then((data) => { if (!cancelled) setDungeonOptions(data.dungeons || []); })
            .catch(() => { if (!cancelled) setDungeonOptions([]); });
        return () => { cancelled = true; };
    }, [campaignName, isLocalhost]);

    // Mode
    const [mode, setMode] = useState('bsp');
    // Adjacent-mode controls
    const [roomCount, setRoomCount] = useState(8);
    const [roomSize, setRoomSize] = useState('standard'); // 'cramped' | 'standard' | 'spacious'
    const [corridorLength, setCorridorLength] = useState('compact');
    const [layoutStyle, setLayoutStyle] = useState('balanced');

    // F11 family law (Item 7): shared Escape/backdrop dismiss, blocked while a
    // generation is in flight (mirrors the disabled Cancel button mid-create).
    const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } = useModalDismiss(
        onClose,
        { disabled: generating, panelSelector: '.maps-manager-modal' }
    );

    // Editing any field clears a stale error banner so it never lingers next
    // to now-valid inputs (TE backlog 2026-11-12).
    const editName = (event) => { setError(null); setMapName(event.target.value); };
    const editGrid = (event) => { setError(null); setGridSize(Number(event.target.value)); };
    const editSeed = (event) => { setError(null); setSeed(event.target.value); };

    const handleGenerate = async () => {
        const name = mapName.trim();
        if (!name) {
            setError('Map name cannot be empty');
            return;
        }

        // Block an out-of-range grid size with a persistent inline error BEFORE
        // generating — the old clamp set a (wrongly-worded) message but kept
        // going, and onClose() unmounted the modal so it was never seen
        // (SD 2026-11-12). Empty input reads as 0, so NaN and blanks are
        // honestly refused here too. Shared with the terrain twin via
        // gridInput.js so the gates cannot drift apart again.
        const gridInput = parseGridInput(gridSize, 7, 100);
        if (gridInput.error) {
            setError(gridInput.error);
            return;
        }

        // Block a non-numeric seed with an inline error BEFORE generating —
        // a NaN seed silently degraded to seed 0 on disk (null) (SD 2026-11-12).
        const seedInput = parseSeedInput(seed);
        if (seedInput.error) {
            setError(seedInput.error);
            return;
        }
        const seedValue = seedInput.seed ?? Math.floor(Math.random() * 2147483647);

        setGenerating(true);

        try {

            let result;
            let generationOpts;
            if (mode === 'adjacent') {
                const sizeMultiplier = roomSize === 'cramped' ? 0.7 : roomSize === 'spacious' ? 1.3 : 1;
                // Cap room bounds to what the grid can hold (1-cell wall margin
                // per side, matching the generator's clamp) — the old floors
                // handed a 7-wide grid an impossible 4–8-wide spec (2026-11-12).
                const roomMaxSpan = Math.max(2, gridSize - 2);
                const baseMinRoom = Math.min(Math.max(4, Math.floor(gridSize / 8)), roomMaxSpan);
                const baseMaxRoom = Math.min(Math.max(8, Math.min(18, Math.floor(gridSize / 2.5))), roomMaxSpan);
                // Adjacent mode has NO density knob: the slider renders only in BSP
                // mode, and the generator's density fallback is unreachable while a
                // roomCount rides the call — stamping the BSP shared-state default
                // here only leaked a ghost "Density: 50%" into regenerate copy
                // (2026-11-24 QD).
                const adjacentOpts = {
                    gridSize: gridSize,
                    seed: seedValue,
                    roomCount: roomCount,
                    corridorLength: corridorLength,
                    layoutStyle: layoutStyle,
                    minRoom: Math.min(Math.max(3, Math.floor(baseMinRoom * sizeMultiplier)), roomMaxSpan),
                    maxRoom: Math.min(Math.max(6, Math.floor(baseMaxRoom * sizeMultiplier)), roomMaxSpan),
                };
                result = generateAdjacentDungeon(adjacentOpts);
                // Chosen UI label on top of the effective generator options so
                // the saved doc alone re-derives the dungeon (UF backlog
                // 2026-11-12); mode mirrors the top-level generationMode law.
                generationOpts = { mode: 'adjacent', roomSize: roomSize, ...adjacentOpts };
            } else {
                const bspOpts = {
                    gridSize: gridSize,
                    density: density / 100,
                    seed: seedValue,
                };
                result = generateDungeon(bspOpts);
                generationOpts = { mode: 'bsp', ...bspOpts };
            }

            const { name: generatedName, ...mapData } = result;
            void generatedName;
            // Full effective options ride the create body so the saved doc can
            // re-derive its own dungeon (UF backlog 2026-11-12); the server
            // create builders pass `generationOpts` through verbatim. The
            // OPTIONAL dungeonId ties the generated map to a dungeons-lane
            // record (dungeons-lane plan Phase 1 — undefined drops when unbound).
            await mapsService.createMap(campaignName, name, { ...mapData, generationOpts, dungeonId: dungeonId || undefined });

            onMapCreated();
            onClose();
        } catch (err) {
            setError(err.message || 'Failed to generate dungeon');
        } finally {
            setGenerating(false);
        }
    };

    return (
        // F11 family law (Item 7 re-sweep 2026-11-25): this bespoke overlay was
        // the one modal that trapped Escape — it now rides the shared
        // useModalDismiss lane (Escape + pure-backdrop close, blocked while a
        // generation is in flight, exactly like the disabled Cancel button).
        <div
            className="maps-manager-modal-overlay"
            onKeyDown={handleKeyDown}
            onMouseDown={handleOverlayMouseDown}
            onClick={handleOverlayClick}
        >
            <div className="maps-manager-modal dungeon-gen-modal">
                <h3>Generate Dungeon Map</h3>

                {error && <div className="maps-manager-error">{error}</div>}

                <div className="gen-modal-form">
                    <label className="gen-modal-field">
                        <span>Map Name</span>
                        <input
                            type="text"
                            value={mapName}
                            onChange={editName}
                            placeholder="e.g. Goblin Hideout"
                            autoFocus
                        />
                    </label>

                    {/* Mode selector */}
                    <div className="gen-modal-mode-selector">
                        <span className="gen-modal-field-label">Generation Mode</span>
                        <div className="gen-modal-mode-options">
                            {MODE_OPTIONS.map(opt => (
                                <button
                                    key={opt.value}
                                    className={`gen-modal-mode-btn ${mode === opt.value ? 'active' : ''}`}
                                    onClick={() => setMode(opt.value)}
                                >
                                    <i className={opt.icon}></i> {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {mode === 'bsp' ? (
                        <>
                            <label className="gen-modal-field">
                                <span>Grid Size</span>
                                <input
                                    type="number"
                                    min={7}
                                    max={100}
                                    value={gridSize}
                                    onChange={editGrid}
                                />
                                <span className="gen-modal-hint">
                                    {gridSize * FEET_PER_CELL} ft &times; {gridSize * FEET_PER_CELL} ft ({gridSize * gridSize} squares)
                                </span>
                            </label>

                            <label className="gen-modal-field">
                                <span>Density: {density}%</span>
                                <input
                                    type="range"
                                    min={10}
                                    max={100}
                                    step={10}
                                    value={density}
                                    onChange={e => setDensity(Number(e.target.value))}
                                />
                                <span className="gen-modal-hint">
                                    {density <= 30 ? 'Sparse — wide halls, fewer rooms' :
                                     density <= 60 ? 'Moderate — balanced layout' :
                                     'Dense — many rooms, tight corridors'}
                                </span>
                            </label>
                        </>
                    ) : (
                        <>
                            <label className="gen-modal-field">
                                <span>Grid Size</span>
                                <input
                                    type="number"
                                    min={7}
                                    max={100}
                                    value={gridSize}
                                    onChange={editGrid}
                                />
                                <span className="gen-modal-hint">
                                    {gridSize * FEET_PER_CELL} ft &times; {gridSize * FEET_PER_CELL} ft ({gridSize * gridSize} squares)
                                </span>
                            </label>

                            <label className="gen-modal-field">
                                <span>Room Count: {roomCount}</span>
                                <input
                                    type="range"
                                    min={3}
                                    max={20}
                                    step={1}
                                    value={roomCount}
                                    onChange={e => setRoomCount(Number(e.target.value))}
                                />
                            </label>

                            <label className="gen-modal-field">
                                <span>Room Size</span>
                                <div className="gen-modal-option-group">
                                    {['cramped', 'standard', 'spacious'].map(size => (
                                        <button
                                            key={size}
                                            className={`gen-modal-option-btn ${roomSize === size ? 'active' : ''}`}
                                            onClick={() => setRoomSize(size)}
                                        >
                                            {size.charAt(0).toUpperCase() + size.slice(1)}
                                        </button>
                                    ))}
                                </div>
                            </label>

                            <label className="gen-modal-field">
                                <span>Corridor Length</span>
                                <div className="gen-modal-option-group">
                                    {CORRIDOR_OPTIONS.map(opt => (
                                        <button
                                            key={opt.value}
                                            className={`gen-modal-option-btn ${corridorLength === opt.value ? 'active' : ''}`}
                                            onClick={() => setCorridorLength(opt.value)}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </label>

                            <label className="gen-modal-field">
                                <span>Layout Style</span>
                                <div className="gen-modal-option-group">
                                    {LAYOUT_OPTIONS.map(opt => (
                                        <button
                                            key={opt.value}
                                            className={`gen-modal-option-btn ${layoutStyle === opt.value ? 'active' : ''}`}
                                            onClick={() => setLayoutStyle(opt.value)}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </label>
                        </>
                    )}

                    <label className="gen-modal-field">
                        <span>Seed (optional)</span>
                        <input
                            type="text"
                            value={seed}
                            onChange={editSeed}
                            placeholder={SEED_INPUT_PLACEHOLDER}
                        />
                    </label>

                    {/* The OPTIONAL dungeon link (dungeons-lane plan Phase 1) —
                        GM-only (the dungeons lane is GM-only), mirroring the
                        create-form's IndoorCreateOptions dropdown. */}
                    {isLocalhost && (
                        <label className="gen-modal-field">
                            <span>Dungeon (optional)</span>
                            <select
                                value={dungeonId}
                                onChange={(e) => { setError(null); setDungeonId(e.target.value); }}
                                aria-label="Link this map to a dungeon"
                                data-testid="gen-dungeon-link"
                            >
                                <option value="">None</option>
                                {dungeonOptions.map((d) => (
                                    <option key={d.name} value={d.name}>{d.name}</option>
                                ))}
                            </select>
                        </label>
                    )}

                </div>
                <div>
                    Note: This is meant to be just a starting point for you to finish into a fully fleshed out map<br/>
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

export default GenerateDungeonModal;
