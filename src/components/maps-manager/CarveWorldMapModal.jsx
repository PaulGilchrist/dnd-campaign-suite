import { useEffect, useState } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import { hexColsForSquare } from '../../config/outdoorConfig.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import './CarveWorldMapModal.css';
import './gen-modal-shared.css';

// Carve a window out of the shared Faerûn world atlas into this campaign as a
// normal outdoor map (plan .opencode/plans/faerun-world-map.md). The atlas is
// server-side only; this control just picks a named preset or a custom
// {col, row, rows} window and posts the carve lane. Sections overlap their
// neighbours by design, so a party walking off one section's edge can always
// find its continuation in the adjacent one. Renders as a toolbar button plus
// its modal (the overlay is position:fixed, so nesting is harmless).
const CUSTOM_WINDOW = 'custom';

// The whole-plate World Map is the one published map that is COPIED into a
// campaign instead of carved, so it needs its own refresh action rather than a
// window. Its dropdown entry is the atlas's own id — never a section of it.
const WORLD_MAP_WINDOW = 'world-map';

// Server rows law (carve route): 5 ≤ rows ≤ 100, cols = the square-board law
// hexColsForSquare(rows) (owner ruling 2026-12-08).
const MIN_ROWS = 5;
const MAX_ROWS = 150;

// Client pre-clamp of the atlas law in carveWindowBoundsError: a window must
// satisfy col + hexColsForSquare(rows) ≤ hexCols and row + rows ≤ hexRows, so
// with rows ≥ 5 (cols ≥ hexColsForSquare(5) = 4) the largest col ever accepted
// is hexCols − 4 and the largest row is hexRows − 5. Any smaller max would
// veto a legal window; any larger one would court a server refusal. undefined
// until the atlas dimensions are fetched — the attribute is then omitted
// entirely (mirrors how the overview-derived rows hint waits for the payload)
// and the server stays the real gate. A typed over-max value is still the
// server's to refuse; this only bounds spin/step.
const windowMax = (extent, offset) =>
    Number.isInteger(extent) ? extent - offset : undefined;

// The custom col/row/rows trio — extracted to keep the form's complexity small.
function CustomWindowFields({ customCol, customRow, customRows, atlasCols, atlasRows, onEdit }) {
    return (
        <div className="carve-world-window-row">
            <label className="gen-modal-field">
                <span>Col</span>
                <input type="number" min={0} max={windowMax(atlasCols, hexColsForSquare(MIN_ROWS))} value={customCol} onChange={(e) => onEdit('col', e.target.value)} />
            </label>
            <label className="gen-modal-field">
                <span>Row</span>
                <input type="number" min={0} max={windowMax(atlasRows, MIN_ROWS)} value={customRow} onChange={(e) => onEdit('row', e.target.value)} />
            </label>
            <label className="gen-modal-field">
                <span>Rows</span>
                <input type="number" min={MIN_ROWS} max={MAX_ROWS} value={customRows} onChange={(e) => onEdit('rows', e.target.value)} />
            </label>
        </div>
    );
}

// One dropdown row's label. Every published entry (overview + section presets)
// carries its own cols — the square-board law means a section's column count
// is NOT a fixed multiple of its rows, so nothing derives it here.
const optionLabel = (entry) => `${entry.displayName} (${entry.cols}×${entry.rows} hexes)`;

// The published World Map leads the list (it is refreshed, never carved), then
// the section presets, then the free-form window.
function SectionOptions({ sections, overview }) {
    return (
        <>
            {overview && <option value={WORLD_MAP_WINDOW}>{optionLabel(overview)}</option>}
            {sections.map((s) => (
                <option key={s.id} value={s.id}>{optionLabel(s)}</option>
            ))}
            <option value={CUSTOM_WINDOW}>Custom window…</option>
        </>
    );
}

// The CTA names the lane it presses, and says so in the present tense until the
// request is in flight.
const submitLabel = (isWorldMap, disabled) => {
    if (isWorldMap) return disabled ? 'Refreshing...' : 'Refresh World Map';
    return disabled ? 'Carving...' : 'Carve Section';
};

