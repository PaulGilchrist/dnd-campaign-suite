# fixpass #1197 — S179: animal-spirit CONSUMER-leg `|| 20` tail + fixture migration (#1195 follow-on)

LEAF EXECUTOR record, 2026-12-23. Queue source: `.opencode/plans/test-maintain-bugs.md`
(S179 — #1195 §7.1's filing, Class C auto-dispatch: "the #1195 parser-leg guard is the
proven shape, identical instance one hop downstream"). Template: #1195's landed parser-leg
guard (`.opencode/plans/fixpass-1195-fortify-tempHp-census.md`) + this file's own landed
console-only refusal idiom (refusalLog.js:7-8, owner ruling W13=A 2026-11-30). Governance:
charter Class A (B5-13 no-fallback law) + Class C (family extension of an adjudicated fix's
proven shape to identical instances) + the #1170/#1195 fixture-launder discipline.

## 0. Fences honored

TOUCHED (exactly): `src/hooks/combat/saveProcessing.js` +
`src/hooks/combat/saveProcessing.animal-spirit.test.js` + this plan file.
NOT touched: the in-flight lanes dirty in `git status` — #1194's (spellMasteryHandler /
signatureSpellsHandler / SavantHandler), #1196's (auraOfVitalityHandler.js /
clearExpirationEffects.js), #1195's landed MonsterCardHelpers.js + its test files, #1191's
anchor-shape producers, #1188's/#1189's/#1182/#1183's lanes — all read, not touched;
`MonsterCardHelpers.js` (CLEAN per the dispatch, out of fence — ran as CONTROL);
`MonsterCardModal.jsx` (chooser threader, out of fence — read-only census); public/data/**
and public/campaigns/** (never — code-only lane; zero data edits). Git read-only; the full
suite NOT run (orchestrator owns the checkpoint sweep). git diff attribution verified:
saveProcessing.js diff = my two hunks only (+24/-2), test diff = my hunks only — no
pre-existing lane edits in either file.

## 1. Census (verify-first at current bytes — content-grep, never memory)

- **The tail EXISTS at current bytes**: `saveProcessing.js:1315`
  `const amount = Number(context.animalSpiritFortifyHp) || 20;` → `setTempHp(attackerName,
  amount, campaignName)` (:1316, runtime store = game state, replace-if-larger) + the
  dedicated `temp_hp` log row (:1322-1329, owner ruling 2026-12-20 W-LOGFAMILY #7). The
  queue's :1315 cite was exact at intake.
- **Consumer-leg reachability POST-#1195** (the census question the dispatch posed):
  - **The chooser path (the ONLY production arming path)**: MonsterCardModal.jsx:647
    threads `animalSpiritFortifyHp: variant?.tempHp ?? null` alongside
    `animalSpiritVariant: variant?.key ?? null`. Post-#1195 the parser refuses any trio row
    missing the THP phrase (null transport → the chooser does not arm at all —
    MonsterCardModal.jsx:692), so a FORTIFY variant reaching :647 ALWAYS carries a
    parser-validated finite non-zero `tempHp`. The tail NEVER fires on a healthy chooser
    pick. Repo-wide grep of `animalSpiritVariant\s*[:=]` confirms :647 is the sole
    production setter.
  - **The remaining faces that reach the consumer leg**: (a) contexts built via
    `buildAbilitySaveRollContext`'s DEFAULTS (`animalSpiritFortifyHp = null`, :2218) with a
    fortify variant armed without threading the hp — `Number(null)` = 0 → the tail launders
    it to 20 (a producer-bug data hole); (b) any caller omitting the field entirely —
    `Number(undefined)` = NaN → the tail launders it to 20 — **the LIVE instance was the
    test fixture itself**: `saveProcessing.animal-spirit.test.js` `spiritContext` (:82-91
    pre-fix) omitted `animalSpiritFortifyHp`, so its fortify pin (:118/:132) passed
    `undefined → 20` THROUGH THE TAIL — the fixture was a regression-protector of the
    removed branch (the #1184 portent `cs(round = 1)` helper-launder class, #1195 §7.1(b));
    (c) corrupt non-finite values (`'abc'` → NaN → 20). All developer-only faces — no
    player-facing path can produce them post-#1195.
  - **Other tests touching the field**: MonsterCardModal.secondary-save-transport.test.js
    :125-126 and MonsterCardModal.staged-roar.test.jsx:100-101 both carry
    `animalSpiritVariant: null` + `animalSpiritFortifyHp: null` → the :388
    `if (context?.animalSpiritVariant)` gate refuses entry → byte-inert, unaffected by the
    guard. saveProcessing.animal-spirit.test.js is the ONLY test file arming `'fortify'`.
- **The laundering set** of `Number(x) || 20` at this seam: `undefined` → NaN → 20;
  `null` → 0 → 20; `0`/`'0'` → 0 → 20; any non-numeric → NaN → 20. Identical to the
  parser leg's recorded set (#1195 §1). Negatives: `-5 || 20` = -5 — the tail passed them
  THROUGH (never laundried); out of this fix's scope (§7.2). Infinity: truthy pre-fix
  (pass-through); the `!Number.isFinite` leg refuses it — the recorded #1195 superset.
- **The lane's refusal idioms** (the log-face question, surveyed at current bytes):
  (i) `grantSaveVariantClause` :600-602 — finite-rounds guard: console.error + THROW
  (a DIFFERENT lane — saveVariant, not animalSpiritVariant — and #1195 §7.1 prescribed the
  skip-the-grant transport, not a throw); (ii) exhaustion corrupt-stored :905-916 —
  console.error + `exhaustion_grant_refused` advisory ROW + zero writes, explicitly
  "this lane's OWN advisory idiom" (a different family — player-facing corrupt state on a
  target's bucket); (iii) applySaveOutcome autoDamageDamageType gate :987-988 + MA-0427
  secondary-leg gate :1772-1774 — console.error + refuse + zero writes, **console-only per
  refusalLog.js:7-8** ("a data-hole guard is never a campaign-log row"); (iv) the trio's
  OWN existing refusal face — unknown-variant :1381 — console-only.

## 2. The fix (B5-13 landed idiom — #1195's parser-leg shape, one hop downstream)

1. **Guard leg** (saveProcessing.js:1333-1337): `const amount =
   Number(context.animalSpiritFortifyHp);` → `if (!Number.isFinite(amount) || amount ===
   0)` → loud `[saveProcessing:animal-spirit-fortify-corrupt]` console.error carrying the
   corrupt face as payload → `return` (the fortify branch's own early return — the grant
   skip). Guard set = EXACTLY the tail's laundering set (missing/non-numeric → NaN,
   zero/null → 0), mirroring the parser leg's leg verbatim; the `!isFinite` leg also
   refuses Infinity (the recorded #1195 superset, unreachable from the chooser).
2. **Refusal transport**: skip the grant — ZERO writes (no `setTempHp`, no `temp_hp` row,
   no fabricated amount anywhere). The save pipeline itself is untouched (the guard sits
   inside `applyAnimalSpiritVariantGrant`'s fortify branch; damage/te/clock legs are
   independent). The :388 `if (context?.animalSpiritVariant)` gate is NOT the transport
   here (the context DOES arm the variant — the corrupt face is the hp value); the
   branch-local return is.
3. **The tail DELETED, not left dead** (#1184's parry discipline): no `|| 20` remains
   anywhere in the fortify branch; the amount is the validated capture-threaded value,
   byte-identical on healthy faces (the disk row's authored 20 rides the #1195-guarded
   parser capture → :647 → here, unchanged).
4. **Tag convention**: this file's lane-scoped `[saveProcessing:<lane>]` console.error
   convention (the sibling grant-row catch already uses `[saveProcessing:animal-spirit-fortify-granted]`;
   the exhaustion corrupt guard's `[saveProcessing:exhaustion-corrupt-stored]` is the
   nearest twin), with the MA-0275 lineage number in the message body (the file's
   MA-0427 gate pattern: `[saveProcessing] Refusing MA-0427 ...`). The parser leg's
   `[MA-0275]` tag stays in MonsterCardHelpers.js (that file's convention) — the two legs
   are linked by the MA number + the #1197/S179 attribution in both comments.
5. **Comment hygiene**: the function header gained the refusal clause (the amount rides
   the context; a non-finite/zero face refuses loudly, zero writes — #1197); the inline
   block carries the census (post-#1195 chooser always threads a validated value; the tail
   fired only on corrupt/missing faces), the guard-set rationale, the refusal transport,
   and the console-only log-face ruling. The test header's stale laundering-blessing claim
   ("default 20, the number no longer rides the context") rewritten to the landed record.
6. **No complexity risk**: the inline leg sits well under the warn@15 ceiling (eslint
   confirmed zero warnings, §6a).

## 3. The log-face choice + WHY — console-only (silent zero-writes + loud console.error, NO refusal row)

**Chosen: console-only.** The full chain:

1. **refusalLog.js:7-8 (owner ruling W13=A, 2026-11-30) is standing law and it decides
   this face directly**: "Developer-only data-hole guards (unparseable authored durations,
   fabricate-bans) STAY console-only — never route those here." The W13=A refusal-row
   pattern is for PLAYER-FACING refusals (a feature/spell press blocked by the rules —
   resource spent, prerequisite missing). A corrupt `animalSpiritFortifyHp` context face is
   NOT player-facing: post-#1195 the chooser always threads a validated value (§1), so the
   guard fires ONLY on developer-only faces (producer-bug defaults, fixture laundries,
   hand-built corrupt contexts). It is a data-hole guard, verbatim in the rule's class.
2. **This file's own console-only twins cite the rule verbatim**: the autoDamageDamageType
   gate (:983-984 "console-only per refusalLog.js:7-8 (a data-hole guard is never a
   campaign-log row...)") and the MA-0427 secondary-leg gate (:1768-1770, same cite) —
   both data-hole refusals in the SAME pipeline, both console-only. The fortify guard is
   the same class in the same file → the same idiom.
3. **The trio family's OWN refusal precedent is console-only**: the unknown-variant face
   (:1381) — the one refusal face the MA-0275 trio already had — writes no row. The trio
   family stamps GRANT rows only (temp_hp / marked_as_prey_granted / pesky_swarm_granted);
   it has no refusal-row lineage.
4. **#1195's own §7.1 prescription (the filing that spawned this dispatch)**: "finite +
   non-zero → refuse the grant + loud console.error + zero writes ... a refused grant must
   skip the `setTempHp` + `temp_hp` row" — no refusal row named; and the parser leg itself
   (#1195, one hop upstream, same feature) refused console-only (null transport, no row).
5. **The contrast is recorded, not adopted**: the exhaustion corrupt-stored guard's
   `exhaustion_grant_refused` row (:907-915) is explicitly "this lane's OWN advisory
   idiom" — a DIFFERENT family (its own immunity-advisory + MA-1639 lineage) handling a
   corrupt player-facing target-bucket state. Adopting it here would invent a refusal-row
   lineage the trio never had and route a developer-only data hole into the campaign log —
   exactly what W13=A bars. The saveVariant guard's THROW (:602) was also not adopted: a
   different lane's harsher transport, and #1195 §7.1 prescribed the skip-the-grant
   transport for this instance.

## 4. Fixture migration (no-legacy — the fixture stops blessing the removed tail)

`spiritContext` (test :82-101 post-fix) now carries `animalSpiritFortifyHp: 20` — the
disk-true shape: the trio row authors "gains 20 Temporary Hit Points" (monsters.json
:5271, #1195's deep-walk census: 1/1), the parser captures it, the chooser threads
`variant?.tempHp ?? null` (= 20 for a Fortify pick) alongside the variant key. The
fixture's omission was the LIVE laundering face (§1(b)) — a regression-protector of the
removed branch. The field is inert on the non-fortify pins (the fortify branch is
unreachable without `animalSpiritVariant: 'fortify'`; the :388 gate refuses entry without
a variant) — verified by the unedited marked_as_prey/pesky_swarm/no-variant pins staying
green. The refusal it.each overrides the base 20 with each explicit corrupt face AFTER the
spread (the undefined face rides an explicit `animalSpiritFortifyHp: undefined` key, so it
is exercised as a real corrupt face, not laundered by the base value — S49/#1166[a]
discipline).

## 5. Pins (4 added, 1 fixture-migrated; ZERO deleted-to-pass)

Per #1195's pattern: `it.each` over the corrupt faces asserting console.error EXACTLY once
with the EXACT tag string + the EXACT corrupt payload, PLUS the zero-writes assertions
(no `tempHp` in the runtime store, no `temp_hp` row in the log). Direct explicit corrupt
faces — the fixture's base 20 is overridden per face (§4).

| File | Added | Migrated |
|---|---|---|
| saveProcessing.animal-spirit.test.js | 4 — corrupt animalSpiritFortifyHp it.each ×4: `undefined` (the pre-#1197 fixture face) / `null` (buildAbilitySaveRollContext default transport) / `0` (zero face) / `'abc'` (non-numeric → NaN) — the COMPLETE laundering set of `Number(x) \|\| 20`, one face per laundering branch | **1** — the fortify healthy pin's CONTEXT was the laundering vehicle: pre-fix it silently blessed `undefined → \|\| 20 → grant 20` (the fixture omission); post-migration the same pin (unedited assertions — tempHp 20, temp_hp row amount 20, `/gains 20 Temporary Hit Points/i`) rides the AUTHORED 20 through the validated path, and doubles as the over-refusal control (an over-broad guard reddens it). The header comment's "default 20, the number no longer rides the context" laundering-blessing claim rewritten (§2.5). |

Controls green UNEDITED: the #1195 parser pins (MonsterCardHelpers.animal-spirit ×11 —
disk-row truth table, byte-inert ×5, distinct-value fiction, corrupt it.each ×3, healthy
no-range), the ma0875-thp-clause lane ×5 (incl. the whole-database census + the Animal
Lord cross-exclusion), save-variant-chooser ×4, conditionEffects.animal-spirit ×4 (the te
consumer folds), saveProcessing.ma0875-thp-grant ×3 (the same-file twin THP lane — the
adjacent `context.tempHpGrant` branch, untouched by this fix).

## 6. Verification (scoped ONLY — the orchestrator owns the checkpoint sweep)

### 6a. RAW vitest numbers

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | the affected consumer file | 1 | 8 | 0 |
| 2 | the 5 controls | 5 | 27 | 0 |
| 3 | consolidated (per-file counts, verbose) | 6 | 35 | 0 |

Per-file (run 3): saveProcessing.animal-spirit **8** (was 4 at #1195 intake → net +4: the
corrupt it.each ×4; the 4 pre-existing pins migrated-not-deleted) · MonsterCardHelpers.animal-spirit
11 (control) · ma0875-thp-clause 5 (control) · conditionEffects.animal-spirit 4 (control) ·
save-variant-chooser 4 (control) · saveProcessing.ma0875-thp-grant 3 (control).
Run 1 duration 523ms · run 2 828ms · run 3 789ms.

- **eslint (both touched files, `--max-warnings 0`): exit 0 — zero warnings, zero errors**
  (no complexity warning: the inline guard sits well under the 15 ceiling).
- git status attribution: my footprint = saveProcessing.js +
  saveProcessing.animal-spirit.test.js + this plan file. `git diff` on saveProcessing.js
  shows ONLY my two hunks (header clause + guard; +24/-2) — no pre-existing lane edits in
  either file. All other dirty entries are the orchestrator's + the in-flight lanes listed
  §0 — read, not touched.

### 6b. Mutant sensitivity (reasoned — pins are strongest-form)

Restore `|| 20` → every corrupt face launders a fabricated 20 → the fortify branch stamps
`setTempHp(20)` (the `toBeUndefined` assertion reddens) + the `temp_hp` row (the
`toBe(false)` assertion reddens) + emits NO console.error (the `toHaveBeenCalledTimes(1)`
assertion reddens) + the exact-tag/payload assertions redden. Over-broad guard (refusing
healthy 20, or negatives) → the migrated healthy fortify pin reddens (tempHp 20 expected).
Wrong transport (throw, or a guard before the variant branch) → `resolveSave` rejects or
the save pipeline breaks → every pin in the file reddens. The fixture migration itself is
mutant-protected: re-omitting the field from `spiritContext` while the guard is live
reddens the healthy pin (undefined → refusal → no tempHp) — the omission face can never
silently regress to a blessing again. Prior live evidence of this family's mutant
sensitivity: #1174's S106 first-attempt failure + #1168's Death Ward lesson.

## 7. Follow-ons (report, don't touch) — triaged per the Defect Class Charter

1. **[Informational — no dispatch] the read-side `|| 0` at :1339**
   (`Number(getRuntimeValue(attackerName, 'tempHp', campaignName)) || 0` — the granted
   amount for the row's "(tempHp write unconfirmed, now N)" note): a read-side display
   default, NOT game-state laundering — `getRuntimeValue` returns null/undefined for an
   UNSET key, and 0 is the honest value for "no THP exists" (a prior pool would be returned
   as-is, not defaulted). It sits in the Pinned-intentional-contract exclusion class of
   B5-13 (the fabricated-looking value is the true one for the unset case). Recorded per
   the `||0` charter keyword; no dispatch derives.
2. **[Informational — no dispatch] negatives pass the guard**: `context.animalSpiritFortifyHp
   = -5` is finite + non-zero → passes → `setTempHp(-5)`. Pre-fix the tail passed -5
   through too (`-5 || 20` = -5) — negatives were NEVER in the tail's laundering set, so
   they are out of this fix's adjudicated scope (#1195's guard-set prescription: "the same
   laundering set the parser leg covers" = {NaN, 0} ∪ {±Infinity} superset). Unreachable
   from the chooser (the regex `(\d+)` cannot capture a minus sign — #1195 §1); reachable
   only from a hand-built corrupt context. If the owner ever wants a positive-only leg, it
   is a one-line widening — NOT auto-dispatched (not an instance of the adjudicated class).
3. **[Queue state — orchestrator's file, NOT touched per fence] S179 is DONE**: consumer
   leg guarded + fixture migrated + pins landed. #1195 §7.1's Class C filing is consumed;
   the parser leg (#1195, landed) + consumer leg (#1197, this) are now the complete
   two-leg unit #1195 §7.1 contemplated.
4. **[In-flight lanes — untouched]** #1194 (spellMasteryHandler/signatureSpellsHandler/
   SavantHandler) + #1196 (auraOfVitalityHandler/clearExpirationEffects) + every other
   dirty entry in git status: read-only census, zero edits (§0).

## 8. Bottom line

- **S179 LANDED: the animal-spirit consumer-leg `|| 20` tail GUARDED** per the B5-13
  landed idiom (#1195's parser-leg shape, one hop downstream): validate-first
  (`!Number.isFinite || === 0` — exactly the tail's laundering set) + loud
  `[saveProcessing:animal-spirit-fortify-corrupt]` console.error carrying the corrupt face +
  honest refusal = ZERO writes (no setTempHp, no fabricated temp_hp row). **Log face:
  console-only per refusalLog.js:7-8** (owner ruling W13=A — a developer-only data-hole
  guard is never a campaign-log row; this file's two console-only twins + the trio's own
  unknown-variant face are the precedents; the exhaustion refusal-row idiom is a different
  family's and was NOT adopted — §3). Healthy faces byte-identical (the disk row's authored
  20 rides the #1195-guarded parser capture unchanged); the tail deleted, not left dead.
- **Fixture migrated to disk-true (no-legacy)**: `spiritContext` now carries the authored
  `animalSpiritFortifyHp: 20` (the chooser's Fortify-pick shape); the fixture stopped being
  a regression-protector of the removed tail. The healthy fortify pin's assertions are
  unedited (migrated, not rewritten) and double as the over-refusal control.
- **Pins: 4 added (strongest form — exact tag + exact payload + zero-writes assertions
  across the complete laundering set) + 1 fixture migration, ZERO deleted-to-pass.**
- **RAW: run 1 = 1 file / 8 tests / 0 failed (affected) · run 2 = 5 files / 27 tests /
  0 failed (controls) · lint: exit 0 zero warnings zero errors · all controls green
  unedited · git read-only · full suite NOT run.**