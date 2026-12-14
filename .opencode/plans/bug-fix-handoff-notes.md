# Bug-Fix Dispatch Handoff Notes (2026-12-13)

Written by the outgoing fix-pass orchestrator at the owner's request, before session handoff.
Read this alongside the owner dispatch-protocol prompt — this file records the owner decisions
and the queue-shape judgments the protocol prompt does not carry.

## Owner decisions (2026-12-13, answered live)

1. **File split: KEEP.** `test-maintain-bugs.md` = lean open-🔴 dispatch queue + protocol +
   carried-forward residuals (200 lines ≈ 14K tokens). `test-maintain-backlog.md` = ⚠/🗑/📌
   tiers + batch-flush context (read section-by-section only when those gates come up — never
   wholesale).
2. **Owner-gated 🔴 items: SKIP and report at end.** Dispatch all non-gated 🔴 fixes first;
   present the gated items as a consolidated evidence list in the final tally for owner ruling.
   Never stop the loop for them.
3. **🗑 tier: BLANKET-APPROVED (2026-12-13).** Dead-export / dead-code deletions proceed
   automatically once the 🔴 queue is empty — still re-verify zero-consumer at current bytes
   before every deletion and retire pins in the same change. ⚠ and 📌 remain approval-gated:
   ask ⚠ once per item (fix / skip / investigate); 📌 as one batched question at section start.
4. **Plans-only commit: MADE** by the outgoing orchestrator (prune + split + these notes).
   Any further git commits need fresh owner permission.

## Queue shape (pruned 2026-12-13)

- bugs.md 🔴 section: **107 raw item lines ≈ 85 unique defects** (duplicate re-cites of the same
  defect across batches exist — dedup per the grouping decisions below).
- Every item cites its discovery lane `(run2#NNNN)`; the evidence ledger is
  `test-maintain-ledger.md`. The subagent prompt already requires re-verifying liveness at
  current bytes before fixing — test passes may be weeks stale.
