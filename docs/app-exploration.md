# App Exploration Map

**Generation started 2026-11-25 — FOLDED STUB still live (last fold stamp 2026-11-25, e2e-improve run BD).** Prior generations: archive `docs/app-exploration-archive-2026-11-25.md` (grep-only reference) and older dated archives. Durable mechanics live in `docs/test-setup-playbook.md`.

- **Run header (explore, 2026-12-01 run L, HEAD d5fcfe4e7):** novelty: first live descent of the adjudication-CLAIM lane end-to-end — rode the PT#1 claim-RELEASE re-arm leg through the FULL UI (answer `qaL-cnp-1` → 409 tombstone control → re-POST the prompt key with the SAME promptId → reload-replay adopts → Roll adjudicates honestly with a SECOND log row, exactly 2 rows for one pid across a release), plus a nine-leg hostile census of the claim lane never probed before (result-DELETE does NOT release; cross-target same-pid claims are key-granular — both cnp and DSP families accept the twin under a different target, 409 only per-target; a generic `savePrompt-` twin POST does NOT release a concentration claim — pair table strict; no-pid/numeric/empty-string promptIds are entirely UNGATED repeats-allowed by design; a MISMATCHED payload promptId on the re-arm releases only the ghost tombstone — the real claim survives 409), AND the PT#3 admin-clear-concurrent-with-mounted-boards ride (fresh :80 dev pointer page re-lived: UI drives :5173, :80 API-only per `d5fcfe4e7`). PT#3 face: board retires live (15 cards→0), the OTHER tab's Log retires live, but both armed prompt overlays (cnp+DSP) stay DANGLING-ANSWERABLE — both roll cleanly against the re-created store (cnp aura re-derives honestly at +2 post-board-clear; DSP ghost NAT20-stabilize face with tally), exactly 1 log row each, tombstones SURVIVE both admin clears (old-pid control 409s post-clear — the claim Set is module-scope, untouched by clear APIs), and the mirror-gated DSP evict honestly 404s the cleared prompt key (benign browser-network class). ZERO bugs; 1 improvement bullet. Console: only the by-design 404 evict-noise lines on the answering tab; fan-out tab clean; log rows SSE-fan out live to the second tab even post-clear.
- **Previous run header (explore, 2026-12-01 run K, HEAD f02179c9c):** novelty: first live descent of the POST-FIX 3-SEAT race/queue lanes — TRUE 3-tab Roll race + queue-head races both families, cross-seat twin answer, reload-replayed 2-deep stack — every leg held exactly ONE adjudication log row per promptId; closes PT#2/PT#3 of that era, ZERO bugs. PT#1 residual fix `6c84287b2` control-trio VERIFIED; `(N remaining)` pending-only counter law re-derived. DSP twin-sweep-by-design law + same-page re-armed twin client-void law. Full detail in git history of this file.
- **Previous run header (explore, 2026-12-01 run J, HEAD 7002d57e6):** novelty: first live descent of the prompt-QUEUE faces, the first TRUE two-tab simultaneous Roll race (2 bugs since FIXED), and the advisory-family LIVE-PEER face. Full detail in git history.
- **Fold-cycle clock:** sixteen full cycles since the 2026-11-25 BD stamp.

## Baseline Fingerprints (re-proved live at this explore run exit, 2026-12-01 run L)

- Change-data `{}` + log `[]` after CLOSED-TAB single-pass API admin clears; store files ABSENT on disk (data/ grep for change|log = 0).
- 15-char roster byte-untouched ALL session — ZERO fixture surgery; `md5 -q *.json | sort | md5 -q` aggregate `e8fe6fa472899506211dc0a2615f1906` at start AND exit; `git status --porcelain public/` EMPTY (0 lines); campaigns/ = 5 baseline folders (no throwaways — seeded lanes event-clear vs the tail: the only post-K commit `d5fcfe4e7` touches server.js dev-serving, not seed code). Runtime churn ONLY (all swept): ghost probe keys QARM2-9/QAW/QAX/QAY/QAGhostL2 + `qaL-cnp-1`/`qaL-hold-1`/`qaL-hold-dsp` prompt/result books (drain-to-evict + wildcard DELETEs; GET-verified back to trio before final clear), `QAGhostL2` counter bucket re-baked by the dangling DSP answer (swept by exit clear). Adjudication-claim tombstones are IN-PROCESS only. Dev pair (inline lock `test-campaign,qa-arena,qa-starter`) killed at exit; ports 80/5173 DARK.
- Zero campaign-lock denials (dev log grep 0 lines).
- Console across 2 tabs: ONLY two browser-network 404 lines, both the mirror-gated clear-legs probing prompt keys an admin clear had already wiped (benign class, playbook §2); zero app errors.

