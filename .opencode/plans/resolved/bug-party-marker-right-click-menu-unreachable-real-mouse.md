# bug-party-marker-right-click-menu-unreachable-real-mouse

## Summary
The hex board's party-marker context menu — `Start Encounter` (idle) and `Advance One Hex` / `Cancel Travel` (while a trip is active) — never opens from a real (trusted) right-click on the marker, because `PartyMarkerLayer`'s marker path does not `stopPropagation()` on pointerdown, so the svg root's pan-lane `setPointerCapture` steals the gesture before the `contextmenu` event reaches it. The menu renders and works when a `contextmenu` event is delivered directly to the path (synthetic dispatch), proving the affordance itself is functional but unreachable via an actual mouse.

## Steps to reproduce
Starting from a fresh boot (`npm run dev`, GM/localhost), in **test-campaign**:

1. Maps → open any outdoor hex board (e.g. the `CD2 Hex Sbx`-style sandbox, or faerun-overview).
2. Press the `Travel mode` toolbar button and click a destination hex so a trip is planned (party marker = the gold dashed hex with `P`).
3. Real-mouse right-click on the party marker (anywhere inside the gold hex — centre or off-centre): **nothing happens** — no `Advance One Hex` / `Cancel Travel` menu (DOM: `rect.party-menu-hit` count 0).
4. Control leg A (same session, same svg): right-click a POI's `rect.placed-hit-area` → `g.poi-context-menu` DOES mount (observed 1 menu with 5 items) — trusted contextmenu works on this board.
5. Control leg B (same session): dispatch `new MouseEvent('contextmenu', {bubbles:true, cancelable:true, button:2})` directly on `.party-marker-layer path` via `element.dispatchEvent` → the party menu mounts (`rect.party-menu-hit` × 2) and clicking the first hit executes `Advance One Hex` honestly (it ran the blocked-advance lane and logged a `travel|day_exhausted` row).

## Expected behavior
Right-clicking the party marker opens its context menu (the layer ships the menu UI and the `onContextMenu` handler for exactly this gesture), on par with the POI right-press menu on the same board.

## Actual behavior
Trusted right-click on the marker is silent — zero menu, zero console output. The menu is reachable only through synthetic event dispatch (i.e. effectively unreachably in real play). This also means the marker menu's `Advance One Hex` lane (the one un-disabled Advance producer while `dayExhausted` is set) is dead for real users.

## Likely location
Confident (code comment in the sibling layer names the exact law). `src/components/hex-map/PartyMarkerLayer.jsx:26` — `handlePointerDown` does `if (e.button === 2 || disabled) return;` and returns WITHOUT `e.stopPropagation()` on right button, so the event reaches the svg root's `onPointerDown`, which starts the pan lane and calls `setPointerCapture` (`src/components/hex-map/hooks/useZoomPan.js:152-153`, right button is the pan button; capture retargets the subsequent compat mouse/contextmenu events away from the path). `src/components/hex-map/POILayer.jsx:129-130` documents this exact hazard verbatim — "The enterable rect MUST stopPropagation on pointerdown: the svg root calls setPointerCapture in its onPointerDown (pan/paint lanes)" — and its hit rects obey it (`:145`, `:157` area), which is why the POI menu works and the party menu does not.

## Suggested fix
Mirror the POILayer pattern in `PartyMarkerLayer`: in `handlePointerDown`, when `e.button === 2` (and/or when `disabled`), call `e.stopPropagation()` before returning — or attach `onPointerDown={(e) => e.stopPropagation()}` alongside the existing `onContextMenu` on the marker path. The root contextmenu `preventDefault` (HexMap svg) should then never see the gesture and the React `onContextMenu` on the path will fire for real mice. Add a regression pin: trusted `page.mouse` right-click at the marker centre mounts `.party-menu-hit` ×2 while a trip is active (and the Start Encounter menu when idle), mirroring the existing POI context-menu tests.

