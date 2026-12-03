# Light theme: pale-green heading/label family leaks onto page surfaces in EVERY view except the fixed sheet

## Summary
`cf6433c25` (fix-lighttheme-sheet-contrast-invisible-band-values) repaired the character-sheet surfaces only: it re-scoped `--color-header` to `--color-section-heading` under `.char-sheet` and moved the global `thead` onto `--color-band-heading`. The same defect — the light theme's `--color-header: rgb(123,200,123)` rendered by the GLOBAL `b`/`h1`–`h6` rules (src/index.css) onto white/`#f9f9f9` page surfaces at 1.92–2.02:1 — is still live in every other view. First-ever light-theme contrast census of the sibling views (2026-12-03 run AH) found sub-2.5:1 hits in all 16 views/drawers probed.

## Steps to reproduce
1. In `test-campaign` (localhost), open Admin → Appearance → `Switch to Light Mode` (persists in localStorage key `theme`).
2. Open the character sheet (any class) — NOTE it is CLEAN (the fixed lane; 791 leaf texts, 0 sub-2.5:1 hits).
3. Visit each other view: NPCs, Maps (manager list), Log, Factions, Quests, Quest Board, Sessions, Settlements, Inventory, GM Screen, Initiative, Encounters, Drafts, Chronicle, Admin.
4. Observe every view title (`h2` / `h2.ct-title`) renders pale green `rgb(123,200,123)` on the white page at ~2.02:1; section headings (`h3`–`h5`), `<b>` emphasis, and `<summary>` disclosure labels on `#f9f9f9` cards render at ~1.92:1.
5. Open the Help drawer (sidebar `Help`) — same family: H1/H3/H4/SUMMARY at 1.92:1.
6. Oracle (run-AG recipe, `docs/test-setup-playbook.md` §theme): in-page leaf-text-node walk, ancestor-composited background, WCAG relative-luminance ratio, flag <2.5:1, dedupe class+color.