// One row of the dropdown's guidance copy: what the choice actually does at the
// scale it is published at, so the numbers on screen are never guesswork.
function selectionHint({ isWorldMap, isCustom, overview, windowRows }) {
    if (isWorldMap) {
        return `Replaces this campaign's whole-world map with the published atlas overview `
            + `(${overview.cols}×${overview.rows} hexes at ${overview.miPerHex} miles per hex). `
            + `Its view, party position and description are kept.`;
    }
    if (isCustom) return 'Type the atlas window directly; columns follow the square-board law (rows × √3/2) and the row must be EVEN — the lattice\'s rectangle tiling has a 2-row period.';
    return `${hexColsForSquare(windowRows)} hexes × ${windowRows} hexes at 6 miles per hex`;
}

// The name field wears the label of the lane that honors it: the server gives
// the preset displayName authority (carveDisplayName mirrors create), so on a
// preset row the typed value only ever decides the file/slug. A custom window
// has no preset — there the typed name IS the map's name, and the field keeps
// the plain Map Name label.
function MapNameField({ isCustom, preset, mapName, onEdit }) {
    const label = isCustom ? 'Map Name' : 'File name';
    return (
        <label className="gen-modal-field">
            <span>{label}</span>
            <input
                type="text"
                aria-label={label}
                value={mapName}
                onChange={(e) => onEdit(e.target.value)}
                placeholder="e.g. Sword Coast North"
                autoFocus
            />
            {!isCustom && (
                <span className="gen-modal-hint">
                    Names the map&apos;s file only — the map displays as “{preset.displayName}”.
                </span>
            )}
        </label>
    );
}

// Preset select + custom window + name input. Owns its own field state; the
// shell owns the fetch/error/carve state. Builds the request itself and calls
// whichever lane the selection belongs to (the World Map row is a refresh, not
// a carve).
function CarveSectionForm({ sections, overview, atlasCols, atlasRows, onCarve, onRefresh, onCancel, disabled }) {
    const [selected, setSelected] = useState(overview?.id ?? sections[0]?.id ?? CUSTOM_WINDOW);
    const [mapName, setMapName] = useState(sections[0]?.id ?? '');
    const [customCol, setCustomCol] = useState(0);
    const [customRow, setCustomRow] = useState(0);
    const [customRows, setCustomRows] = useState(50);

    const isCustom = selected === CUSTOM_WINDOW;
    const isWorldMap = selected === WORLD_MAP_WINDOW;
    const preset = sections.find((s) => s.id === selected);
    const windowRows = isCustom ? Number(customRows) : preset?.rows;

    const editPreset = (event) => {
        const value = event.target.value;
        setSelected(value);
        const next = sections.find((s) => s.id === value);
        // The World Map row has no name to choose — the published doc owns it.
        if (next) setMapName(next.id);
    };
    const editCustom = (field, value) => {
        if (field === 'col') setCustomCol(value);
        else if (field === 'row') setCustomRow(value);
        else setCustomRows(value);
    };

    const submit = () => {
        if (isWorldMap) return onRefresh();
        return onCarve(isCustom
            ? { col: Number(customCol), row: Number(customRow), rows: Number(customRows), name: mapName.trim() }
            : { preset: selected, name: mapName.trim() });
    };
    const submitEnabled = !disabled && (isWorldMap || Boolean(mapName.trim()));

    return (
        <div className="gen-modal-form">
            <label className="gen-modal-field">
                <span>World-map section</span>
                <select value={selected} onChange={editPreset} aria-label="World-map section">
                    <SectionOptions sections={sections} overview={overview} />
                </select>
                <span className="gen-modal-hint">
                    {selectionHint({ isWorldMap, isCustom, overview, windowRows })}
                </span>
            </label>

            {isCustom && (
                <CustomWindowFields
                    customCol={customCol}
                    customRow={customRow}
                    customRows={customRows}
                    atlasCols={atlasCols}
                    atlasRows={atlasRows}
                    onEdit={editCustom}
                />
            )}

            {!isWorldMap && (
                <MapNameField isCustom={isCustom} preset={preset} mapName={mapName} onEdit={setMapName} />
            )}

            <div className="maps-manager-modal-actions">
                <button type="button" onClick={onCancel} disabled={disabled}>
                    Cancel
                </button>
                <button
                    type="button"
                    className="gen-modal-generate-btn"
                    onClick={submit}
                    disabled={!submitEnabled}
                >
                    {submitLabel(isWorldMap, disabled)}
                </button>
            </div>
        </div>
    );
}