## Severity
Broken feature — a shipped, discoverable-looking affordance (three commands, including the only un-disabled Advance producer during exhaustion) is inert under real mouse input; only synthetic dispatch reaches it. No data-integrity risk (the underlying lanes are honest when reached).

## Resolution
FIXED 2026-12-09 — root cause confirmed exactly as diagnosed: `PartyMarkerLayer.handlePointerDown` returned on `e.button === 2` WITHOUT `stopPropagation()`, so the pointerdown reached the svg root's `onPointerDown` (HexMap.jsx ~:874), which runs the pan lane (`handlePanStart` accepts buttons 0 and 2) and calls `setPointerCapture` — capture retargets the ensuing `contextmenu` away from the marker path, so its `onContextMenu` never fired for a real mouse. The sibling POILayer hit rects obey this exact law (comment at `POILayer.jsx:129-135`) and that is why the POI right-press menu worked while the party menu did not.

**Files changed:**
- `src/components/hex-map/PartyMarkerLayer.jsx` — `handlePointerDown` now calls `e.stopPropagation()` before returning on the right button (mirrors the POILayer pattern, with the hazard documented in a comment). Left-button drag lane and the `disabled` (mid-trip) left-press pan pass-through are unchanged.
- `src/components/hex-map/PartyMarkerLayer.context-menu-real-mouse.test.jsx` — NEW regression pin mirroring `POILayer.enter-click.test.jsx`: renders the layer inside a harness svg whose root captures on every pointerdown (the live capture seam), dispatches the full trusted-shape right-press (native bubbling `pointerdown(button 2)` → `contextmenu`), and locks: root pointerdown + `setPointerCapture` + root contextmenu NEVER fire; `onContextMenu` forwards the marker position; the menu mounts through HexMap's `contextMenuOpen` wiring (`rect.party-menu-hit` ×2 with Advance/Cancel while a trip is active, ×1 Start Encounter when idle); menu hit clicks fire `onAdvance`/`onCancelTravel`; right-presses on the canvas beneath still reach the root and capture (right-drag pan preserved); left-press on the marker still owns its drag lane.
- Dual-ruleset check: no 2024 twin for this component (pure UI layer, rules-independent). No new log lanes — menu commands route through the existing `handleAdvance`/`cancelTravel` lanes which already log.

**Live verification (test-campaign, fresh `npm run dev`, API sandbox map `PF Hex Sbx` 9×10, created → ridden → DELETED):**
- Pre-fix repro re-derived exactly: Travel mode armed + destination hex-click planned a 6-point trip (mode `planning`); trusted `page.mouse` right-click at the marker centre → `rect.party-menu-hit` count **0**, zero console output; control leg: synthetic `contextmenu` dispatch on `.party-marker-layer path` → menu mounts ×2 (`Advance One Hex`/`Cancel Travel`). Bug confirmed before touching code.
- Post-fix, same repro steps: trusted right-click on the marker (trip active) → `.party-menu-hit` ×2, menu text `Advance One HexCancel Travel`; a real click on the Cancel Travel hit committed honestly (stored `travel-mode` → `inactive`); after quiet dismissal, trusted right-click while idle → `.party-menu-hit` ×1 with `Start Encounter`. Zero console errors.
- Adjacent sanity all clean: trusted right-click on a probe POI's `rect.placed-hit-area` still mounts `g.poi-context-menu` (1); right-drag and left-drag pans move the viewBox when zoomed in (the fit-zoom zero-delta face is the documented pan-clamp law, not a regression); left-click on the canvas dismisses the party menu.
- Hygiene: sandbox map deleted (ghost 404), maps dir md5 byte-identical to entry (`146434c1…`), Admin clear restored change-data to `{}`, campaign log at 0 rows, zero character/entity disk churn (mtimes pre-date the session).

**Tests:** `npx vitest run` on the new file + `PartyMarkerLayer.test.jsx` → 17 passed; full `src/components/hex-map/` folder → **664 passed**; `npm run lint` → zero warnings; `node .opencode/plans/no-timers-guard.mjs` → OK.
