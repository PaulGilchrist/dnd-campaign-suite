# Bug: Indoor map metaKey-wheel zoom calls preventDefault on a passive listener — console error per wheel tick, browser page-zoom not blocked

## Summary
The indoor map board's wheel-zoom lane (`handleWheel` in `src/components/map/hooks/useZoomPan.js`, wired via React `onWheel={handleWheel}` in `Map.jsx:799`) calls `e.preventDefault()`, but React's root wheel delegation is registered PASSIVE — so every wheel tick that passes the `metaKey` gate emits `Unable to preventDefault inside passive event listener invocation.` to the console, and the browser's own Cmd/Ctrl+wheel page-zoom default is never suppressed. The hex-map twin already solved exactly this with a non-passive native listener; its comment names the hazard verbatim. The indoor hook was never migrated.

## Steps to reproduce
1. On `http://localhost:5173` (GM origin), enter `test-campaign` → Maps → `Open "<any indoor map>"` (e.g. Battle Arena or a sandbox board).
2. Open DevTools console (errors visible).
3. Hold Meta (Cmd) and scroll the mouse wheel / two-finger trackpad over the board.
4. Observe: the map zooms (the app lane works), but the console emits ONE red `Unable to preventDefault inside passive event listener invocation.` per wheel tick (witnessed live: 14 reds across a synthetic battery + one trusted CDP `Meta`+`mouse.wheel(0,-40)` gesture).
5. Control leg (hex board): `Open` an outdoor hex map, plain wheel over it — zero console errors, page scroll prevented (the hex lane registers `window.addEventListener('wheel', onNativeWheel, { passive: false })` per `src/components/hex-map/hooks/useZoomPan.js:241`, with the comment at :197-198: "React's root wheel listener is passive, where a [preventDefault would not hold]").

## Expected behavior
No console errors from wheel handling on either map surface, and the default wheel behavior (browser page zoom under Cmd/Ctrl+wheel, or page scroll) is suppressed while the map zooms — the posture the hex lane demonstrably achieves.

## Actual behavior
Indoor lane: `preventDefault` silently fails (passive listener), one console RED per wheel tick, and the browser's native Cmd+wheel page zoom is NOT prevented — so a real Cmd+scroll gesture moves the app zoom (×1.05 per accumulated 20 px) AND the browser page zoom simultaneously. Zero failed network requests; the app zoom itself is honest (strict ±20 accumulator, factor 1.05/0.95, cursor-anchored, view trio persists to the doc — all laws verified live).

## Likely location
Confident (code + live witness): `src/components/map/hooks/useZoomPan.js:221-223` (`handleWheel` → `if (!e.metaKey) return; e.preventDefault();`) mounted via React `onWheel` at `src/components/map/Map.jsx:799`. React attaches `onWheel` passive at the root container, so `preventDefault` is a no-op with a violation error. The hex twin `src/components/hex-map/hooks/useZoomPan.js` (:197-198 comment, :241 non-passive native registration) is the proven pattern.

## Suggested fix
Port the hex pattern: in the indoor `useZoomPan`, replace the returned `handleWheel`-via-`onWheel` wiring with a `useEffect` that registers `svgRef.current.addEventListener('wheel', onNativeWheel, { passive: false })` (same svg-guard law: `if (!(e.target instanceof Node) || !svg.contains(e.target)) return;`), and drop the `onWheel` prop from `Map.jsx:799`. Unit-pin: a dispatch through the React prop path should no longer exist; a non-passive listener receives the event and preventDefault holds. (Alternative considered and rejected: keep React prop and drop preventDefault — that would let the page scroll/browser-zoom leak through, which the hex comment explicitly refuses.)

## Severity
Minor UX issue — the app's own zoom still works and data lands, but every real gesture spams red console lines (a QA/noise hazard) and the un-suppressed browser page-zoom fights the map zoom on the same gesture, which is a confusing double-zoom. Not a data-integrity risk.