## Expected behavior
Per the F1 two-token law established by the resolved sheet bug and pinned by `CharSheet.surface-contrast.test.js`: page-surface heading/label ink rides `--color-section-heading` (#14532d, ~9:1 on #fff); pale band ink appears only on always-dark band backgrounds. Every view should census 0 sub-2.5:1 hits in light theme (dark theme stays 0 — the pale-on-dark pairing is legible there).

## Actual behavior
Live census (light theme, run AH, HEAD c36597196), dedup hits per view:

| View | leaves | sub-2.5 hits | faces |
|---|---|---|---|
| Admin | 112 | 4 | H2 2.02; B + H4 1.92; `.ai-badge--off` gray-on-gray 2.48 |
| NPCs | 21 | 1 | `h2.ct-title` 2.02 |
| Maps | 84 | 1 (+1) | H2 2.02; sidebar active chip 2.47 (known pre-existing app-nav face) |
| Log / Factions / Quests / Sessions / Settlements / Drafts / Chronicle | 3–23 | 1 each | `h2(.ct-title)` 2.02 |
| Quest Board | 12 | 5 | H2 2.02; `quest-board-standings-title`/`-group-title`/`-card-name`/`-rewards-title` 1.92–2.02 |
| Inventory | 82 | 2 | H2 + H3 `Party Currency` 2.02 |
| GM Screen | 774 | 8 | H2/H3 `gm-section-title` 2.02; `gm-combat-header`/SUMMARY/B/H5 1.92; `.gm-save.gm-save-proficient` `rgb(76,175,80)` on `#eee` 2.40; sidebar chip 2.47 |
| Initiative | 378 | 1 | H4 `Initiative (round …)` 2.02 |
| Encounters (EB) | 426 | 2 | H2 2.02; `.party-member-level` `rgb(76,175,80)` on `#e9ecef` 2.34 |
| HelpDrawer | 676 | 4 | H1/H3/H4/SUMMARY 1.92 |

Zero console errors during the sweep. Screenshot witness: Quest Board headings pale-on-white at `/private/var/folders/4x/90vdvm154wv7pk_hw8bjgb_00000gn/T/opencode/qb-light-theme-headings.png`.

## Likely location
Confident on mechanism: `src/index.css` global rules `b{color:var(--color-header)}` and `h1..h6{color:var(--color-header)}` + the `[data-theme="light"]` block (:285, `--color-header` = the pale band green). The fix's re-scope selector is `.char-sheet { --color-header: var(--color-section-heading); }` (`src/components/char-sheet/CharSheet.css`) — nothing equivalent exists at the shared view container (`.ct-container`, App.css) or per-view roots. Secondary token family (2.34–2.48): accent `#4caf50` consumers (`.gm-save-proficient` in `src/components/gm-screen/GMScreen.css`, `.party-member-level` in the EB party list) and `.ai-badge--off` gray pair.

## Suggested fix
Port the shipped sheet pattern outward: re-scope `--color-header: var(--color-section-heading)` for page surfaces app-wide — e.g. at `.ct-container` (every view mounts inside it) — then audit the in-container BAND faces that intentionally wear pale-on-dark (modal headers, `.sectionHeader` family, popup/overlay chrome in `SavePromptModal.css`, `MonsterCardModal.css`, etc.) and re-scope those sub-roots back to `--color-band-heading`, exactly as `CharSpells.css` does for `.spell-abilities`. Alternatively flip the polarity globally (page ink default + band opt-in). Extend `CharSheet.surface-contrast.test.js` token pins to the shared scope. The `#4caf50` chip pairs and `.ai-badge--off` need their own accent-vs-page token pass (the fix's playbook watchlist already names fill consumers). Rerun the §theme census per view; expected 0.

## Severity
Minor UX issue — no data risk, but it degrades the primary legibility of every GM view title and section heading in the shipped light theme; same defect class the owner just paid to fix on the sheet (playbook §1 ownership law: confirmed finding gets an open tracker).

## Resolution
FIXED 2026-12-03 (fix run, HEAD 073ebf3d1). The black-box diagnosis was correct: the GLOBAL `b{color:var(--color-header)}` / `h1..h6` rules in `src/index.css` rendered the light theme's pale band green `rgb(123,200,123)` on the white/`#f9f9f9` page surfaces of every view outside the fixed `.char-sheet` lane. The F1 two-token pattern ported outward exactly as suggested; the census audit refined WHICH roots need the re-scope: 13 of the 16 surfaces already mount inside `.ct-container`, but **GM Screen (`.gm-screen-view`), Maps Manager (`.maps-manager`) and the Help drawer (`.help-drawer`) are bespoke roots OUTSIDE the kit container** — a `.ct-container`-only re-scope would have left them failing (run AH's whole-`body` census scope is why the bug table made this non-obvious).

Files changed:
- `src/App.css` — `.ct-container` re-scopes `--color-header: var(--color-section-heading)` (kit-wide page ink; covers NPCs/Maps modal-less views/Log/Factions/Quests/Quest Board/Sessions/Settlements/Inventory/Initiative/Encounters/Drafts/Chronicle/Admin/Characters + modal headers, `.modal-shell p strong`, `.ct-title`, the save/concentration/death-save ghost buttons, Quest Board custom classes, Log/Chronicle `b` lanes).
- `src/components/gm-screen/GMScreen.css` — same re-scope at `.gm-screen-view`; the ONE always-dark band face inside a re-scoped root, `.gm-party-table thead`, re-scopes back to `--color-band-heading` (mirrors the shipped global `thead` rule); `.gm-save-proficient` rides `--color-success` (theme-aware: dark `#4CAF50` byte-identical, light `#2e7d32` ≈4.4:1).
- `src/components/maps-manager/MapsManager.css` — re-scope at `.maps-manager` (gen-modal faces render nested inside this root).
- `src/components/HelpDrawer/HelpDrawer.css` — re-scope at `.help-drawer`.
- `src/components/encounter/EncounterBuilder.css` — `.party-member-level` → `--color-success`.
- `src/components/campaign-admin/AiRefereeSection.css` — the AI status chips get shipped QuestStatusPill-style `[data-theme="light"]` overrides (`--on`→success, `--off`→disabled-text, `--down`→error-light; dark keeps the GitHub palette byte-identically). `--on`/`--down` join `--off` (the witnessed 2.48 face) as the same tinted-chip family — measured 1.97/2.35:1 on light.
- `src/components/char-sheet/CharSheet.surface-contrast.test.js` — pins extended to the shared scope: the 4 page re-scopes, the GM thead band re-scope-back, the accent-token chip pairs (WCAG math against both shipped backs), and the AI-badge light face (+ dark-palette retention pin).

Decisions: the sidebar active chip (`.sidebar-link.active`/`.sidebar-section-header` 2.47) is **left out of scope** — app-nav surface per the playbook; final censuses run view-root-scoped (`.ct-container`/`.gm-screen-view`/`.maps-manager`/`.help-drawer`/`.char-sheet`).

Verification (Playwright, test-campaign):
- Pre-fix repro (light, whole-body): Admin 4 / NPCs 1 / Maps 1 / Log 1 / Factions 1 / Quests 1 / Quest Board 5 / Sessions 1 / Settlements 1 / Inventory 2 / GM Screen 7 / Initiative 1 / Encounters 2 / Chronicle 1 / HelpDrawer 4-5 — exact family/ratios from the bug table reproduced (2.02 titles, 1.92 card faces, 2.34/2.40 chips).
- Post-fix: **0 hits on every surface, both themes** — light: Admin 0/106, NPCs 0/21, Maps 0/38, Log 0/5, Factions 0/5, Quests 0/6, Quest Board 0/12, Sessions 0/3, Settlements 0/12, Inventory 0/66, GM Screen 0/665, Initiative 0/153, Encounters 0/386, Drafts 0/5, Chronicle 0/4, sheet 0/393, HelpDrawer 0/676. Dark control: GM Screen 0/734, Initiative 0/156, sheet 0/393, Admin 0/109. Band chrome re-proved: `.gm-party-table thead` = `#7bc87b`-on-`#093613`, `.char-sheet .spell-abilities` = `#7bc87b`-on-`#093613`, DeleteConfirmModal `.modal-shell` light = 0 hits. Zero console errors on fresh session; theme localStorage key deleted at exit; change-data `{}` + log `[]` (closed-tab single-pass clears).
- Tests: `CharSheet.surface-contrast.test.js` 17/17 pass; the 465-file touched-adjacent batch (App.css + gm-screen + maps-manager + encounter + campaign-admin + HelpDrawer + char-sheet) 2342/2342 pass; `npm run lint` zero warnings; `no-timers-guard` OK.

Residuals noted for triage (same LEGIBILITY law, different ink family, NOT measured by this bug at file time): (a) Log row type-color chips (`#ffcc00` target arrows 1.44, `#4CAF50` HIT 2.30, `#6495ed` damage-type 2.45) only census with a populated log — run AH measured Log at 3–23 leaves (cleared baseline), so these faces were invisible at file time; the ~35-hue hardcoded row palette is a deliberate type-color vocabulary deserving its own owner ruling. (b) EB dark-theme `.summary-label` (`--color-text-muted` `#666` on the tinted difficulty box) 2.29 — dark-only, never controlled by run AH. (c) A census-harness pitfall (playbook-worthy): the leaf-walk's partial-alpha compositing must blend up to the first OPAQUE ancestor over the seed — a white seed over-blends tinted chips (`rgba(...,0.08–0.2)`) on dark surfaces into false 1.2–2.3:1 "hits" in DARK theme.
