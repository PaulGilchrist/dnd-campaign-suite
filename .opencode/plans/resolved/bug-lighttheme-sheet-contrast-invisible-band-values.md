# Light theme renders the character sheet's spells-band values invisible and floods labels with a dark-tuned green

## Summary
On the default surface of the app (the character sheet), the explicit **light** theme ships two contrast failures that the dark theme does not have. (1) The deep-green band behind the SPELLS-tab header (`div.spell-abilities`, background stays `#093613` in BOTH themes) paints its VALUES with theme-flipping ink: slot-numbers 1–9 and the stat values `+11` / `+5` / `19` / `5` / `25` render as `rgb(34,34,34)` (and dark red) on `rgb(9,54,19)` — measured contrast **1.17:1**, effectively invisible. (2) The same light token block sets `--color-header`/`--color-band-heading` to the pale band-green `rgb(123,200,123)`, which several sheet consumers paint on the WHITE page surface (character name heading, the summary stat-panel labels `Armor Class:`/`Hit Points:`/`Speed:`/`Gold:`/`Proficiency:`/`Initiative:`/`Feats:`/`Senses:`…, and the Abilities/Actions/Spells table column headers `Name`/`Score`/`Save`/`Level`/`Range`/`Hit`/`Damage`/`Type`), measuring **1.74–2.02:1** on `#fff`/`#eee` and 1.7:1 on the `#e9ecef` tag chip.

## Steps to reproduce
1. `test-campaign`, open any character sheet (e.g. DivinationWizard). The app follows the OS theme; it may already be dark — that face is CLEAN.
2. Admin → press `Switch to Light Mode` (sets `document.body[data-theme="light"]`).
3. On the sheet summary section, measure any stat label, e.g. `document.querySelector` for the `Armor Class:` span: computed `color rgb(123,200,123)` on `rgb(255,255,255)` → WCAG ratio 2.02:1 (and `Inspiration:` on the `#e9ecef` chip → 1.7:1).
4. Open the SPELLS tab. The header band `div.spell-abilities` keeps `background rgb(9,54,19)`; the slot ladder `.char-spell-slot-level .header` numbers 1–9 and the values after `Attack (to hit):`, `Modifier:`, `Save DC:`, `Cantrips Known:`, `Prepared Spells:`, `Max Prepared:` render in `rgb(34,34,34)` → ratio 1.17:1 (visually: labels readable, their numbers vanished into the band).
5. Flip back to Dark Mode and re-measure the identical selectors: 0 sub-2.5:1 hits on the whole sheet (measured live 2/2 themes).

