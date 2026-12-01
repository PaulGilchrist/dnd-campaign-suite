# App Exploration Map

**Generation started 2026-11-25 — FOLDED STUB still live (last fold stamp 2026-11-25, e2e-improve run BD).** Prior generations: archive `docs/app-exploration-archive-2026-11-25.md` (grep-only reference) and older dated archives. Durable mechanics live in `docs/test-setup-playbook.md`.

- **Run header (explore, 2026-12-01 run G, HEAD 89e327048):** novelty: (1) **FIRST ride of the `89e327048` lapsed-gate te ADVISORY lane end-to-end via the registered-books decoy + `gateEffect` linkage — clean, 4 legs**: replayed rolled-SUCCESS stamps `advisory:'save_lapsed'` on the forcecage te row and the Initiative badge flips to `Forcecaged (lapsed)` with the registry hint appended to the 669-char tooltip tail (books drain, ONE `save_result` + ONE lapse row, `lastAttack` the only side key); hostile legs honest too — rolled-FAIL (DC 40) and un-rolled Dismiss write their rows but NEVER stamp; te ABSENT ⇒ no resurrection (GET-absent). Recovery lane lived: × on the lapsed badge (`button.creature-badge-remove[title="Remove effect"]`, badge itself is a span) removes the row with a `condition`/`target-effect-removed` audit row; after the last removal `targetEffects` lingers as `[]` until admin clear. (2) **First reload-replay census of the sibling prompt families — 1 bug filed**: `deathSavePrompt-*`/`concentrationPrompt-*` arm instantly on a live mounted tab (control PASS, `.dsp-overlay`/`.cnp-overlay` render correct copy) but NEVER remount after reload — no adopt lane exists in either modal (the `56d2db595` `readCampaignChangeData` fix stayed SavePromptModal-only), keys linger GET-armed forever, console silent → `bug-deathsave-concentration-prompts-never-remount-after-reload.md`. Bonus: fix `05e84c195` (replayed-header zero-modifier) re-verified 3× — every select-seam sample showed the hydrated `CHA +9 +5 (Aura of Protection) = +14` matching adjudication byte-for-byte. Map correction: a cold nav to `:5173` lands on Select-a-Campaign — no auto-restore lane exists in `App.jsx` (run-F row's "auto-restore after reload" face did NOT reproduce; corrected in place).
- **Previous run header (explore, 2026-12-01 run F, HEAD a57806b5f):** novelty: first real-producer reload-replay FORCECAGE-GATE continuation ride (full ladder via sanctioned DW disk grant) + first ride of the post-fix area-confirm payment lanes (Globe/AMF/Forcecage all pay slots per `e56a71b13`) + area-helper live-reload census (MOUNT-DOC SNAPSHOT law DEAD). Filed `bug-replayed-save-prompt-header-shows-zero-modifier.md` — FIXED `05e84c195`, fix-verified live by run G above. Full detail archived.
- **Fold-cycle clock:** eleven full cycles since the 2026-11-25 BD stamp.

## Baseline Fingerprints (re-proved live at this explore run exit, 2026-12-01 run G)

- Change-data `{}` + log `[]` (closed-tab single-pass headless clears; disk ABSENT, data dir 10 files).
- 15-char roster byte-untouched all session — ZERO fixture surgery (the decoy rigs replaced disk grants entirely); `git status --porcelain public/` EMPTY at exit. npcs `01bf0296` / quests `b22120b74` / inventory `7638da675` / encounters `dce8d33a2` pin-match; maps byte-exact all four (battle-arena `94fcd0bfe…` never opened). Campaigns/ = 5 baseline folders (no throwaways — seeded lanes event-clear: no post-11-30 commits touched `src/components/campaign/`/seededCampaign). Runtime churn ONLY (all swept by the exit clears): `deathSavePrompt-QAProbe`/`concentrationPrompt-QAProbe-qa-c-1` decoys (DELETEd, live-echo control + dead-replay census), forcecage te row on `targetEffects` ×5 seed shapes (advisory stamped / dc-40 unstamped / ×-removed to `[]` / DELETEd), 4 gate decoy prompts `qa-gate-1..4` + `pendingSavePrompts`/`pendingSaveListenerPrompts` books, 7 rescue audit rows + 1 condition row, by-design `lastAttack` stamps. Dev pair (inline lock `test-campaign,qa-arena,qa-starter`) killed at exit, ports 80/5173 DARK.
- Console stayed CLEAN across the session (`browser_close()` → fresh nav hygiene; 0 error lines across all rides including the two silent-bug censuses).

## Priority Targets (deepen-first)

1. **Sibling-family answer lanes (run-G opened):** with the mount bug unfixed, ride the LIVE-echo arms (no reload): `Roll Con Save` on a concentration decoy for an ON-ROSTER concentrating caster (does the fail branch actually drop concentration + stamp the right rows?), Death-Save `Roll Death Save` face behavior (double-nat20 stabilization ladder, GM `Cancel` DELETE lane, `deathSaveResult-*` cross-tab echo mirror). Also: once the bug is fixed, re-run run G's census and answer a REPLAYED sibling prompt end-to-end.
2. **Advisory-family edges (run-G sharpened):** two-tab — tab A parks the armed gate decoy, tab B reloads and answers rolled-SUCCESS: does the stamp fire on B with the honest "from another window" lapse copy while A's badge flips live via the `targetEffects` echo? Advisory persistence across a te-row REPLACE (GM EffectAdder re-adds forcecage — per doctrine the replacement clears the advisory) and across a round-wrap sweep (must NOT sweep: advisories carry no clock/marker).
3. **GZ/GX4 lanes still un-ridden live (carried):** Faithful Hound bite row (owner-ruling-gated 5e caster fixture), Tasha's subset handlers, Agathys upcast faces beyond lv5, and the `4d9eb124e` Agathys/Pact-Magic popup-slot-level disclosure live warlock census.
4. **Area-helper residuals (carried):** same-name player-token-vs-placedItem precedence in `findToken`; the 5e `{type:'cube',size:20}` live face; Globe/AMF BLOCKING ENFORCEMENT differential (2-caster split rig).
5. **Blocked-ledger carries** *(owner/infra-gated)*: natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`; real-model autopilot/director/recap round-trips; NB-era two-tab LIVE-ECHO leg post-`56d2db595`.

## Depth Seeds (claims to beat)

- This run: the full 4-leg advisory adjudication census (success/fail/dismiss/absent) + the ×-recovery ride + the sibling-family live-vs-replay differential. Beat it by: riding the advisory stamp through the NATURAL Forcecage ladder (grant, not decoy) with a reload BETWEEN arm and roll but a peer tab still holding the live chain (registry suppression must keep the LIVE tab's continuation the single consumer — stamp must NOT fire there); or two-tab advisory flip (PT#2 rig); or answering a replayed concentration decoy via Roll for a real caster whose `concentration` te row exists (does the failure branch strip it honestly?).

## Coverage

| Area | Depth | Last verified | Notes |
|---|---|---|---|
| Lapsed-gate te advisory stamp + badge display (`89e327048`) | **deep (FIRST ride — 4 legs + recovery lane, clean)** | 2026-12-01 run G | Registered-books decoy + `gateEffect` linkage: rolled-SUCCESS stamps `advisory:'save_lapsed'` → badge `Forcecaged (lapsed)` + registry hint on tooltip tail; FAIL/Dismiss never stamp; absent te never resurrects; × remove (`button.creature-badge-remove`) deletes the row + `target-effect-removed` audit row, key lingers `[]`. Paths: `src/services/automation/common/savePrompt.js` (`stampLapsedGateAdvisory`), `src/services/combat/conditions/targetEffectDefinitions.js` (`TARGET_EFFECT_ADVISORIES`), `src/components/initiative/ConditionEffectBadges.jsx` (`applyEffectAdvisories`). NOT ridden: two-tab peer-suppression face; advisory across te REPLACE/sweeps. |
| Sibling prompt families (deathSave/concentration) reload-replay | **deep (first census — 1 bug filed)** | 2026-12-01 run G | Decoy POSTs mount `.dsp-overlay`/`.cnp-overlay` instantly live (control PASS, copy byte-correct incl. DC 12 CON wording); after reload+re-select ZERO overlays ever mount (select seam, Initiative, same-tab re-select) while keys stay GET-armed; console clean → `bug-deathsave-concentration-prompts-never-remount-after-reload.md`. Off-roster targetName dodges the DeathSave HP>0 auto-evict. NOT ridden: Roll/Dismiss answer legs (PT#1). Paths: `src/components/common/DeathSavePromptModal.jsx`, `src/components/common/ConcentrationPromptModal.jsx`, `src/components/common/Subscriber.jsx`, `src/services/ui/sseClient.js`. |
| Reload-replay save-prompt + gate continuation | **deep (fix `05e84c195` live-verified 3×)** | 2026-12-01 run G | Replayed header renders the hydrated `CHA +9 +5 (Aura of Protection) = +14` at the FIRST select-seam sample on all three rides, matching adjudication; run-F display defect CLOSED. Mount-adopt + books-drain laws re-lived. NOT ridden: NB live-echo two-tab leg post-fix. Paths: `src/components/common/SavePromptModal.jsx`, `src/services/ui/sseClient.js`, `server/routes/sse.js`. |
| Area-effect confirm-lane slot payment (Globe/Forcecage/AMF) | deep (carried — fix-verified `e56a71b13`) | 2026-12-01 run F | Globe lv6 2→1→0, Forcecage lv7 2→1, AMF lv8 1→0; material-missing refusal gates BEFORE the picker. NOT ridden: blocking ENFORCEMENT of globe/AMF te rows. Paths: `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.js`, `src/services/rules/spells/materialComponents.js`. |
| Forcecage area helper (`9c6139dd1` + `90af72f9f` + `c9b0720d7`) | deep (carried) | 2026-12-01 run F | Mid-pick PUT flips membership both directions; deactivate-mid-pick degrades free; aria census. NOT ridden: same-name token precedence; 5e-cube face. Paths: `src/services/maps/areaMembership.js`, `src/components/char-sheet/modals/shared/CreatureSelectionModal.jsx`. |
| Forcecage teleport-attempt gate (W19=A) | deep (carried — run-G decoy legs re-lived gate books/payment post-fix) | 2026-12-01 run G | Run-G new legs: book-registered decoy rides the rescue lane 4×; the escape-success-still-caged lapse law re-witnessed (rows + stamp, te survives until ×-removed). NOT ridden: multi-cage sequential saves. Paths: `src/services/automation/handlers/spells/forcecageHandler.js`. |
| Spell-cast lane (warlock/wizard full caster) — Pact Magic popup disclosure | medium (carried) | 2026-12-01 run F | `4d9eb124e` pact-Magic disclosure still not re-ridden on a warlock. |
| Initiative board / Next-walk / mount-merge | deep (carried) | 2026-12-01 run D | 15-PC mount-merge placeholder board; `Next →` real-button walk; card-input laws carried. Run-G addendum: te badges render on mount-baked skeleton cards (span + sibling × button). |
| Cadence summary row (`drainRoundWrapClocks`) — PURE CLIENT seam | deep (carried) | 2026-12-01 run D | Row rides a real client round-wrap. |
| Sheet dice lanes (ability/save/check/attack/damage chips) | deep (carried) | 2026-12-01 run D | Single-row attribution + aria-labels fix-verified. |
| Wind Walk lane | deep (carried) | 2026-11-30 | NOT ridden: 10-cap selection + re-cast clock-replacement. |
| Gated-picker dismissal tier (Escape) | deep (carried) | 2026-11-30 | Escape closes live gated pickers zero-write. |
| GZ caster lanes — Armor of Agathys (GX4=C) | deep (carried) | 2026-11-30 | NOT ridden: upcast faces, non-warlock hosts. |
| Elapsed-time ladder / duration sweeps | deep (carried) | 2026-12-01 run D | Advisory rows re-witnessed as class-5 (no clock/marker) — NOT ridden against a real sweep seam (PT#2). |
| Throwaway seeded lanes (quick-create, checklist, regenerate, typed delete) | deep (carried — event-clear re-checked: no post-11-30 commits touched `src/components/campaign/`/`seededCampaign.js`) | 2026-11-30 | Carried rows stand. |
| TV presentation / Victory banner / delegation / Allies + FF | deep (hostile two-tab rig, carried) | 2026-11-26 | NOT ridden: visitor-side FF dialog; defeat/wipe face. |
| Character wizard | deep (carried) | 2026-11-26 | Escape fix carried. |
| Maps-manager rename lane / WSAD camera | deep (carried) | 2026-11-26 | Carried. |
| Encounter Playtest lane | deep (carried) | 2026-11-26 | — |
| Toolbelt (both lanes) | deep (carried) | 2026-11-25/26 | — |
| Chronicle / Offline ambience / Print & handouts / Token personalization | deep (carried) | 2026-11-25 | — |
| Map activate vs Open semantics | deep (carried) | 2026-11-25 | — |
| Light/dark theme | shallow→medium (carried) | 2026-11-25 | — |
| Character sheets (spell-tab cast lanes focus) | deep (carried) | 2026-12-01 run F | STILL shallow: sheets internals beyond header/rest/initiative/dice/spell-cast lanes. |
| Campaign select / SSE core | medium (**run-G CORRECTION**: cold nav lands on Select-a-Campaign — no auto-restore lane in `App.jsx`; run-F's "auto-restore after reload" face did not reproduce) + select-seam replay-mount re-lived 4× | 2026-12-01 run G | First post-navigate snapshot may still read `Loading campaigns...` — re-snapshot before matching refs. No multi-producer SSE stress this cycle. Paths: `src/App.jsx`, `src/services/campaign/changeDataSnapshot.js`. |

## Improvement backlog

<!-- Open items only. e2e-explore appends dated bullets here; e2e-implement-improvements consumes and REMOVES them. -->

- (2026-12-01 run G, minor) After removing the LAST `targetEffects` row via badge ×, the campaign key lingers as `[]` in change-data forever (GET shows an empty-array ghost bucket until an admin clear; contrast the rescue lane's prompt/books keys which DELETE cleanly). Cosmetic store-hygiene, not gameplay-visible. Likely location: the removal lane in `ConditionEffectBadges.jsx`/`useRuntimeState` whole-bucket POST path.

## Blocked / not verified (replaced this run)

- Sibling-family (death/concentration) Roll/Dismiss ANSWER legs — mount census only this run; adjudication bucket/log behavior for off-roster decoy targets untested; replayed-answer legs blocked by the filed bug.
- Globe/AMF BLOCKING ENFORCEMENT differential (needs a 2-caster rig) — unchanged carry.
- Natural producers for the advisory lane (real Forcecage grant + reload between arm and roll; real 0-HP death save; real concentration-break damage) — decoys covered the lanes; fixture-surgery rides deliberately saved (budget), zero grants needed this cycle.
- Two-tab advisory peer-suppression face (live tab holding the real chain must NOT stamp) — next-run seed.
- Area helper same-name `findToken` precedence + 5e-cube face; multi-cage sequential saves — unchanged carries.
- NB-era two-tab LIVE-ECHO leg post-`56d2db595` — unchanged carry.
- 15-char roster aggregate recipe — canonical recipe still unrecovered; per-file pins + `git status --porcelain public/` EMPTY used as the exit proof (run-G: files never opened).
- `4d9eb124e` Pact-Magic popup disclosure / Faithful Hound bite row / EB refine hosts / real-model AI lanes — unchanged owner/infra-gated carries.