- Settled history (fixes #1–#77 program record, 99 stamped items, 19 emptied batch sections)
  is in git history: `git log --oneline -- .opencode/plans/test-maintain-bugs.md`.
- The two 📌 top-section entries about CharCharacterAdvancement / ShortRestModal renames are
  STALE (completed by fix#73) — noted in the backlog file itself.

## Dispatch-grouping decisions (outgoing orchestrator's judgment)

One bug per subagent is the law; these are the judged groupings/exceptions:

1. **ASI double-pass family = ONE dispatch**: `quickBuildService.js:80-83` AND
   `config/utils.js:90-94` (run2#3255) — same root cause (computeRacialIncreases double-call
   summed), same fix.
2. **`useWizardAbilities.js:13-16` slim-race = SEPARATE dispatch** (run2#3255) — different root
   cause (slim {name,subrace} fed to a full-row consumer); lands independently of #1.
3. **Polymorph recast-clobber family = ONE dispatch**: `truePolymorphService.js:98/:221` +
   `applyCreatureForm:101` + `polymorphService.js:78-82` (run2#1810-era, run2#2528, run2#2573) —
   one defect pattern (unconditional polymorphOriginal clobber), one consistent
   isFirstTransform-guard fix (`animalShapesService.js:66-73` is the canonical guard).
4. **radianceOfDawnHandler = TWO sequential dispatches**: saveDc coercion mismatch (run2#3402,
   cites :253 vs :58), then `dcSuccess='none'` hardcode (run2#3402, :254) — same file, distinct
   defects. The dcSuccess fix is RULESET-DEPENDENT (5e disk says half-on-success; 2024 omits it)
   — Data Authority: read both disk rows.
5. **warMagicSpellHandler = TWO sequential dispatches**: heal-pays-slot (run2#3335, :431), then
   hardcoded chooser copy (run2#3335, :57) — same file.
6. **rulesetSwitchPreview = TWO sequential dispatches**: ability-group OR-evaluation (run2#3267,
   :153-157), then feat-cap double-count (run2#3267, :323-329) — same file.
7. **handlePlainDamage `.bonus`→`saveBonus` = ONE dispatch** covering every re-cite: run2#1655
   (:269/:285 old lines), run2#1726, run2#2406 (:303/:319), run2#3343 — lines shifted across
   eras; verify at current bytes. The success path reads `saveBonus ?? bonus` correctly — mirror
   that shape on the failure path; flip the honestly-pinned failure tests.
8. **ElementalAttunementModal = TWO dispatches**: double-commit (run2#3400) and Thunder-push
   dispatch (run2#3412-15; also run2#2577, run2#1977). The run2#1977 residual facets (re-rolled
   log rolls, `rawDamage ?? 0`, null-summary silent drop) need a liveness CHECK at dispatch —
   fold the check into the Thunder lane's report; fix only what the two filed items name.
9. **chronicleService.js:166 hex {q,r}→{col,row} (run2#2590): dispatch WITHOUT further approval**
   — judged: the app-wide canonical travel-hex shape is {col,row} (every producer + the renderer);
   the test fixture pin masks the defect; source+fixture migrate in one change.
10. **saveAttackHandler = TWO dispatches**: campaignName-drop family (run2#1814/:176 +
    run2#1827/:35) and phantom-decrement missing-uses guard (run2#3404/:192-199) — distinct
    defects, same file, sequential.
11. Other duplicate re-cites (verify once, skip the second entry): CharSummary.jsx:305-306 stray
    ')' (run2#1677 + run2#1690-94 re-cites + run2#3341) = ONE dispatch; giantAncestryEntryPoints
    arg-order (run2#1730 + run2#3358) = ONE. CharSummary.jsx:606 innerRadiance tuple is separate.

## Owner-gated 🔴 items — SKIP, collect evidence, report at end

Gate markers in item text: "OWNER RULING REQUIRED" / "DATA AUTHORITY" / "owner-only lanes" /
"OWNER-ARBITRATION REQUIRED". The nine:

1. CLA-023 nonmagical-resistance gating architecture (#1182; fix#356 census quoted options
   A/B/C inside the item's QUEUED-refresh stamp) — owner architecture decision.
2. races.json(2024) Deep Gnome / Magic Stone data gap (#1268) — public/data authoring is
   owner-only.
3. draconicFlightService chokepoint fiction (#1357/#1358) — owner refactor (delegate + delete dupes).
4. BI-offense hit ownership arbitration (fix#338b) — modal-owns-hit vs popup-owns-hit.
5. CharClassFeatures.jsx:184-187 'hour'→'1_hour' badge token (run2#3346) — item self-gates.
6. Cosmic Omen uses_expression min-1 (run2#3360) — public/data edit.
7. healer_kit token, feats.json:268 + 2024 twin (run2#3417) — public/data edit.
8. Crusher 2024 push-rider data (run2#3474) — public/data edit.
9. ancient-blue Sonic Boom area token (run2#2697; MA-0174 carries a re-pin obligation) —
   public/data edit.

NOT gated despite its tag: **classRules.js:204-211 getMonkFeatures (run2#3498)** carries a
"(DATA AUTHORITY)" tag but the fix is code-side (read the existing disk Monk rows; NO public/data
write) — dispatch it as a normal 🔴.

## Cadence + standing rules (unchanged from the protocol prompt)

- One fresh subagent per bug; scoped `npx vitest run --bail=1 <files>` + `npx eslint <files>`
  per lane; `npm run lint && npm run test:run` ONCE in the background after every ~5 fixes
  (dispatch a fix lane only on unexplained failure).
- Campaign lockdown: `test-campaign` only. Never touch Frostfall / Testing G1/G2/G3 / any other
  campaign. `public/data/**` is read-only for fix lanes (Data Authority: edits need owner sanction).
- No game-state timers; server-first runtime state; registry-first effect keys; turn-seam
  duration ladder (1 round = 6s; <1min no marker; ≥1min<1h 'combat'; ≥1h<24h 'rest'; ≥24h
  'longRest'; indeterminate = manual GM only).
- Git: read-only inspection; the plans-only commit for this prune is already made and authorized —
  any further commit needs fresh owner permission.
- Record every outcome (fixed / already-fixed / skipped + reason) in test-maintain-bugs.md next
  to the item.

## Tier gates after the 🔴 queue is empty

1. 🗑 — PRE-APPROVED (owner 2026-12-13): proceed per item; zero-consumer re-verification at
   current bytes first; retire pins in the same change.
2. ⚠ — ask the owner once per item (fix / skip / investigate) before dispatching.
3. 📌 — one batched approval question at section start ("all" / "skip N,M").
4. Carried-forward residual tickets (bugs.md section) — treat as 🗑/📌-class: verify liveness;
   several may already be consumed (noted per entry); fold into the tier approval questions.
5. Final tally: fixed / skipped-by-choice / already-fixed + the gated-item evidence list +
   reminder that code changes are uncommitted.
