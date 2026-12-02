# CampaignBuilder shape-issue notice collapses itself on hover (in-flow reveal moves the chip out from under the cursor)

## Summary
The `bf47a0a8e` pre-flight a11y upgrade added a hover/focus-revealed guidance notice (`.campaign-builder-row-issue-notice`, `role="tooltip"`) to Drafts shape-issue rows. On MOUSE hover the reveal is self-defeating: the notice is an in-flow sibling inside a `flex-wrap: wrap` wrapper, so when it appears the wrapper re-wraps and the chip visibly MOVES ~150px left / ~19px down — out from under the pointer — which drops `:hover`, hides the notice, and snaps the chip back. The notice renders for roughly 100–400 ms and then collapses while the mouse is perfectly still; any small hand movement re-triggers the pop/collapse, i.e. a visible flicker. The notice text is effectively unreadable by mouse, and Playwright `page.hover('.campaign-builder-row-issue-chip')` can never stabilize (30 s timeout, "element is not stable" retries). The keyboard lane is unaffected and clean (focus is element-bound: notice reveals, stays `display:block` at +400 ms, retires on blur, re-reveals on Shift+Tab).

## Steps to reproduce
1. With the dev pair running (`CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`), stage a malformed npc draft: `PUT /api/campaigns/test-campaign/npcs/QAX%20Broken%20Drummer` body `{"name":"QAX Broken Drummer","draft":true,"actions":[{"name":"Drum Strike"}],"damageResistances":[{"type":"bludgeoning"}]}` (missing `actions[].description` + non-string `damageResistances`).
2. Open `http://localhost:5173`, select **test-campaign**, open the **Drafts** view. The row `QAX Broken Drummer` rides the warning dim + `Will not approve` chip.
3. Hover the mouse over the exact center of the `Will not approve` chip and hold it completely still.
4. Observe (or instrument via `chip.matches(':hover')` + computed display + `getBoundingClientRect()`): the full-sentence notice appears, the chip box jumps from ~697,250 to ~549,269, hover drops, the notice disappears, the chip snaps back. At +600 ms with the pointer unmoved the state is `chipHover=false notice=none` again — while the pointer is geometrically INSIDE the collapsed chip's box.
5. Automation corollary: `page.hover('.campaign-builder-row-issue-chip')` times out after 30 s (`element is not stable` retry loop; first attempt also reports `campaign-builder-row-main intercepts pointer events`).
6. Cleanup: `DELETE /api/campaigns/test-campaign/npcs/QAX%20Broken%20Drummer`.

## Expected behavior
Hovering the chip reveals the guidance notice and KEEPS it visible while the pointer remains over the chip (the CSS comment's stated intent: "revealed on keyboard focus (:focus-within)" + hover parity). The hovered control must not move out from under the pointer when the reveal happens.

## Actual behavior
The reveal is an in-flow layout change: `.campaign-builder-row-issue { display:inline-flex; flex-wrap:wrap }` grows to a two-line box when the long notice (`display:none → inline`, blockified by the flex parent) appears, re-wrapping the whole row-main so the chip relocates. Net observed loop (mouse frozen at chip center 753,259):
- `h1 +200ms: chipHover=true notice=block chip@549,269`
- `h2 +800ms: chipHover=false notice=none chip@697,250`
- `h3 +1400ms: chipHover=false notice=none chip@697,250` (Chromium does not re-assert :hover without mouse motion — so each jiggle fires one more pop/collapse).
No console errors; no network involved (pure CSS/layout). Keyboard focus face is stable and correct throughout.

## Likely location
Confident (layout-level): `src/components/campaign-builder/CampaignBuilder.css` — the `.campaign-builder-row-issue` / `.campaign-builder-row-issue-notice` rules added by `bf47a0a8e` (`:focus-within` + `:hover` both flip `display` on an IN-FLOW notice inside a wrapping flex wrapper). The JSX sibling in `CampaignBuilder.jsx` `DraftRow` produces the structure.

## Suggested fix
Take the notice OUT of flow so the reveal never moves the chip, or drop the mouse leg:
1. Preferred: position the notice absolutely under the chip (tooltip pattern: `.campaign-builder-row-issue { position: relative }` + `.campaign-builder-row-issue-notice { position: absolute; ... }` with the existing `:focus-within`/`:hover` display toggle), so the row layout is invariant to the reveal.
2. Alternative: remove the `:hover` reveal rule entirely — the row's native `title` already carries the identical sentence for mouse users (the older hover affordance, untouched and working); the in-flow notice then serves keyboard `:focus-within` only, which is the face this improve actually needed.
3. Whatever is chosen, re-pin in `CampaignBuilder.shape-preview.test.jsx` that the reveal is layout-neutral (jsdom cannot witness this — a live/Playwright probe or a CSS structural assertion is needed).

## Severity
Minor UX issue — advisory panel only, no data risk; but a shipped affordance is functionally broken for mouse users (unreadable notice, visible flicker) and automation-hostile (hover never stabilizes).
