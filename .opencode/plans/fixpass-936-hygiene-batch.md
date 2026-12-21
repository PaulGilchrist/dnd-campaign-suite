# fixpass#936 — 📌 HYGIENE BATCH (items 1–5) — 2026-12-21

Owner ruling 2026-12-21 (owner-rulings-2026-12-21.md:199-209): "Approve all six as a single
docs/comment-pass dispatch." Item 6 DEFERRED (fence lift) — NOT touched.

## Item status

1. compulsionService.js:12-13 header — stale "stays registered in HANDLER_MAP (:219/:548)".
   #932 B-2 deleted the dead registration; compulsionHandler is now test-only (no prod import,
   no HANDLER_MAP entry). → REWRITE header to current truth. Comment-only.
2. CharAbilities dead prop — DELETE CharSheet.jsx:830-831 pass + CharAbilities.jsx:281
   `_onReroll, _onStrokeOfLuck` destructure. Zero readers re-verified at current bytes (the
   :796-797 popupHandlers lane is a DIFFERENT, live consumer — untouched). 5 CharAbilities
   tests pass dead `vi.fn()` setup (no assertions) → retire those dead props. ⚠ CharSheet.jsx
   HOT — single-hunk discipline, verify git diff.
3. dominateHandler.restore-balance.test.js:23-25 — "the same asymmetry still pinned THERE" made
   false by the Compulsion flip (compulsionHandler.restore-balance.test.js:8-14 confirms the
   flip). → REWRITE to current truth. Comment-only.
4. HexMap3D.jsx — "WebGL is not available" renders for ANY init failure. → honest general copy
   + flip HexMap3D.test.jsx:264 pin + :259 title. (Settlement3D.jsx:68 + Map3D.jsx:43 carry the
   SAME copy — OUT OF FENCE, report-only.)
5. Appendix-A batch:
   - isRageActive.js:7-9 — "seven gate sites" → ELEVEN (B5-5 confirms; +createEffectAdderHandlers
     · CharClassFeatures · charSummaryCalc · SpellDetailPopup).
   - B1-5 (featBuffService.computeFeatBuffs.5e.test.js:50-51) — L98/L106/L101 stale (+8 shift;
     array entries now :106/:114/:109). DE-LINE (file-wide +8 staleness is out-of-fence; refresh
     here would conflict with the stale header). L101 = PROFICIENCY_CHOICE (per :256).
   - reactionDebuffHandler.js:436-438 — "max = RAW CHA modifier, no floor / seeds {0,0}" stale:
     trackedResources.js:520 now floors the BI seed. → refresh.
   - restRules-shortRest.js:195-197 — "un-floored ... BI seed" stale (same). → refresh.
   - forcecageService.js:14-15 + test:50-51 — disk line-refs drifted (5e automation :4604-4612,
     2024 :5881-5889; top-level dur/conc 5e :4589-4590, 2024 :5859-5860). → refresh.
   - raceBuffService.js:263 — cites the now-retired 2024 tokenizer lane (W9). → refresh.
   - "As a Action" (B7-E) — REPORT ONLY. All faces are public/data/** (Data Authority law: owner
     ruling required) + derived manifest + mock fixture; adjudication (test-maintain-adjudications
     .md:201) says the BOOK says "As a Magic action" — so "As an Action" would NOT match the book.
   - mazeService.test.js:12 — REPORT ONLY. Main claims verified accurate (handle reads only
     action.name); could not confidently pin the B2-3b staleness without risking fabrication.
   - docs-manifest stale notes — REPORT ONLY. Notes are dated verification records (historical —
     ruling: "rewriting them falsifies history"); :7109 is "report-only" (B2-9), ~:7294 deferred
     to "next manifest regeneration" (backlog:1031); manifest pervasively stale (paths).

## Out-of-fence findings (report-only)
- Settlement3D.jsx:68 + Map3D.jsx:43 — same "WebGL is not available" copy (item 4 family).
- crownOfMadnessHandler.restore-balance.test.js:25 — same "still pinned THERE" stale comment (item 3 family).
- featBuffService.computeFeatBuffs.5e.test.js — file-wide +8 L-ref staleness (header :15-16, test titles).
- "As a Action" in public/data/** + docs/automations-manifest.json + naturesSanctuaryHandler.test.js:63 (mock).