## Expected behavior
Every shipped theme must keep the sheet legible: on the always-dark band the values should use the pale band-heading ink (the `--color-band-heading` pairing the F1 fix established), and on the white page surface the labels/headers should use the deep-green `--color-section-heading` (#14532d, ~9:1) — exactly the two-token split already documented in `src/index.css` (F1 fix comment) and already practiced by `HandoutPreview.css` (local `--color-header: #14532d` re-scope).

## Actual behavior
- 67 elements below 2.5:1 on the light-theme sheet; the same elements are 0-violations in dark (perfect differential).
- 11 of them at 1.17:1 (dark ink on the dark green band — slot numbers 1–9, `+11`, `+5`, plus the dark-red values `19`, `5`, `25` visible in the band).
- The rest are the pale-green-on-white label/header family at 1.74–2.02:1 — fails AA (4.5:1 body / 3:1 large) for text a player reads on every sheet glance.
- No console errors; this is purely computed-style/DOM evidence plus screenshots.

## Likely location
Confident on the token split, guessing on which consumer is cheapest to re-scope. Band face: `.char-spells .spell-abilities` (`src/components/char-sheet/CharSpells.css:1`) keeps `--background-color-header #093613` in the light theme (`src/index.css:285`) while the value/slot-number text rides `--color-main #222` / a dark red — no band-heading override for the value cells in `CharSpellSlots.css`/`CharSpells.css`. Label leak: consumers of `var(--color-header)` (defined `rgb(123,200,123)` at `src/index.css:320` for light) on page surfaces — the sheet summary labels + table `th`/header spans in `src/components/char-sheet/` (CharSummary + the spell/ability tables). Many other views import the same token (HelpDrawer, MapsManager, NPCs, gen-modals all set `color: var(--color-header)`) and may share the leak on light page surfaces — not measured this run beyond the sheet.

## Suggested fix
Follow the F1 precedent already in the codebase: (1) inside `.spell-abilities` (and its `.char-spell-slot-level .header` cells), set the value ink to `var(--color-band-heading)` (or hard-scope `color: rgb(123,200,123)` on the band) so the always-dark band carries pale ink in BOTH themes; recolor the dark-red stat values to a band-safe tint. (2) For the page-surface label/header consumers, switch `color: var(--color-header)` → `var(--color-section-heading)` where the element sits on `--background-color-main`/`-body`/`-tag`, keeping `--color-header` only for band surfaces — or re-scope `--color-header` per-surface like `HandoutPreview.css:10` does. Grep `color: var(--color-header)` across `src/components/` for the full consumer census.

## Severity
Minor UX issue — no data integrity risk and the app is fully functional, but a shipped, user-toggleable theme makes core sheet numbers effectively unreadable (1.17:1) on the app's primary surface.

## Resolution
**FIXED 2026-12-03 (e2e-fix subagent).**

### What was actually wrong
The original diagnosis was confirmed with one refinement on WHERE the leak enters. The label leak is not mainly in per-component rules — it is the GLOBAL `b { color: var(--color-header) }` rule (`src/index.css:126`): the sheet's summary stat labels (`<b>Armor Class: </b>…`), the Inspiration chip label, and the Abilities/Actions/Bonus/Reactions column headers are all plain `<b>` elements, so 77 of the measured hits came through that one global rule plus `.name` (CharSummary.css:16) and the `thead { color: var(--color-header) }` pair (index.css:248) whose spell-table `th` cells the `.char-spells .table-spells tr` rule re-backgrounds onto the #eee row face. The band-value face was also as guessed: `.spell-abilities` sets no `color`, so the bare value text (`+11`, `+5`, `19`, `5`, `25`) and the `.char-spell-slot-level .header` numbers 1–9 inherited the PAGE ink `--color-main` (#222 light) onto the always-dark `#093613` band. Bonus violation class found during the fix audit: light's `.stat--penalized` red (`--color-error-light #c62828`) is only 2.41:1 on that band.

### Fix (F1 two-token law, HandoutPreview.css per-scope re-scope pattern — no new abstractions)
- `src/components/char-sheet/CharSheet.css` — new `.char-sheet { --color-header: var(--color-section-heading); }`: re-scopes the whole sheet subtree (page surfaces AND its white/#ddd modals + spell popups) to the deep page-heading green (#14532d light, ~9:1 on #fff). `.char-sheet` is used by no other view (grep-verified); print unaffected (the `@media print` block redeclares both heading tokens black).
- `src/components/char-sheet/char-spells/CharSpells.css` — `.char-spells .spell-abilities` gains `color: var(--color-band-heading)` (value/slot-number ink on the always-dark band, both themes) and `--color-header: var(--color-band-heading)` (the sheet re-scope re-scoped BACK on the band so its `b` labels, the Spells `h4` and the slot fills keep the pale pairing); new `.char-spells .table-spells th { color: var(--color-section-heading); }` (those cells sit on the re-backgrounded #eee row face = page ink); new `@media screen` band override `… .spell-abilities .stat--penalized { color: #ff6b6b; }` (the dark face's band-red pairing, 5.1:1 on both shipped band hexes).
- `src/index.css` — `thead { color: var(--color-band-heading) }` (was `--color-header`): the thead background IS the band token, so its ink rides the band-ink token; dark sheet modal `thead`s keep pale ink under the sheet re-scope. Light theads are byte-identical (band-heading == header pale value); system-light shifts #070→#040 (same deep-green family on the #bbb fallback band); dark theads lighten #48A948→#6fd66f (better).
- `src/components/char-sheet/char-summary/CharSummary.css` — `.portent-die-btn:hover` fill `var(--color-header)` → `var(--color-primary)`: it is an accent FILL, not ink; leaving it would have re-scoped to a #14532d fill stranding the `--color-header-inner` legend at 1.75:1.

### Remaining sweep candidates (deliberately NOT touched — sheet-scoped per dispatch)
`--color-header` on page surfaces still leaks in sibling views named by the bug file: HelpDrawer.css:37/62/86, MapsManager.css:310, NPCs.css:205, gen-modal-shared.css:25/73 (+GenerateDungeon/GenerateTerrain:7), GMScreen, QuestBoard, Log, Chronicle, Sessions, Settlements, GMCopilot, CampaignSelection, FirstSessionChecklist, LootRevealModal/EffectAdder/QuickMonsterSpawn, prompt-modal CSSs, `useDiceRoll.css`, plus `index.css` global `h1-h6`/`b` for non-sheet views and `.ct-container .ct-title` (App.css:222). Also out-of-scope-by-location: sidebar `.sidebar-link.active` #4CAF50-on-#e8f5e9 at 2.47:1 in light (app nav, outside `.ct-container`; was already below the run-AG 2.5 census floor pre-fix and not part of the filed sheet census).

### Regression test
New `src/components/char-sheet/CharSheet.surface-contrast.test.js` (9 tests) — follows the `index.css.test.jsx` / `QuestStatusPill.test.jsx` "dark-first cascade" stylesheet-parse pattern: pins the sheet re-scope, the band self-contained band-ink pair, the `th` page-ink rule, the `thead`→band-heading pair, the screen-only band red (≥2.5:1 on both band hexes), the portent accent-fill token, WCAG AA pairs for band-ink-on-band and section-heading-on {main, body, tag, modal shell} in ALL THREE faces (dark/explicit-light/system-light), the print black pin, and a rationale pin that light `--color-header` stays band-only (<2.5:1 on white) so the split is changed deliberately, never silently.

### Verification
- `npx vitest run src/components/char-sheet/CharSheet.surface-contrast.test.js` → 9/9.
- `npx vitest run src/components/char-sheet` (touched folders) → 657 files / 5629 tests passed; `src/index.css.test.jsx` + `src/App.css.test.jsx` + char-spells + char-summary lanes → 108 files / 1133 passed.
- `npm run lint` → clean (zero warnings).
- Live re-verification (Playwright, test-campaign, DivinationWizard, fresh browser after `browser_close`), full WCAG census (leaf-text walk + ancestor-composited bg + luminance ratio, <2.5:1 floor):
  - BEFORE (light): 103 sub-2.5:1 text nodes on the sheet — `.name` 2.02, `<b>` labels on #fff 2.02 ×76, Inspiration chip 1.70, band values/slot numbers `#222`-on-`#093613` 1.17 ×17, spell-table `th` on #eee 1.74 ×8. BEFORE (dark): 0.
  - AFTER (light): **0** sub-2.5:1 hits inside `.ct-container`; band values + slot ladder 1–9 now **6.71:1** (pale band ink on the dark band), `Armor Class:`-family labels **9.11:1** on #fff, spell-table `th` on deep green #eee; the Grease spell-detail popup census 0. Only remaining sub-2.5 element on the page is the sidebar active chip 2.47 (nav surface, documented exception above).
  - AFTER (dark control): **0** hits on the whole body, band/slot ink #6fd66f on #0c481a (9.8:1) — no regression; screenshot-compared both faces.
- Console: 0 errors/warnings since navigation; Admin Clear Change Data + Clear Campaign Log both run through the `DeleteConfirmModal` Confirm buttons; verified log `[]` and both store files absent after the debounce.

