# bug-dice-reroll-asset-error-stale-die

### Summary
When a dice-tray RE-ROLL fails to load its die asset (GLB fetch error) while a previous die is still resting on the 3D stage, the previous die stays rendered frozen on screen and its transparent hit-box (175×175, `pointer-events: auto`) stays placed over page content — the component's documented invariant "a failed die-asset load leaves the error message on screen with no die to click (the hit-box is never placed)" only holds for a FIRST-roll failure, not a re-roll failure.

### Steps to reproduce
1. In test-campaign (localhost GM tab), click any tray button (e.g. **Roll d12**) and let the die settle — the die + its result badge rest on the stage (full-window z-900 overlay).
2. Arm a failing asset: in DevTools/Playwright, intercept/abort `**/models/dice/d8.glb` (any fetch failure of the die GLB works — e.g. `page.route('**/models/dice/d8.glb', r => r.abort())`).
3. Click **Roll d8** (the re-roll).
4. Observe the stage.

### Expected behavior
Per `src/components/dice-roller/DiceStage.jsx` lines 29-32: "A failed die-asset load leaves the error message on screen with no die to click (the hit-box is never placed), so the error gets its own escape hatch." The failed roll should leave the stage with the error chip and NO clickable die / placed hit-box.

### Actual behavior
- The error chip (`dice-stage-error`, "Failed to fetch", role=alert + × button) appears correctly, the badge clears, and ZERO log rows are stamped (all honest — verified: log count unchanged across the failed roll).
- BUT the previous die's mesh stays rendered frozen on stage (screenshot: `tests/e2e/screenshots/dice-asset-error-stale-die.png` shows the stale d12 frozen next to the "Failed to fetch" chip), and the hit-box button keeps its last placed geometry (175×175 at the old die's position, `display:block`, `pointer-events:auto`, `opacity:1`); `document.elementFromPoint` at its center returns `dice-hit` — a transparent click absorber sits over page content during the error state, and a click there dismisses the whole stage instead of reaching the page underneath.
- The stale hit-box's `aria-label` also misrepresents the state: it reads "Dismiss the d8" (the FAILED die type) while displaying the previous die (d12).
- Root cause (confident, code-read): `DiceScene.roll()` (diceScene.js:201-227) awaits `_model(t)` BEFORE `_clearDice()` (line 208), so a rejected model promise throws into the `catch` (line 224) without ever clearing the previous dice or re-placing/resetting the hit-box overlay; `_placeOverlay()` (line 257) early-returns on `this.dice.length === 0` but the dice array was never emptied. On a first-roll failure the dice array is empty from the start, so the hit-box is indeed never placed — the documented invariant only covers that case.
- All escape hatches still work (chip × button, Escape, and clicking the stale die all dismiss the stage), and a retry after un-aborting the route rolls clean (the failed model is dropped from the cache, `promise.catch(() => this.models.delete(dieType))`) — verified.

### Likely location
`src/components/dice-roller/diceScene.js` — `roll()` (lines 201-227): `_clearDice()` runs after the model-load awaits; a load failure leaves `this.dice` (and the imperatively-placed hit-box/badge styles) untouched. Confident (code-read + live witness).

### Suggested fix
In `DiceScene.roll()`, move `_clearDice()` (plus a hit-box/badge reset — e.g. zeroing the hit element's inline geometry or hiding it) BEFORE the `await this._model(t)` / `await Promise.all(...)` loads, or in the `catch` block clear the dice and reset the overlay before calling `callbacks.onError`. Alternatively, have `DiceStage` hide/neutralize the hit-box while `error` is set (e.g. a CSS class on the stage that sets `.dice-hit { pointer-events: none; }` in the error state) so the error state can never carry a placed click absorber. Either keeps the documented invariant true for both first-roll and re-roll failures.

### Severity
Minor UX issue — every dismissal path works (chip ×, Escape, stale-die click), no false data is produced (badge cleared, zero log rows), and retry recovers cleanly; but the component's own documented invariant is violated in the re-roll case, leaving a frozen stale die plus a transparent 175×175 click absorber over page content during the error state, with an aria-label that names the wrong die.