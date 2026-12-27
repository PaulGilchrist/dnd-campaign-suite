import { useEffect, useRef, useState } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import utils from '../../services/ui/utils.js';
import { formatEncounterName } from '../../services/encounters/encountersService.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import './EncounterPlaceOnMap.css';

// Place-on-map action (hex-crawl-travel-rework Phase 3, owner ruling R7):
// a SAVED encounter gets pinned to an outdoor-map hex — the map-doc's
// `placedEncounters` row `{ id, encounterId, col, row, repeat }`. While the
// party walks within radius 2 the placement's proximity chance REPLACES the
// random pressure roll for that hex (the travel lane's math, pinned in
// services/maps/placedEncounters.js); one-shot by default (consumed on fire),
// the `repeat` toggle keeps an ambush zone alive.
//
// The write rides the map-doc lane (whole-doc PUT via mapsService.saveMapData)
// — GM-only server-side (outdoorEditorDelta editor scope: placement is a GM
// act), so the door is GM-gated client-side exactly like CarveWorldMapModal's
// carve lane ("the carve POST is GM-only server-side; visitors never get the
// door"). An unnamed draft has no saved row to place (the EncounterAiRefine
// precedent) — the button only exists for a loaded encounter.
//
// The hex picker is the repo's coordinate-picker idiom (CarveWorldMapModal's
// bounded col/row number inputs): the selected map's OWN grid dimensions
// pre-clamp the inputs, and the submit seam re-validates against the loaded
// document (validate-first — an out-of-board hex or a non-outdoor doc is a
// visible refusal, never a silent write).

// The submit seam's validate-first verdict: null when the placement is legal,
// else the visible refusal copy. PURE — the loaded document's own bounds are
// the only source (no invented board), and every face is a loud refusal.
function placeRefusal(doc, selectedSlug, col, row) {
  if (!doc) return 'Choose an outdoor map first';
  if (doc.type !== 'outdoor') {
    return `"${doc.displayName || selectedSlug}" is not an outdoor map — placements live on outdoor hexes only`;
  }
  if (!Number.isInteger(doc.hexCols) || !Number.isInteger(doc.gridSize)) {
    return 'The map document carries no grid dimensions (hexCols/gridSize) — the placement needs integer board bounds';
  }
  if (col.trim() === '' || row.trim() === '') {
    return 'Choose a hex — both Col and Row are required';
  }
  const nextCol = Number(col);
  const nextRow = Number(row);
  if (!Number.isInteger(nextCol) || nextCol < 0 || nextCol >= doc.hexCols
    || !Number.isInteger(nextRow) || nextRow < 0 || nextRow >= doc.gridSize) {
    return `Hex (${col}, ${row}) is outside the board — pick a column 0..${doc.hexCols - 1} and a row 0..${doc.gridSize - 1}`;
  }
  return null;
}

// The map-picker face: loading / failed / empty / select — exactly one renders
// at a time (hoisted so the modal body's complexity stays bounded).
function MapListFace({ maps, loadError, selectedSlug, onChange }) {
  return (
    <div>
      <label className="ct-label" htmlFor="encounter-place-map">Outdoor Map</label>
      {loadError ? (
        <div className="encounter-modal-error" role="alert">{loadError}</div>
      ) : maps === null ? (
        <div className="ct-empty-state">
          <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Loading maps...
        </div>
      ) : maps.length === 0 ? (
        <div className="ct-empty-state">
          No outdoor maps in this campaign — create one in the Maps view first.
        </div>
      ) : (
        <select
          id="encounter-place-map"
          className="ct-select"
          value={selectedSlug}
          onChange={onChange}
        >
          <option value="">Choose a map...</option>
          {maps.map((m) => (
            <option key={m.slug} value={m.slug}>{m.name}</option>
          ))}
        </select>
      )}
      <span className="encounter-place-hint">
        The encounter guards its hex at 4/4, adjacent hexes 3/4 and two hexes out 2/4 — it replaces the random travel roll there.
      </span>
    </div>
  );
}

