// @maintained-by-ai
// The app's in-app named-delete confirm — a11y tier introduced for the MapsManager
// "Delete Map" dialog (681199249), extracted VERBATIM from MapsManager.jsx so the
// indoor map editor's token/prop/player removal lanes ride the SAME dialog instead
// of a native window.confirm (backlog 2026-11-01 AZ2). Structure preserved:
// role="dialog" + aria-modal + heading-labelled-by + initial focus on the dialog's
// first focusable element + two-way Tab trap + Cancel / `.delete-confirm-btn`
// action row. Escape and a pure backdrop click route to onCancel (backlog
// 2026-11-13 AD — WAI-ARIA modal-dismiss parity for the whole family). Rides
// the neutral global `.modal-shell-*` confirmation shell
// (App.css, backlog EN 2026-11-08) — the visuals were copied VERBATIM from
// the original `.maps-manager-modal*` chrome so every consumer renders
// byte-equivalent while combat/hostile confirms no longer borrow a
// maps-manager class name (style-bleed guard); App.css is imported globally
// by App.jsx, so no per-component CSS import is needed here.
import { useEffect, useRef } from 'react';

// Focusable-element probe for the dialog's focus trap (mirrors the semantics
// AiInstructionModal established for role="dialog" overlays; a shared trap hook
// does not exist app-wide yet, so it lives beside its dialogs).
const MODAL_FOCUSABLE_SELECTOR =
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function getModalFocusable(modalEl) {
    return Array.from(modalEl.querySelectorAll(MODAL_FOCUSABLE_SELECTOR)).filter(el => !el.disabled);
}

// Optional typed-name extension (backlog 2026-11-04 CO, campaign-delete lane):
// pass `typedConfirm={{ label, value, onChange, placeholder }}` to arm an
// exact-name input ABOVE the action row (the shared modal's initial focus lands
// on it, being the first focusable element), and `error` to surface inline copy
// (role="alert") WITHOUT closing the dialog — the destructive lanes that used to
// ride a raw window.prompt for the typed gate. `placeholder` is optional
// (backlog 2026-11-18 LA): only the campaign-delete host supplies it (the exact
// name, mirroring the rename modal's `placeholder={campaignName}` idiom);
// consumers that omit it — or both props — render byte-identical to the
// original tier (pinned by DeleteConfirmModal.test.jsx).
// Optional `confirmDisabled` (owner decision 2026-11-11): hosts whose typed-name
// gate must live IN the button pass it true until the input matches — mirroring
// the app's gated-button pattern (e.g. the rename modal's disabled Confirm).
// Omitted (falsy) consumers keep the button always enabled as before.
// Optional `hideCancel` (improve 2026-12-07 run BR, upload-notice faces): single-CTA
// NOTICES (the action already happened — both buttons merely closed) render ONLY the
// confirm button; no Cancel exists in the DOM, so the dialog never implies an undo.
// `onCancel` still routes Escape and pure-backdrop dismiss, and initial focus moves
// to the lone button. Omitted (falsy) consumers keep the two-button row byte-identical.
function DeleteConfirmModal({ titleId, title, confirmLabel, onCancel, onConfirm, children, typedConfirm, error, confirmDisabled = false, hideCancel = false }) {
    const modalRef = useRef(null);
    // True while the in-flight drag STARTED inside the dialog panel, so a
    // mouseup that lands on the backdrop (text selection dragged off the
    // panel) never dismisses — only a mousedown+click fully on the backdrop
    // counts as a click-outside (backlog 2026-11-13 AD).
    const panelMouseDownRef = useRef(false);

    // Move focus into the dialog when it opens so keyboard and screen-reader
    // users land on the confirm instead of behind the backdrop.
    useEffect(() => {
        const focusable = getModalFocusable(modalRef.current);
        if (focusable.length > 0) {
            focusable[0].focus();
        }
    }, []);

    // Focus trap: while focus is inside the dialog, Tab from the LAST element
    // wraps to the FIRST and Shift+Tab from the FIRST wraps to the LAST.
    // Escape routes to onCancel (backlog 2026-11-13 AD, WAI-ARIA modal law:
    // a role="dialog" always answers Escape): the Cancel lane it shares with
    // the button is fully inert for every consumer (useDeleteRequest's
    // cancel is a no-write, the reject/clear/admin lanes close the arm), so
    // the destructive confirm can never fire through this path.
    const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
            onCancel();
            return;
        }
        if (e.key !== 'Tab') return;
        const focusable = getModalFocusable(modalRef.current);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (!modalRef.current.contains(active)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
        }
    };

    // Backdrop dismiss (backlog 2026-11-13 AD): mirrors the house
    // overlay-convention (EncounterModal.jsx:110-121, DiceTray.jsx:79-89) —
    // role="presentation", clicks bubbling from inside the panel are inert,
    // a pure backdrop click is onCancel only. The panelMouseDown guard adds
    // the drag safety this family needs: text selected in the dialog body
    // and released over the backdrop must not count as a backdrop click.
    const handleOverlayMouseDown = (e) => {
        panelMouseDownRef.current = Boolean(e.target.closest('.modal-shell'));
    };

    const handleOverlayClick = (e) => {
        const insidePanel = Boolean(e.target.closest('.modal-shell'));
        const dragStartedInPanel = panelMouseDownRef.current;
        panelMouseDownRef.current = false;
        if (insidePanel || dragStartedInPanel) return;
        onCancel();
    };

    return (
        <div
            className="modal-shell-overlay"
            role="presentation"
            onMouseDown={handleOverlayMouseDown}
            onClick={handleOverlayClick}
        >
            <div
                className="modal-shell"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                ref={modalRef}
                onKeyDown={handleKeyDown}
            >
                <h3 id={titleId}>{title}</h3>
                <p>{children}</p>
                {typedConfirm && (
                    <div className="delete-confirm-typed">
                        <label className="delete-confirm-typed-label" htmlFor={`${titleId}-typed-input`}>
                            {typedConfirm.label}
                        </label>
                        <input
                            id={`${titleId}-typed-input`}
                            className="delete-confirm-typed-input"
                            type="text"
                            value={typedConfirm.value}
                            onChange={(e) => typedConfirm.onChange(e.target.value)}
                            placeholder={typedConfirm.placeholder}
                            autoComplete="off"
                        />
                    </div>
                )}
                {error && (
                    <p className="delete-confirm-error" role="alert">{error}</p>
                )}
                <div className="modal-shell-actions">
                    {!hideCancel && (
                        <button onClick={onCancel}>Cancel</button>
                    )}
                    <button className="delete-confirm-btn" onClick={onConfirm} disabled={confirmDisabled}>
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default DeleteConfirmModal;