function CarveWorldMapModal({ campaignName, onCarved, isLocalhost = false }) {
    const [open, setOpen] = useState(false);
    const [atlases, setAtlases] = useState([]);
    const [loadError, setLoadError] = useState(null);
    const [carving, setCarving] = useState(false);
    const [error, setError] = useState(null);

    // F11 family law: shared Escape/backdrop dismiss, blocked while a carve is
    // in flight (mirrors the generate twins' disabled-Cancel law).
    const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } = useModalDismiss(
        () => setOpen(false),
        { disabled: carving, panelSelector: '.maps-manager-modal' }
    );

    useEffect(() => {
        if (!open) return undefined;
        let cancelled = false;
        mapsService.loadWorldMaps()
            .then((data) => {
                if (cancelled) return;
                setAtlases(data.atlases || []);
            })
            .catch((err) => {
                if (!cancelled) setLoadError(err.message || 'Failed to load world maps');
            });
        return () => { cancelled = true; };
    }, [open]);

    // One atlas for all derived faces: its sections/overview drive the form,
    // its board dimensions (hexCols×hexRows — the overview entry is a separate
    // 24 mi/hex scale map, not the atlas) pre-clamp the custom window's col/row.
    const atlas = atlases[0] || {};
    const sections = atlas.sections || [];
    const overview = atlas.overview ?? null;
    const atlasCols = atlas.hexCols;
    const atlasRows = atlas.hexRows;

    // The carve POST is GM-only server-side; visitors never get the door.
    if (!isLocalhost) return null;

    // Both lanes end the same way: close, then let the manager re-read its list.
    const run = async (action) => {
        setCarving(true);
        try {
            setError(null);
            await action();
            setOpen(false);
            onCarved();
        } catch (err) {
            setError(err.message || 'Failed to update the world map');
        } finally {
            setCarving(false);
        }
    };

    return (
        <>
            <button
                className="carve-world-btn"
                onClick={() => setOpen(true)}
                title="Carve a section of the shared Faerûn world map into this campaign"
                aria-label="Carve world map section"
            >
                <i className="fa-solid fa-earth-americas"></i> Carve World
            </button>
            {open && (
                <div
                    className="maps-manager-modal-overlay"
                    onKeyDown={handleKeyDown}
                    onMouseDown={handleOverlayMouseDown}
                    onClick={handleOverlayClick}
                >
                    <div className="maps-manager-modal carve-world-modal">
                        <h3>Carve from the Faerûn World Map</h3>

                        {(error || loadError) && <div className="maps-manager-error">{error || loadError}</div>}

                        {!loadError && sections.length === 0 && (
                            <div className="gen-modal-note">Loading world-map sections...</div>
                        )}

                        {sections.length > 0 && (
                            <CarveSectionForm
                                sections={sections}
                                overview={overview}
                                atlasCols={atlasCols}
                                atlasRows={atlasRows}
                                onCarve={(body) => run(() => mapsService.carveMap(campaignName, body))}
                                onRefresh={() => run(() => mapsService.refreshWorldMap(campaignName))}
                                onCancel={() => setOpen(false)}
                                disabled={carving}
                            />
                        )}

                        <div className="gen-modal-note">
                            Cuts a window of the shared Faerûn world atlas (6 miles per hex) into this campaign
                            as a normal outdoor map. Sections overlap their neighbours by design, so travel off
                            one edge always continues into the adjacent section. Choosing the World Map instead
                            re-publishes the whole-world overview from the atlas, keeping this campaign&apos;s own
                            view and party position.
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export default CarveWorldMapModal;
