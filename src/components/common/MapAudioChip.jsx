// @maintained-by-ai
// MapAudioChip (owner feedback 2027-01-01, cycle 18 — "indoor-map sound has
// no on-board volume/mute control"): the compact per-client audio-settings
// chip rendered on ALL THREE map toolbars — MapToolbar (indoor),
// SettlementMapToolbar (settlement), HexMapToolbar (hex). ONE shared
// component, no per-surface copies: the chip button wears its host toolbar's
// own button skin (the hosts' descendant CSS rules style it exactly like its
// siblings) and opens a small popover holding the per-client audio prefs —
// the SFX ON/OFF toggle + SFX volume slider (the EXISTING MusicSfxControls
// fragment, reused as-is so the Music view and the board faces can never
// fork behavior) plus the ambience-bed volume slider (the `bed-volume`
// channel in audioCues.js), so the looping surface/weather beds mix
// independently of the one-shot cue lane — and, beside the shared music
// slider and the NarrationControl volume knob, of music and narration.
//
// Per-seat law (the MusicSfxControls precedent): every control here is a
// localStorage UI pref (theme-toggle idiom) — the chip renders for GM and
// LAN visitors alike (NO localhost gate; sound is per-seat), with ZERO
// runtime-store writes, ZERO server traffic, ZERO new EventSource. Re-
// application is immediate via the media APIs (the audioCues setters stamp
// live pooled elements — the bed volume AND, since the 2027-01-01 QA fix,
// the SFX toggle: OFF silences the live bed, ON resumes the current
// surface's wanted bed) — no timers anywhere.
//
// Popover chrome: the narration-settings-popover card idiom (dark theme-
// agnostic card + field rows — the poi-popover/travel-panel family),
// PORTALED to <body> with position:fixed: the three toolbars live in docked
// sidebars whose overflow clipping (overflow-x:hidden on .map-sidebar /
// .hex-map-sidebar / .settlement-map-toolbar) would clip an in-flow absolute
// card at the 180px rail. The left/top computed from the button's rect at
// open time are the ONE dynamic value — the house inline-style exception
// for computed position (POIPopover.jsx header law); every other style
// lives in MapAudioChip.css. Closing is a chip re-click (the gear-popover
// idiom — no outside-click tier; the sliders write their prefs immediately,
// so there is nothing to Save).
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getBedVolume, setBedVolume } from '../../services/ui/audioCues.js';
import MusicSfxControls from '../music/MusicSfxControls.jsx';
import './MapAudioChip.css';

// The popover card's CSS width (.map-audio-popover) — the anchor math needs
// it to keep the card inside the viewport on narrow rails (POIPopover's
// CARD_WIDTH_PX law). The height is a measured estimate (~126px for the
// two field rows + padding) with headroom — the flip-below math only needs
// the right ORDER of magnitude; an exact measure would cost a second render.
const POPOVER_WIDTH_PX = 260;
const POPOVER_HEIGHT_ESTIMATE_PX = 150;
const VIEWPORT_MARGIN_PX = 8;

export default function MapAudioChip() {
    const [open, setOpen] = useState(false);
    // Viewport {left, top} stamped at open (the one computed-position value).
    const [anchor, setAnchor] = useState(null);
    const buttonRef = useRef(null);
    const [bedVolume, setBedVolumePct] = useState(() => Math.round(getBedVolume() * 100));

    const toggleOpen = () => {
        if (!open && buttonRef.current) {
            const rect = buttonRef.current.getBoundingClientRect();
            // Horizontal: clamp the card inside the viewport (POIPopover's
            // fit law). Vertical: prefer BELOW the chip, but FLIP above it
            // when the chip sits near the bottom edge (the sidebar toolbars
            // are tall — the chip can be the last row, off-screen when the
            // page is short), then clamp so the card never leaves the screen.
            const left = Math.max(
                VIEWPORT_MARGIN_PX,
                Math.min(rect.left, window.innerWidth - POPOVER_WIDTH_PX - VIEWPORT_MARGIN_PX),
            );
            const below = rect.bottom + 6;
            const above = rect.top - POPOVER_HEIGHT_ESTIMATE_PX - 6;
            const fitsBelow = below + POPOVER_HEIGHT_ESTIMATE_PX <= window.innerHeight - VIEWPORT_MARGIN_PX;
            const top = Math.max(
                VIEWPORT_MARGIN_PX,
                Math.min(fitsBelow ? below : above, window.innerHeight - POPOVER_HEIGHT_ESTIMATE_PX - VIEWPORT_MARGIN_PX),
            );
            setAnchor({ top, left });
        }
        setOpen((prev) => !prev);
    };

    // MusicSfxControls slider idiom: immediate per-seat write (the service
    // re-applies the channel to live pooled elements — no next-start delay).
    const handleBedVolume = (event) => {
        const percent = Number(event.target.value);
        setBedVolumePct(percent);
        setBedVolume(percent / 100);
    };

    return (
        <span className="map-audio-chip-wrap">
            <button
                type="button"
                ref={buttonRef}
                onClick={toggleOpen}
                aria-expanded={open}
                title="Audio settings — sound effects and ambience volume"
                aria-label="Audio settings — sound effects and ambience volume"
                data-testid="map-audio-chip"
            >
                <i className="fa-solid fa-volume-high" aria-hidden="true"></i> <span className="tb-label">Audio</span>
            </button>
            {open && anchor && createPortal(
                // The ONE dynamic value — the computed viewport position (the
                // house inline-style exception for computed position,
                // POIPopover.jsx law); every other style lives in the CSS.
                <div
                    className="map-audio-popover"
                    role="group"
                    aria-label="Audio settings"
                    data-testid="map-audio-popover"
                    style={{ top: `${anchor.top}px`, left: `${anchor.left}px` }}
                >
                    <div className="map-audio-field">
                        <span className="map-audio-field-label">Sound effects</span>
                        <div className="map-audio-sfx-row">
                            {/* The Music view's EXISTING toggle + SFX volume
                                fragment — one behavior, two doors. */}
                            <MusicSfxControls />
                        </div>
                    </div>
                    <label className="map-audio-field">
                        <span className="map-audio-field-label">Ambience bed</span>
                        <input
                            className="music-volume"
                            type="range"
                            min="0"
                            max="100"
                            value={bedVolume}
                            onChange={handleBedVolume}
                            title="Ambience bed volume"
                            aria-label="Ambience bed volume"
                            data-testid="map-audio-bed-volume"
                        />
                    </label>
                </div>,
                document.body,
            )}
        </span>
    );
}