## Priority Targets (deepen-first)

1. **Advisory residuals (carried, run-L grep unchanged):** round-wrap sweep survival for a stamped row (needs a class-marker row + a real seam); advisory stamp keyed on a targetName-ONLY gate te row — `stampLapsedGateAdvisory` (`savePrompt.js:450-451`) still compares raw `te.target` with no `resolveTeTarget` fallback; per the write-seam normalization law producer rows always carry `target`, so the gap is hand-POST-only (SEED-LAW) — needs an OWNER ruling before it can be ridden or filed.
2. **GZ/GX4 lanes still un-ridden live (carried):** Faithful Hound bite row (owner-ruling-gated 5e caster fixture), Tasha's subset handlers, Agathys upcast faces beyond lv5, `4d9eb124e` Pact-Magic popup-slot-level disclosure live warlock census.
3. **Area-helper residuals (carried):** same-name player-token-vs-placedItem precedence in `findToken`; the 5e `{type:'cube',size:20}` live face; Globe/AMF BLOCKING ENFORCEMENT differential (2-caster split rig).
4. **Claim-lane tail (run-L leftover, low value):** FIFO cap face (>200 tombstones evicts oldest — would need 201 claims); the `Next`/`Done` seam "race" is client-local (run-L analysis: advance() mutates only local state — nothing to race, candidate for REMOVAL from the menu, not a ride).
5. **Blocked-ledger carries** *(owner/infra-gated)*: natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`; real-model autopilot/director/recap round-trips.

## Depth Seeds (claims to beat)

- This run: release-leg full-UI ride + nine-leg claim hostile census + admin-clear×armed-prompts×two-tab ride. Beat it by: a release-re-arm ridden through the DSP family UI (run L rode DSP release at API level only); an admin clear landing MID-RACE (two tabs click Roll in the same instant the clear POSTs); or a FIFO-capture of the 200-claim cap eviction.

## Coverage

| Area | Depth | Last verified | Notes |
|---|---|---|---|
| Adjudication-claim release/re-arm lane (PT#1) | **deep (first ride — CLOSED, 0 bugs)** | 2026-12-01 run L | Re-POST of the prompt key with SAME promptId releases the tombstone; replayed prompt on a reloaded tab answers honestly (2nd row); same-page re-armed twin voids SILENTLY client-side (resolvedPromptIdsRef — by design, answerability is per-page); hygiene DELETE of the result key does NOT release; generic `savePrompt-` twin POST does NOT release (pair table strict). Paths: `server/routes/campaigns-changedata.js:380-543`, `ConcentrationPromptModal.jsx:114-190`. |
| Claim lane granularity/hostile shapes | **deep (first census, 9 legs, 0 bugs)** | 2026-12-01 run L | Claims are `campaign|FULL-KEY|promptId`: cross-target same-pid accepted (cnp AND DSP families), per-target repeat 409; no-pid/numeric/empty-string promptIds never gate/claim; mismatched payload-pid re-arm releases only the ghost tombstone; tombstones SURVIVE admin clears (module Set), die only with the server; FIFO cap 200 not ridden. Paths: `campaigns-changedata.js` `saveResultAdjudicationClaim`/`releaseSaveAdjudicationClaim`. |
| Admin clears × mounted board + armed prompts (PT#3) | **deep (first ride — CLOSED, 0 bugs, 1 improvement)** | 2026-12-01 run L | Both clear APIs fired while tab0 mounted Initiative (15-PC board) and tab1 mounted Log, two prompts armed: board retires live, log empties live, prompt overlays DANGLE and answer cleanly against the re-created store; aura/counter re-derive live at answer time; rows fan out SSE to the other tab; post-clear evict 404s are the benign class. Paths: `server/routes/campaigns-admin.js:300-395`, `App.jsx` key dispatch. |
| N-SEAT simultaneous Roll race (3 tabs, single head) | deep (carried run K) | 2026-12-01 run K | Paths: `server/routes/campaigns-changedata.js` (adjudicatedSaveClaims), `src/components/common/{Concentration,DeathSave}PromptModal.jsx`, `savePromptService.js`. |
| QUEUE-HEAD race (3 seats) | deep (carried run K) | 2026-12-01 run K | cnp twin survives head race per-promptId key; DSP twin swept by design (target-wide REPLACE key). Paths: `DeathSavePromptModal.jsx:225-259`, `ConcentrationPromptModal.jsx:181-257`, `savePromptUtils.js`. |
| Replayed 2-deep cnp stack + answer walk | deep (carried run K; run-L re-lived the single-key replay face on the release leg) | 2026-12-01 run L | Paths: `ConcentrationPromptModal.jsx` (snapshot adopt), `src/services/campaign/changeDataSnapshot.js`. |
| Queue counter law `(N remaining)` | deep (carried run K) | 2026-12-01 run K | Paths: `src/components/common/savePromptUtils.js` `promptQueueCounterText`. |
| GM In Play "Unassigned effects" filter | deep (carried run K) | 2026-12-01 run K | Paths: `src/components/gm-screen/GMScreenInPlay.jsx:141-143`, `targetEffectsBucket.js` `resolveTeTarget`. |
| Prompt QUEUE faces | deep (carried run J; counter copy superseded — see law row) | 2026-12-01 run K | Paths unchanged. |
| Lapsed-gate te advisory — livePeer copy, fan-out, REPLACE clear | deep (carried run J) | 2026-12-01 run J | NOT ridden: round-wrap survival; targetName-only gate-row stamp (owner ruling pending, PT#1). Paths: `src/services/automation/common/savePrompt.js`. |
| te fallback-shape refund + GM-screen consumers | deep (carried run K) | 2026-12-01 run K | Paths: `src/components/gm-screen/GMScreenInPlay.jsx`, `hpMaxReduceManualEnd.js`. |
| Death-save modal ladder + result-face tally disclosure | deep (carried run I/J; run-L addendum: ghost NAT20-stabilize face re-witnessed on a DANGLING post-clear prompt) | 2026-12-01 run L | Paths: `DeathSavePromptModal.jsx`, `deathSaveRules.js`. |
| Sibling prompt families reload-replay + ANSWER legs | deep (carried `c4c281768`) | 2026-12-01 run K | Paths unchanged. |
| Reload-replay save-prompt + gate continuation (generic family) | deep (carried); run-L face addendum: a hand-POSTed minimal `savePrompt-` key renders `DC | +0 | = +0` (fields blank-tolerant, hand-POST-only shape) | 2026-12-01 run L | Paths: `SavePromptModal.jsx`, `server/routes/sse.js`. |
| Enter-seam char-bucket integrity across reload | deep (carried `8b2fbf499`) | 2026-12-01 run I | Paths: `src/App.jsx`, `useRuntimeState.js`. |
| Fresh-board card 0-commit arms the death lane | deep (carried `e5e15bfce`) | 2026-12-01 run I | Paths: `initiative/createCreatureHandlers.js`, `displayCreatureUtils.js`. |
| Initiative view as concentration-log dice host | medium (run-L witness: roll from Initiative-only tab landed its row — mount law is per-window-listener, sheets not strictly required for cnp/DSP rows) | 2026-12-01 run L | Paths: `src/hooks/combat/useLoggedDiceRollEventHandlers.js:621`. |
| Area-effect confirm-lane slot payment (Globe/Forcecage/AMF) | deep (carried `e56a71b13`) | 2026-12-01 run F | NOT ridden: blocking ENFORCEMENT. Paths: `useAreaEffectHandlers.js`. |
| Forcecage area helper | deep (carried) | 2026-12-01 run F | NOT ridden: same-name token precedence; 5e-cube face. Paths: `areaMembership.js`. |
| Forcecage teleport-attempt gate (W19=A) | deep (carried) | 2026-12-01 run G | NOT ridden: multi-cage sequential saves. Paths: `forcecageHandler.js`. |
| Initiative board / Next-walk / mount-merge | deep (carried) | 2026-12-01 run I | Paths: `src/components/initiative/`. |
| Cadence summary row (`drainRoundWrapClocks`) | deep (carried) | 2026-12-01 run D | Paths: `src/components/initiative/`. |
| Sheet dice lanes (ability/save/check/attack/damage chips) | deep (carried) | 2026-12-01 run D | Paths: `src/components/char-sheet/`. |
| Wind Walk lane | deep (carried) | 2026-11-30 | NOT ridden: 10-cap selection + re-cast clock-replacement. |
| Gated-picker dismissal tier (Escape) | deep (carried) | 2026-11-30 | Paths: `src/components/common/`. |
| GZ caster lanes — Armor of Agathys (GX4=C) | deep (carried) | 2026-11-30 | NOT ridden: upcast faces, non-warlock hosts. |
| Elapsed-time ladder / duration sweeps | deep (carried) | 2026-12-01 run D | NOT ridden against a real sweep seam. |
| Spell-cast lane (warlock/wizard) — Pact Magic popup disclosure | medium (carried) | 2026-12-01 run F | `4d9eb124e` disclosure still not re-ridden on a warlock. |
| Throwaway seeded lanes (quick-create, checklist, regenerate, typed delete) | deep (carried — event-clear re-checked run L: only `d5fcfe4e7` post-K, touches no seed code) | 2026-12-01 run L | Carried rows stand. |
| TV presentation / Victory banner / delegation / Allies + FF | deep (hostile two-tab rig, carried) | 2026-11-26 | NOT ridden: visitor-side FF dialog; defeat/wipe face. |
| Character wizard | deep (carried) | 2026-11-26 | Escape fix carried. |
| Maps-manager rename lane / WSAD camera | deep (carried) | 2026-11-26 | Carried. |
| Encounter Playtest lane | deep (carried) | 2026-11-26 | — |
| Toolbelt (both lanes) | deep (carried) | 2026-11-25/26 | — |
| Chronicle / Offline ambience / Print & handouts / Token personalization | deep (carried) | 2026-11-25 | — |
| Map activate vs Open semantics | deep (carried) | 2026-11-25 | — |
| Light/dark theme | shallow→medium (carried) | 2026-11-25 | — |
| Character sheets (spell-tab cast lanes focus) | deep (carried) | 2026-12-01 run F | STILL shallow: sheets internals beyond header/rest/initiative/dice/spell-cast lanes. |
| GM Screen party table + In Play strip | deep (carried run J/K) | 2026-12-01 run K | Paths: `src/components/gm-screen/`. |
| Campaign select / SSE core | medium (+ run-L re-lived: two-tab select, post-clear SSE row fan-out to the Log tab; :80 dev pointer page `d5fcfe4e7` live — UI runs on :5173, :80 API-only) | 2026-12-01 run L | Paths: `src/App.jsx`, `src/services/ui/sseClient.js`, `server/routes/sse.js`, `server.js`. |

## Improvement backlog

<!-- Open items only. e2e-explore appends dated bullets here; e2e-implement-improvements consumes and REMOVES them. -->

- 2026-12-01 run L: **Admin clear leaves armed prompt modals dangling-and-answerable.** Both admin clears null-echo only `combatSummary` (+overlay/log) (`campaigns-admin.js:327-329`), so mounted cnp/DSP/save-prompt overlays survive the wipe still fully rollable — answers honestly re-create store keys/log rows the GM just erased, and the mirror-gated DSP evict then honestly 404s the cleared key (benign console noise). Not a bug (per-lane convergence law + honest server truth), but a GM pressing "clear the table" reasonably expects adjudication UIs to retire too. Suggested: at the clear seam, additionally publish null echoes for `change-<c>-{concentrationPrompt,deathSavePrompt,savePrompt}*` keys the store still holds (the store map is in hand pre-delete at `:319`), or widen the Admin advisory strip copy to name pending saves.

## Blocked / not verified (replaced this run)

- Advisory round-wrap sweep survival — unchanged carry (needs an authored-marker row + real round seam).
- targetName-only GATE-row advisory stamp — unchanged: hand-POST-only shape, OWNER ruling needed before riding (PT#1).
- GT/GX4 lanes (Faithful Hound bite — owner-ruling-gated 5e caster fixture; Tasha's subset handlers; Agathys beyond lv5; `4d9eb124e` Pact-Magic census) — unchanged owner/infra-gated carries.
- Area-helper residuals (same-name `findToken` precedence; 5e-cube face; Globe/AMF blocking enforcement; multi-cage sequential saves) — unchanged carries.
- Natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`; real-model autopilot/director/recap round-trips — unchanged owner/infra-gated carries.
- Claim FIFO cap (200) eviction face — needs 201 hand-rolled claims; judged low-value, not ridden (PT#4 note).
