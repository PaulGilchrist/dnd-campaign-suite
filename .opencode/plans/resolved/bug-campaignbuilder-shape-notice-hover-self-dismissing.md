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

## Resolution
FIXED 2026-12-02 (fixer subagent). Root cause confirmed exactly as diagnosed: an in-flow `display:none→inline` reveal inside the `flex-wrap: wrap` wrapper. Pre-fix live repro was WORSE than the filed window: an rAF frame logger with the pointer frozen at the chip center showed the state machine oscillating `hover=true/notice=block/chip@549,269 ⇄ hover=false/none/chip@697,250` roughly every 8 ms — 100+ transitions in 1.2 s, still looping when the probe ended (a self-sustaining layout/hover limit cycle, visible as flicker on the human's monitor and re-asserted by Chromium purely on layout, no mouse motion needed). `page.hover` timed out (element not stable), matching the filed 30 s face.

Fix = suggested option 1 (absolute tooltip), mirroring the established sibling pattern `.pi-name-input-wrap`/`.pi-suggestions` (`PartyInventory.css`) and `.monster-autocomplete-list` (`MonsterNameAutocomplete.css`): position-anchored wrapper + `position: absolute; top: 100%; left: 0; z-index: 30` panel on existing theme tokens.

Files changed:
- `src/components/campaign-builder/CampaignBuilder.css` — `.campaign-builder-row-issue` gains `position: relative` and DROPS `flex-wrap: wrap` (its only wrapping child was the notice); `.campaign-builder-row-issue-notice` becomes an out-of-flow panel (`position: absolute; top: 100%; left: 0; width: max-content; max-width: 22rem; padding; border: 1px solid var(--border-color-warning); background: var(--background-color-card); z-index: 30`); the `:focus-within`/`:hover` reveal rule now toggles `display: block` (was `inline`). No margin gap under the chip, so a pointer sliding down from chip onto panel stays inside the wrapper (`:hover` survives; panel is the wrapper's child so hovering it keeps the reveal).
- `src/components/campaign-builder/CampaignBuilder.jsx` — comment-only (doc claim updated: revealed on focus OR hover, out-of-flow).
- `src/components/campaign-builder/CampaignBuilder.shape-preview.test.jsx` — new CSS-structural describe block: (1) notice rule is `position: absolute` under a `position: relative` wrapper with no `flex-wrap: wrap`; (2) the reveal rule's declaration list is EXACTLY `['display: block']` — the reveal can only ever be layout-neutral.

Sibling-defect census: `:focus-within` appears in NO other CSS file in `src/`; no other component shares this reveal pattern — nothing else to fix.

Verification (live, test-campaign, fixture PUT-staged per Steps-to-reproduce):
- Freeze-pointer sample at chip center: `+200 ms: hover=true notice=block chip@697,250` and `+800 ms: hover=true notice=block chip@697,250` — chip never moves, notice stable `display:block`; notice box `697,269 324×106`.
- rAF frame logger (146 frames, 1.2 s, pointer frozen): exactly ONE transition (`none→block` at t=51 ms), stable through the window — the pre-fix face was 100+ transitions.
- `page.hover('.campaign-builder-row-issue-chip')` stabilizes in 24 ms (previously never stabilized).
- Keyboard lane re-checked post-fix: focus reveals (`display:block`, `activeElement===chip`), blur retires (`display:none`).
- Pointer leaving drops the notice (`hover=false display=none`).
- Tests: `npx vitest run CampaignBuilder.shape-preview.test.jsx` 11/11; whole folder 17 files / 101 tests green; `npm run lint` zero warnings.
- Cleanup: fixture API-DELETEd, Admin clears landed (change-data `{}` + log `[]`, disk files absent, `git status public/` empty), dev pair killed, :80+:5173 dark.

Incidental (same session, human-reported): a continuous on-screen "loop" during repro was witnessed and diagnosed — it is THIS bug's limit cycle persisting because Playwright's virtual cursor sat frozen on the chip between commands (Chromium re-asserts `:hover` on layout alone). Not SSE: zero writes to disk, log empty, single `/subscribe` stream in server log (`total: 1`, clean `destroyed:true` drains), 0 idle requests measured. No new bug warranted. Playbook-worthy: after a hover-reveal repro, PARK the virtual mouse off the element before ending the command.
