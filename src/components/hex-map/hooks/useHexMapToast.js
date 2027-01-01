// @maintained-by-ai
import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Display-only single-slot toast state for the hex lane (hoisted out of
 * HexMap.jsx to keep its body under the max-statements cap; the indoor twin
 * is map/hooks/useEphemeralToast.js — same single-slot contract: a later
 * non-sticky show() REPLACES a showing sticky notice). show(text, duration)
 * displays + (re)arms the auto-hide after `duration` ms — every consumer's
 * (message, duration) face is unchanged. show(text, duration, { sticky: true })
 * displays a notice that NEVER auto-hides (backlog 2027-01-01: the encounter-
 * start refusal at the hex marker-menu + POI-popover doors must stay legible
 * the way it already does at the indoor token-menu door); sticky renders a
 * visible × dismiss control (TravelToast.jsx) and clears via dismiss(). The
 * timer touches NOTHING but the local display flag — never game state, see
 * AGENTS.md "No Game Timers".
 */
function useHexMapToast() {
    // { text, sticky } | null — single slot (null = idle)
    const [notice, setNotice] = useState(null);
    const toastTimerRef = useRef(null);

    const show = useCallback((text, duration, options) => {
        clearTimeout(toastTimerRef.current);
        const sticky = options?.sticky === true;
        setNotice({ text, sticky });
        // toast auto-hide (display only, no game state); sticky notices wait
        // for an explicit dismiss() instead — duration is ignored (never a
        // game timer).
        if (!sticky) {
            toastTimerRef.current = setTimeout(() => setNotice(null), duration);
        }
    }, []);

    const dismiss = useCallback(() => {
        clearTimeout(toastTimerRef.current);
        setNotice(null);
    }, []);

    useEffect(() => () => clearTimeout(toastTimerRef.current), []);

    return {
        message: notice ? notice.text : null,
        sticky: notice ? notice.sticky : false,
        show,
        dismiss,
    };
}

export default useHexMapToast;
