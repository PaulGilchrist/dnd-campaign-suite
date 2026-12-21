import React, { useState, useCallback } from 'react';
import { armSymbolGlyph } from '../../../services/automation/handlers/spells/symbolHandler.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import './SymbolGlyphModal.css';

/**
 * THEME 3 (owner ruling 2026-12-21 — Symbol build): the cast-lane glyph
 * chooser. The handler (symbolHandler.handle, reached through the GZ leg's
 * synthesized {type:'symbol'} token) returns this modal; the caster picks
 * ONE glyph — the pick ARMS the glyph as state on the caster's card
 * ("until dispelled or triggered"). The edition split rides the payload
 * (handler resolved it via is2024): 2014 offers 8 glyphs / 4 save types,
 * 2024 offers 6 glyphs / 2 save types — the tables are the rows' own
 * verified glyph data (symbolHandler.js header quotes both rows).
 *
 * Mount/lifecycle twin: EyebiteEffectModal's chooser stage (same sp-overlay
 * shell + entrance-focus hook). One-stage commit: clicking a glyph arms it
 * and closes — the 'symbol_armed' log row + the GM board badge are the
 * feedback (the trigger itself is the GM's, on the initiative card).
 */
function SymbolGlyphModal({ attackerName, saveDc, campaignName, slotLevel, edition, glyphs = [], deathDamageExpression, onClose }) {
    const [refusal, setRefusal] = useState(null);
    const [arming, setArming] = useState(false);
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleChooseGlyph = useCallback(async (glyph) => {
        if (arming) return;
        setArming(true);
        const result = await armSymbolGlyph({
            casterName: attackerName,
            glyphKey: glyph.key,
            saveDc,
            slotLevel,
            edition,
            deathDamageExpression,
            campaignName,
        });
        setArming(false);
        if (result.armed) {
            onClose();
        } else {
            // The service logged the refusal row + console.error (no-fallback
            // law) — the note carries the honest copy; nothing was written.
            setRefusal(result.description || 'Symbol refused — see the campaign log. Nothing was inscribed.');
        }
    }, [attackerName, saveDc, slotLevel, edition, deathDamageExpression, campaignName, arming, onClose]);

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-scroll"></i> Symbol
                </div>
                <div className="sp-body">
                    <p>
                        Choose the glyph to inscribe (DC {saveDc}). The glyph is armed until
                        dispelled or triggered — the GM triggers it from the initiative tracker
                        and selects the creatures in the 60-foot sphere.
                    </p>
                    {refusal && (
                        <p className="sp-note sp-note-danger" role="alert" data-testid="symbol-glyph-refusal">
                            <i className="fa-solid fa-triangle-exclamation"></i> {refusal}
                        </p>
                    )}
                    <div className="symbol-glyphs-list">
                        {glyphs.map(glyph => (
                            <button
                                key={glyph.key}
                                className="symbol-glyph-btn"
                                onClick={() => handleChooseGlyph(glyph)}
                                disabled={arming}
                                type="button"
                            >
                                <strong>{glyph.label}</strong>
                                <span className="symbol-glyph-desc">
                                    {glyph.chooserText}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
}

export default SymbolGlyphModal;