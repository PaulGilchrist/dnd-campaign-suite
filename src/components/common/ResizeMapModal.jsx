// @maintained-by-ai
// Directional map resize form (plan .opencode/plans/map-resize.md) — the shared
// modal behind the Resize buttons in the hex / indoor / settlement editor
// toolbars. The GM grows or shrinks the board toward a diagonal corner (the
// one-direction-is-two-axes law: NE/SE/SW/NW keeps the board square), and the
// server renumbers the whole grid. This component owns the FORM (mode, compass
// picker, amount, live preview) + the destructive-confirm tier for shrink; the
// service call + success hand-off live here too, with the host supplying
// onResized for its own toast lane.
//
// Hex even-amount law: the offset lattice tiles with a 2-row period, so hex
// amounts step by 2 (the server refuses odd amounts with the same wording —
// this is the early, in-place block the generate-modal family established).
import { useState } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import { SETTLEMENT_GRID_MIN, SETTLEMENT_GRID_MAX } from '../../config/settlementConfig.js';
import DeleteConfirmModal from './DeleteConfirmModal.jsx';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import './ResizeMapModal.css';

// Grid bounds — the UI blocks early so the GM never fires a doomed request; the
// pure module (mapResize.js) refuses past these too, and the server is the final
// gate. The settlement bounds are imported from the shared config (the
// single-source-of-truth law); the 5..150 hex/indoor law mirrors the server's
// clampGridSize (owner ruling 2026-12-08) and the module's GRID_MIN/GRID_MAX.
const HEX_INDOOR_GRID_MIN = 5;
const HEX_INDOOR_GRID_MAX = 150;

// The largest amount this operation may carry, by kind + mode. Hex amounts are
// EVEN, so the ceiling/floor are rounded back down to the nearest even step.
function maxAmountFor(mapType, mode, gridSize) {
    if (mapType === 'outdoor') {
        const raw = mode === 'grow' ? HEX_INDOOR_GRID_MAX - gridSize : gridSize - HEX_INDOOR_GRID_MIN;
        return Math.max(0, Math.floor(raw / 2) * 2);
    }
    const [min, max] = mapType === 'settlement'
        ? [SETTLEMENT_GRID_MIN, SETTLEMENT_GRID_MAX]
        : [HEX_INDOOR_GRID_MIN, HEX_INDOOR_GRID_MAX];
    return Math.max(0, mode === 'grow' ? max - gridSize : gridSize - min);
}

// The compass buttons in board-corner order (row 0 = north, col 0 = west).
const COMPASS = [
    { direction: 'NW', label: 'NW', title: 'Grow or shrink toward the north-west' },
    { direction: 'NE', label: 'NE', title: 'Grow or shrink toward the north-east' },
    { direction: 'SW', label: 'SW', title: 'Grow or shrink toward the south-west' },
    { direction: 'SE', label: 'SE', title: 'Grow or shrink toward the south-east' },
];

