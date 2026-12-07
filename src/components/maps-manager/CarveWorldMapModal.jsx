import { useEffect, useState } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import './CarveWorldMapModal.css';
import './gen-modal-shared.css';

// Carve a window out of the shared Faerûn world atlas into this campaign as a
// normal outdoor map (plan .opencode/plans/faerun-world-map.md). The atlas is
// server-side only; this control just picks a named preset or a custom
// {q, r, rows} window and posts the carve lane. Sections overlap their
// neighbours by design, so a party walking off one section's edge can always
// find its continuation in the adjacent one. Renders as a toolbar button plus
// its modal (the overlay is position:fixed, so nesting is harmless).
const CUSTOM_WINDOW = 'custom';

// The custom q/r/rows trio — extracted to keep the form's complexity small.
function CustomWindowFields({ customQ, customR, customRows, onEdit }) {
    return (
        <div className="carve-world-window-row">
            <label className="gen-modal-field">
                <span>Q (column)</span>
                <input type="number" min={0} value={customQ} onChange={(e) => onEdit('q', e.target.value)} />
            </label>
            <label className="gen-modal-field">
                <span>R (row)</span>
                <input type="number" min={0} value={customR} onChange={(e) => onEdit('r', e.target.value)} />
            </label>
            <label className="gen-modal-field">
                <span>Rows</span>
                <input type="number" min={5} max={100} value={customRows} onChange={(e) => onEdit('rows', e.target.value)} />
            </label>
        </div>
    );
}

// Preset select + custom window + name input. Owns its own field state; the
// shell owns the fetch/error/carve state. Builds the carve body itself (the
// shell never sees the raw fields).
function CarveSectionForm({ sections, onSubmit, onCancel, disabled }) {
    const [selected, setSelected] = useState(sections[0]?.id ?? CUSTOM_WINDOW);
    const [mapName, setMapName] = useState(sections[0]?.id ?? '');
    const [customQ, setCustomQ] = useState(0);
    const [customR, setCustomR] = useState(0);
    const [customRows, setCustomRows] = useState(50);

    const isCustom = selected === CUSTOM_WINDOW;
    const preset = sections.find((s) => s.id === selected);
    const windowRows = isCustom ? Number(customRows) : preset?.rows;

    const editPreset = (event) => {
        const value = event.target.value;
        setSelected(value);
        const next = sections.find((s) => s.id === value);
        setMapName(next ? next.id : '');
    };
    const editCustom = (field, value) => {
        if (field === 'q') setCustomQ(value);
        else if (field === 'r') setCustomR(value);
        else setCustomRows(value);
    };

    const buildBody = () => (isCustom
        ? { q: Number(customQ), r: Number(customR), rows: Number(customRows), name: mapName.trim() }
        : { preset: selected, name: mapName.trim() });

    return (
        <div className="gen-modal-form">
            <label className="gen-modal-field">
                <span>World-map section</span>
                <select value={selected} onChange={editPreset} aria-label="World-map section">
                    {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                            {s.displayName} ({s.rows * 2}&times;{s.rows} hexes)
                        </option>
                    ))}
                    <option value={CUSTOM_WINDOW}>Custom window…</option>
                </select>
                <span className="gen-modal-hint">
                    {isCustom
                        ? 'Type the atlas window directly; columns are always twice the rows.'
                        : `${windowRows * 2} hexes × ${windowRows} hexes at 6 miles per hex`}
                </span>
            </label>

            {isCustom && (
                <CustomWindowFields customQ={customQ} customR={customR} customRows={customRows} onEdit={editCustom} />
            )}

            <label className="gen-modal-field">
                <span>Map Name</span>
                <input
                    type="text"
                    value={mapName}
                    onChange={(e) => setMapName(e.target.value)}
                    placeholder="e.g. Sword Coast North"
                    autoFocus
                />
            </label>

            <div className="maps-manager-modal-actions">
                <button type="button" onClick={onCancel} disabled={disabled}>
                    Cancel
                </button>
                <button
                    type="button"
                    className="gen-modal-generate-btn"
                    onClick={() => onSubmit(buildBody())}
                    disabled={disabled || !mapName.trim()}
                >
                    {disabled ? 'Carving...' : 'Carve Section'}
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

    const sections = atlases[0]?.sections || [];

    // The carve POST is GM-only server-side; visitors never get the door.
    if (!isLocalhost) return null;

    const handleCarve = async (body) => {
        setCarving(true);
        try {
            setError(null);
            await mapsService.carveMap(campaignName, body);
            setOpen(false);
            onCarved();
        } catch (err) {
            setError(err.message || 'Failed to carve map section');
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
                                onSubmit={handleCarve}
                                onCancel={() => setOpen(false)}
                                disabled={carving}
                            />
                        )}

                        <div className="gen-modal-note">
                            Cuts a window of the shared Faerûn world atlas (6 miles per hex) into this campaign
                            as a normal outdoor map. Sections overlap their neighbours by design, so travel off
                            one edge always continues into the adjacent section.
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export default CarveWorldMapModal;
