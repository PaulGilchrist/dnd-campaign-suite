// P2-02: map-manager row thumbnail — the mini canvas render of the map
// document (services/maps/mapThumbnail.js owns the painting; this component
// owns the lifecycle). LAZY lane: the doc fetch fires only when the row
// scrolls into view (IntersectionObserver), keeping mount-time whole-doc GETs
// viewport-bounded (the VX list-envelope law's spirit — the list row itself
// never fetches). jsdom carries no observer AND no canvas context: the draw
// runs immediately and the painter's honest refusal shows the icon
// placeholder, never a silent blank square.
//
// Invalidation: the editor broadcasts map-data-<campaign>-<slug> on every
// save; MapsManager bumps a per-slug epoch and the effect re-runs, so an
// edited map's thumbnail refreshes without a server-side cache.
import { useEffect, useRef, useState } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import { drawMapThumbnail, THUMB_SIZE } from '../../services/maps/mapThumbnail.js';

export default function MapThumbnail({ campaignName, map, epoch = 0 }) {
    const canvasRef = useRef(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
        let cancelled = false;
        const draw = async () => {
            try {
                const doc = await mapsService.loadMapData(campaignName, map.fileName);
                if (cancelled || !canvasRef.current) return;
                if (!drawMapThumbnail(canvasRef.current, doc)) setFailed(true);
            } catch (err) {
                console.error(`[MapThumbnail] thumbnail for "${map.name}" failed`, err);
                if (!cancelled) setFailed(true);
            }
        };
        // globalThis reference: the eslint browser-globals list doesn't carry
        // IntersectionObserver (a feature probe, not game state — the
        // no-window-access law targets stored game state only).
        const IO = globalThis.IntersectionObserver;
        if (typeof IO === 'undefined') {
            // No observer (jsdom / test surfaces): NEVER fetch — the list-mount
            // zero-probe law stays intact everywhere; the honest icon face shows
            // instead of a canvas this surface cannot paint.
            setFailed(true);
            return undefined;
        }
        const io = new IO((entries) => {
            for (const entry of entries) {
                if (entry.isIntersecting) {
                    io.disconnect();
                    draw();
                }
            }
        });
        io.observe(canvasRef.current);
        return () => { cancelled = true; io.disconnect(); };
    }, [campaignName, map.fileName, map.name, epoch]);

    if (failed) {
        return (
            <span className="map-thumb map-thumb-failed" aria-hidden="true">
                <i className="fa-solid fa-map" />
            </span>
        );
    }
    return (
        <canvas
            ref={canvasRef}
            className="map-thumb"
            width={THUMB_SIZE}
            height={THUMB_SIZE}
            aria-hidden="true"
        />
    );
}