// Hoisted so the picker's active-class ternaries stay out of the modal's own
// complexity budget — a 2×2 grid laid out as the board's four corners.
function DirectionCompass({ direction, onSelect }) {
    return (
        <div className="resize-map-compass" role="group" aria-label="Resize direction">
            {COMPASS.map(({ direction: dir, label, title }) => (
                <button
                    key={dir}
                    type="button"
                    className={`resize-map-compass-btn ${direction === dir ? 'active' : ''}`}
                    aria-pressed={direction === dir}
                    title={title}
                    onClick={() => onSelect(dir)}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}

// The early block (the generate-modal family's block law): a non-positive,
// odd-hex, or over-max amount is refused in place — no doomed request. Hoisted
// out of the component for the same complexity reason as DirectionCompass.
function amountValidationError({ mapType, mode, amount, maxAmount }) {
    if (!Number.isFinite(amount) || amount < 1) return 'Amount must be a positive whole number.';
    if (mapType === 'outdoor' && amount % 2 !== 0) {
        return 'Hex maps grow and shrink in EVEN steps — the hex lattice tiles in 2-row periods.';
    }
    if (amount > maxAmount) {
        return mode === 'grow'
            ? `The board cannot grow by more than ${maxAmount} (the grid ceiling).`
            : `The board cannot shrink by more than ${maxAmount} (the grid floor).`;
    }
    return null;
}

// Hoisted presentational pieces — the JSX conditionals live HERE, in their own
// complexity scopes, keeping the ResizeMapModal component under the ceiling.
function ModeToggle({ mode, onModeChange }) {
    return (
        <div className="resize-map-mode-options">
            <button
                type="button"
                className={`resize-map-mode-btn ${mode === 'grow' ? 'active' : ''}`}
                aria-pressed={mode === 'grow'}
                onClick={() => onModeChange('grow')}
            >
                <i className="fa-solid fa-expand" aria-hidden="true"></i> Grow
            </button>
            <button
                type="button"
                className={`resize-map-mode-btn ${mode === 'shrink' ? 'active' : ''}`}
                aria-pressed={mode === 'shrink'}
                onClick={() => onModeChange('shrink')}
            >
                <i className="fa-solid fa-compress" aria-hidden="true"></i> Shrink
            </button>
        </div>
    );
}

function AmountField({ isHex, amount, maxAmount, preview, onAmountChange, disabled }) {
    return (
        <div className="resize-map-field">
            <label className="resize-map-field-label" htmlFor="resize-map-amount">
                Amount {isHex ? '(even)' : ''}
            </label>
            <input
                id="resize-map-amount"
                type="number"
                min={isHex ? 2 : 1}
                max={maxAmount}
                step={isHex ? 2 : 1}
                value={amount}
                onChange={onAmountChange}
                disabled={disabled}
            />
            <span className="resize-map-hint">
                {preview}
                {isHex ? ' — hex steps are even (the lattice tiles in 2-row periods).' : ''}
            </span>
        </div>
    );
}

function primaryLabelFor(mode, parsedAmount) {
    if (mode !== 'grow') return 'Shrink…';
    return `Grow by ${Number.isFinite(parsedAmount) ? parsedAmount : ''}`;
}

// "26×30 → 36×40 hexes" (hex) / "30×30 → 40×40 cells" (indoor/settlement).
function previewLine({ mapType, gridSize, hexCols, amount, mode }) {
    const isHex = mapType === 'outdoor';
    const sign = mode === 'grow' ? 1 : -1;
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    const newSize = gridSize + sign * safeAmount;
    const cur = isHex ? `${hexCols}×${gridSize}` : `${gridSize}×${gridSize}`;
    const next = isHex ? `${hexCols + sign * safeAmount}×${newSize}` : `${newSize}×${newSize}`;
    const unit = isHex ? 'hexes' : 'cells';
    return `${cur} → ${next} ${unit}`;
}

function ResizeMapModal({ campaignName, mapName, mapType, gridSize, hexCols, onClose, onResized }) {
    const [mode, setMode] = useState('grow');
    const [direction, setDirection] = useState('NE');
    const [amount, setAmount] = useState('10');
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    // Shrink stages the shared named-confirm tier before it writes (the
    // delete/regenerate a11y idiom): the plan stays visible behind it.
    const [confirmingShrink, setConfirmingShrink] = useState(false);

    const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } = useModalDismiss(
        onClose,
        { disabled: submitting || confirmingShrink, panelSelector: '.resize-map-modal' },
    );

    const maxAmount = maxAmountFor(mapType, mode, gridSize);
    const parsedAmount = Number.parseInt(amount, 10);

    // Early block (the generate-modal family's block law): a non-positive,
    // odd-hex, or over-max amount is refused in place — no doomed request.
    const validationError = amountValidationError({ mapType, mode, amount: parsedAmount, maxAmount });

    const editAmount = (event) => { setError(null); setAmount(event.target.value); };
    const editMode = (nextMode) => { setError(null); setMode(nextMode); };

    const submit = async () => {
        setSubmitting(true);
        setError(null);
        try {
            const result = await mapsService.resizeMap(campaignName, mapName, {
                direction,
                amount: parsedAmount,
                mode,
            });
            onResized?.(result);
            onClose();
        } catch (err) {
            setError(err.message || 'Failed to resize map');
        } finally {
            setSubmitting(false);
        }
    };

    const handlePrimary = () => {
        if (validationError) { setError(validationError); return; }
        if (mode === 'shrink') { setConfirmingShrink(true); return; }
        submit();
    };

    const isHex = mapType === 'outdoor';
    const primaryLabel = primaryLabelFor(mode, parsedAmount);

    return (
        <div
            className="resize-map-modal-overlay"
            onKeyDown={handleKeyDown}
            onMouseDown={handleOverlayMouseDown}
            onClick={handleOverlayClick}
        >
            <div className="resize-map-modal" role="dialog" aria-modal="true" aria-label="Resize map">
                <h3>Resize Map</h3>
                <p className="resize-map-subtitle">
                    Grow or shrink the board toward a corner — one direction becomes two, so the board stays square
                    and every coordinate is renumbered to match.
                </p>

                {error && <div className="resize-map-error" role="alert">{error}</div>}

                <div className="resize-map-form">
                    <div className="resize-map-field">
                        <span className="resize-map-field-label">Operation</span>
                        <ModeToggle mode={mode} onModeChange={editMode} />
                    </div>

                    <div className="resize-map-field">
                        <span className="resize-map-field-label">
                            <i className="fa-solid fa-compass" aria-hidden="true"></i> Direction
                        </span>
                        <DirectionCompass direction={direction} onSelect={(dir) => { setError(null); setDirection(dir); }} />
                    </div>

                    <AmountField
                        isHex={isHex}
                        amount={amount}
                        maxAmount={maxAmount}
                        preview={previewLine({ mapType, gridSize, hexCols, amount: parsedAmount, mode })}
                        onAmountChange={editAmount}
                        disabled={submitting}
                    />

                    {mode === 'shrink' && (
                        <div className="resize-map-warning">
                            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                            {' '}Shrinking permanently removes the {direction} strip. Anything in it — terrain, POIs,
                            roads, rivers, walls, items, buildings and journey trail — is destroyed, and tokens at the
                            edge are pulled back onto the board. This <strong>cannot be undone</strong>.
                        </div>
                    )}
                </div>

                <div className="resize-map-actions">
                    <button type="button" onClick={onClose} disabled={submitting}>Cancel</button>
                    <button
                        type="button"
                        className="resize-map-primary-btn"
                        onClick={handlePrimary}
                        disabled={submitting || !Number.isFinite(parsedAmount) || parsedAmount < 1}
                    >
                        {submitting ? 'Resizing…' : primaryLabel}
                    </button>
                </div>
            </div>

            {confirmingShrink && (
                <DeleteConfirmModal
                    titleId="resize-map-shrink-title"
                    title="Shrink Map"
                    confirmLabel="Yes, Shrink Permanently"
                    confirmDisabled={submitting}
                    onCancel={() => setConfirmingShrink(false)}
                    onConfirm={() => { setConfirmingShrink(false); submit(); }}
                >
                    Remove the {direction} {isHex ? `${parsedAmount}-hex` : `${parsedAmount}-cell`} strip from{' '}
                    <strong>{mapName}</strong>? Everything in that strip is permanently destroyed. This{' '}
                    <strong>cannot be undone</strong>.
                </DeleteConfirmModal>
            )}
        </div>
    );
}

export default ResizeMapModal;