// The bounded col/row coordinate picker — the doc's OWN dimensions pre-clamp
// the inputs (the carve window's windowMax idiom: a non-integer extent omits
// the max attribute; a typed over-max value is still refused by placeRefusal).
function HexCoordFields({ doc, col, row, onColChange, onRowChange }) {
  const colMax = Number.isInteger(doc.hexCols) ? doc.hexCols - 1 : undefined;
  const rowMax = Number.isInteger(doc.gridSize) ? doc.gridSize - 1 : undefined;
  return (
    <div className="encounter-place-hexrow">
      <label className="encounter-place-field" htmlFor="encounter-place-col">
        <span className="ct-label">Col</span>
        <input
          id="encounter-place-col"
          className="ct-input"
          type="number"
          min={0}
          max={colMax}
          value={col}
          onChange={(e) => onColChange(e.target.value)}
        />
      </label>
      <label className="encounter-place-field" htmlFor="encounter-place-row">
        <span className="ct-label">Row</span>
        <input
          id="encounter-place-row"
          className="ct-input"
          type="number"
          min={0}
          max={rowMax}
          value={row}
          onChange={(e) => onRowChange(e.target.value)}
        />
      </label>
    </div>
  );
}

function EncounterPlaceOnMap({ campaignName, encounterName, isLocalhost, onToast }) {
  const [open, setOpen] = useState(false);
  // The campaign's outdoor maps (null = the open-time list load is in flight).
  const [maps, setMaps] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [selectedSlug, setSelectedSlug] = useState('');
  // The selected map's loaded document — the source of the board's grid
  // dimensions (the picker's bounds) AND the write base (the whole-doc PUT
  // carries every stored field, so the replace can never clobber the doc).
  const [doc, setDoc] = useState(null);
  const [docError, setDocError] = useState(null);
  const [col, setCol] = useState('');
  const [row, setRow] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [error, setError] = useState(null);
  const [placing, setPlacing] = useState(false);
  // Monotonic load sequence: a fast map switch must never let the PREVIOUS
  // map's document land under the new selection (the loader's targetRef law —
  // a stale doc would write the placement onto the wrong board).
  const loadSeqRef = useRef(0);

  // F11 family law: shared Escape/backdrop dismiss, blocked while a write is
  // in flight (the carve twin's disabled-Cancel law). The close contract:
  // every transient leg resets (the encounter's own name is the parent's
  // state; the draft, selection, hex, toggle and errors are this modal's) —
  // a reopen is always honest, never a stale selection.
  const closeModal = () => {
    setOpen(false);
    setSelectedSlug('');
    setDoc(null);
    setCol('');
    setRow('');
    setRepeat(false);
    setError(null);
    setDocError(null);
  };

  const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } = useModalDismiss(
    closeModal,
    { disabled: placing, panelSelector: '.encounter-place-modal' }
  );

  // The outdoor list loads on every open (the Maps view can create/delete
  // between placements); indoor/settlement rows never offer (R7: outdoor
  // hexes only).
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setMaps(null);
    setLoadError(null);
    mapsService.loadMaps(campaignName)
      .then((data) => {
        if (cancelled) return;
        setMaps((data.maps || []).filter((m) => m.type === 'outdoor'));
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message || 'Failed to load maps');
      });
    return () => { cancelled = true; };
  }, [open, campaignName]);

  // GM-only door + saved-encounter-only (see the header note). Placed AFTER
  // every hook — the hook count never changes across renders.
  if (!isLocalhost || !encounterName) return null;

  const handleMapChange = (event) => {
    const slug = event.target.value;
    const seq = ++loadSeqRef.current;
    setSelectedSlug(slug);
    setCol('');
    setRow('');
    setDocError(null);
    if (!slug) {
      setDoc(null);
      return;
    }
    mapsService.loadMapData(campaignName, slug)
      .then((loaded) => {
        if (loadSeqRef.current !== seq) return; // superseded by a newer pick
        setDoc(loaded);
      })
      .catch((err) => {
        if (loadSeqRef.current !== seq) return;
        setDocError(err.message || 'Failed to load the map');
      });
  };

  // The blank col/row guards double as the Enter-key lane's honest refusal
  // (the commit button disables only on the map-selection legs — the
  // EncounterModal save-button law); placeRefusal owns every verdict.
  const handlePlace = async () => {
    const refusal = placeRefusal(doc, selectedSlug, col, row);
    if (refusal) {
      setError(refusal);
      return;
    }
    setPlacing(true);
    try {
      // Key absence is the canonical no-placements shape (the loader's
      // empty-list default); the new row APPENDS — the whole-doc replace
      // carries every other stored field untouched.
      const existing = Array.isArray(doc.placedEncounters) ? doc.placedEncounters : [];
      const entry = {
        id: utils.safeUuid(),
        encounterId: encounterName,
        col: Number(col),
        row: Number(row),
        repeat,
      };
      await mapsService.saveMapData(campaignName, selectedSlug, {
        ...doc,
        placedEncounters: [...existing, entry],
      });
      onToast?.(`Placed "${formatEncounterName(encounterName)}" on ${doc.displayName || selectedSlug}`);
      closeModal();
    } catch {
      // No console.error here — the service owns the single log line
      // (c5d784d1f single-layer canon); this leaf owns the inline copy and
      // the modal stays open so the GM can retry or fix the hex.
      setError('Failed to place the encounter on the map');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <>
      <button
        className="ct-btn"
        onClick={() => setOpen(true)}
        title={`Place "${formatEncounterName(encounterName)}" on an outdoor map hex`}
      >
        <i className="fa-solid fa-map-location-dot" aria-hidden="true" />
        Place on Map
      </button>
      {open && (
        <div
          className="ct-modal-overlay"
          role="presentation"
          onKeyDown={handleKeyDown}
          onMouseDown={handleOverlayMouseDown}
          onClick={handleOverlayClick}
        >
          <div className="ct-modal encounter-place-modal" role="dialog" aria-modal="true" aria-labelledby="encounter-place-title">
            <div className="ct-modal-header">
              <h3 id="encounter-place-title">Place on Outdoor Map</h3>
              <button className="ct-modal-close" onClick={closeModal} aria-label="Close">
                &times;
              </button>
            </div>

            <div className="ct-modal-body">
              {error && <div className="encounter-modal-error" role="alert">{error}</div>}

              <MapListFace
                maps={maps}
                loadError={loadError}
                selectedSlug={selectedSlug}
                onChange={handleMapChange}
              />

              {docError && <div className="encounter-modal-error" role="alert">{docError}</div>}

              {doc && !docError && (
                <>
                  <HexCoordFields
                    doc={doc}
                    col={col}
                    row={row}
                    onColChange={setCol}
                    onRowChange={setRow}
                  />

                  <label className="encounter-place-repeat">
                    <input
                      type="checkbox"
                      checked={repeat}
                      onChange={(e) => setRepeat(e.target.checked)}
                    />
                    Repeat — keep this ambush zone alive after it fires (off = one-shot, consumed on fire)
                  </label>
                </>
              )}
            </div>

            <div className="ct-modal-footer">
              <span className="encounter-place-hint">
                {doc && !docError ? `Board: ${doc.hexCols} × ${doc.gridSize} hexes` : ''}
              </span>
              <div className="ct-modal-buttons">
                <button type="button" className="ct-btn" onClick={closeModal} disabled={placing}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="ct-btn ct-btn-primary"
                  onClick={handlePlace}
                  disabled={placing || !doc || Boolean(docError)}
                >
                  {placing ? 'Placing...' : 'Place Encounter'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default EncounterPlaceOnMap;
