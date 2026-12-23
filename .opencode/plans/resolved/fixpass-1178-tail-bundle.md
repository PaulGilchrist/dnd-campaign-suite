# fixpass #1178 — S111 + S112 + S113: the bundled tail family (casting_time producer + beacon log row + encounters round-latch ×8)

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
lines 80-82 (S111 from #1171 F-1, S112 from #1171 F-2, S113 from #1174 §7.1). Templates:
#1171's F-c guard + producer context (S111 origin), #1151[b]'s bane guarded-const (S111/S112
fix shape) + the bless envelope-first ruling (S112 census valve), #1174's family-1 guarded
shape (S113 exact template). Governance: the standing no-fallback law (charter Class A) +
the Defect Class Charter triage-at-filing discipline + the #1174 fixture-launder lesson.

## 0. Fences honored

TOUCHED (exactly 12 files, `git diff --stat` = 427 insertions / 25 deletions, all fenced):
`modalSpells.js` + `modalSpells.massSuggestion-pay-at-confirm.test.js` ·
`beaconOfHopeHandler.js` + `beaconOfHopeHandler.test.js` ·
`monsterGuardianProtection.js` + `.test.js` · `monsterBurstOfIngenuity.js` + `.test.js` ·
`monsterRedirectAttack.js` + `.test.js` · `monsterJinx.js` + `.test.js` · this plan file.
NOT touched: #1175's set (FiendishLegacyModal/getPreSelectedSpells/automations-manifest —
IN FLIGHT, dirty in git status, read not touched), #1176's set (both spells.json — IN
FLIGHT; read-only disk census only), `MonsterCardHelpers.js` (#1174 landed — read as the
template reference; its dirty diff is #1174's landed work, NOT attributed, NOT reverted),
faithfulHoundHandler/symbolHandler (S108 queued), spell.js/spellPreparationService (S115
queued), useActionSpellMetamagic.js/MassSuggestionModal.jsx (#1171 landed — MassSuggestionModal
read as the F-c guard control, unedited), the attack-lane files, combat/steps/ deletions,
2024/classes.json, spellCalc.js, `public/campaigns/**` (never). Campaign data untouched;
git read-only (status/diff/log inspection only); the full suite NOT run (orchestrator owns
the checkpoint sweep; baseline sweep #154 GREEN 4083/40,518/0).

## 1. Per-face census → verdict

### S111 — `modalSpells.js:77` producer casting_time tail → RETIRE the tail (bare passthrough)

- **What the fabricated value feeds** (the dispatch's census question): the chooser payload's
  `castingTime` → modal state (`CharActionModals.SecondaryModals.jsx:130-135` spread) →
  `MassSuggestionModal` prop → `consumeMassSuggestionSlot` (MassSuggestionModal.jsx:36-60)
  stamps it on the `type:'spell'` cast log row — **display/audit ONLY**; `prepareSpellCast`
  receives just `{ name, level }` (no mechanic byte). The slot spend + saves never read it.
- **Producer trace**: disk rows AUTHOR casting_time on both rulesets (5e `'1 action'` /
  2024 `'Action'` for Mass Suggestion; whole-file 5e 342/342 rows, 2024 393/394 — the one
  silent 2024 row is the read-only S59 observation, re-confirmed here). The cast row fed to
  the producer is the disk clone → the tail fires ONLY on a row missing `casting_time` →
  **corrupt-only**.
- **The loud catch already exists**: #1171's F-c guard (landed, MassSuggestionModal.jsx:480-482)
  fires at the log-line stamp site when the prop is absent. #1171's F-1 record prescribes the
  exact producer fix: "retire the tail → pass `spell.casting_time` bare → the payload's
  `castingTime` is `undefined` on a corrupt row → THIS pass's modal guard catches it → loud +
  honest absence." **No producer-side console.error** — a second guard would double-log the
  same corrupt row at open AND confirm. The producer is the VERBATIM forwarder (its own test
  header: "Producer forwards casting_time VERBATIM (no normalization)").
- **Verdict: RETIRE the `|| 'Action'` tail → bare `castingTime: spell.casting_time`** + census
  comment. Healthy disk-true passthrough byte-identical (the toStrictEqual exact-key-set pins
  are the controls); corrupt row → payload key honestly `undefined` → the modal guard (already
  pinned, #1171) is the loud catch → the log row omits castingTime.

### S112 — `beaconOfHopeHandler.js:62` `|| '1 action'` → GUARD per the bane shape (corrupt-only; the bless REPORT class does NOT apply)

- **Envelope check FIRST (the #1151 bless lesson, applied as the dispatch directs):**
  - The production apply lane is the picker-confirm: `useSimpleSpellHandlers.js:438` beacon
    spec → `applySpell` (:96-98) calls `applyBeaconOfHopeEffect({ name: pending.spellName,
    spell: pending.spell, ...bodyOf(pending) }, ...)` — the envelope carries the **spellbook
    row NESTED** at `action.spell`. The beacon bodyOf (`{ automation: { type:
    'beacon_of_hope', range } }`) stamps no casting_time — but the handler reads the NESTED
    row, not an envelope key.
  - `pending.spell` is the spellbook row: both enrichers cloneDeep the DISK row (#1171's F-b
    census — finalizeSpellList/remapSpellRow), and disk authors casting_time on Beacon of
    Hope in BOTH rulesets (5e `'1 action'` / 2024 `'Action'`, level 3 both — verified at
    current bytes). → **the field is present on EVERY healthy cast; the tail was corrupt-only.**
  - **The bless contrast (why REPORT does not apply):** bless's service read an UNSTAMPED
    envelope-level key (`spell.casting_time` where `spell` = the envelope; the bless spec
    never stamped it) → structurally undefined on healthy casts → load-bearing → REPORT.
    Beacon reads the nested disk row, which IS stamped → the entanglement check PASSES.
  - Second lane checked: `beaconOfHopeService.triggerBeaconOfHope` builds `action = { name,
    automation, spell, spellSlotLevel }` (the cast row — also disk-stamped) and routes to
    `handle()` (the target-selection popup lane, which the test file flags VESTIGIAL — zero
    renderer consumers); it never reaches `logBeaconOfHopeCast`. No healthy-lane exposure.
- **Verdict: GUARD per the #1151[b] bane guarded-const** — validate-first + loud
  console.error + honest absence on both log rows (cast + summary share the one const); the
  effect application is unaffected (log-only field — the bane valve: refusing the cast over a
  display field would be disproportionate). The sibling `|| 3` on spellLevel (:61) is a
  DIFFERENT family face (slot-level lineage #1072) — out of S112 scope, follow-on filed (§4 F-2).

### S113 — the encounters sibling round-latch tails ×8 → 5 gate-face guards (#1174 exact shape) + 3 stamp-face guards (bane shape, honest null)

- **Producer trace (the #1174 §1 spine, verbatim — all four resolvers)**: the SOLE producer is
  `readGatedReactionContext` (MonsterCardHelpers.js:2535 current bytes: `const currentRound =
  Number(cs?.round ?? 1);`) — every healthy face hands a FINITE number (no combat / nullish
  round → 1); a non-numeric `cs.round` → NaN (`??` does NOT catch NaN; JSON disk cannot
  persist NaN — a runtime-store hole). Dispatch verified: all four resolvers ride
  `resolveMonsterGatedReaction` → `ctx.currentRound` (MCH :2557/:2605/:2609/:2613). Corrupt-only
  on every site.
- **The 5 gate faces (fail-open danger — the round-latch skip)**: `guardianProtectionGate` :79
  + the resolver's inline round-latch :151 (the press's FIRST gate, ahead of the wearer/identity
  gates), `burstOfIngenuityGate` :87, `redirectGate` :105, `jinxGate` :103. The retired
  `|| 0` tail laundered NaN → 0 → `round > 0` FALSE → the latch gate SKIPPED (fail-open: a
  second Reaction inside the same round) and the resolver's latch stored the RAW corrupt round
  (permanent fail-open). **Fix = #1174's EXACT shape**: `Number.isFinite` leg + loud
  console.error + `{ ok: false, reason: 'round_corrupt', message: '<Label>: the combat round is
  unreadable — nothing rolled, nothing spent.' }` via each lane's PRE-EXISTING refusal transport
  (guardian: refuseProtection log-only row; burst: refuseBurst; redirect: refuseRedirect — the
  lane's transport carries its popupHtml, unchanged; jinx: refuseJinx) — every refusal precedes
  every `setRV` (CLA-361), zero writes. Finite faces (0 included — the tail was IDENTITY for 0)
  byte-unchanged. redirect/jinx gained a `round_corrupt` entry in their own refusal-message maps
  (the MCH map-owning-gate idiom); guardian/burst carry the message inline (their pre-existing
  style). Canonical census comment on guardianProtectionGate (first in the queue's file order);
  the other three files carry the family citation (no duplication).
- **The 3 stamp faces (forensic bytes — zero production readers, grep-verified)**:
  `buildBurstOfIngenuityBuff` :108 (`grantedRound`), `buildRedirectPendingStamp` :179 (`round`),
  `buildJinxPendingStamp` :178 (`round`). Reader census: the consume lanes match on identity
  fields only (redirect: attackerName/originalTarget/newTarget/by/attackName/consumed — owner
  ruling (a) 2026-10-30; jinx: jinxConsumeMatch attackerName/targetName/consumed; burst consume
  folds read effect/saveBonus) — `round`/`grantedRound` have ZERO production readers (the only
  `grantedRound` reads are the burst test's own pins). The production lane cannot reach them
  with a corrupt round ANY MORE (the lane-entry gate refuses round_corrupt, zero writes, before
  any stamp write — gate-first verified per resolver). But the tails are still pure silent
  laundering tokens (identity for every finite value; they fire ONLY on corrupt) and the burst
  builder is EXPORTED (a direct-call face exists). **Fix = the bane guarded-const applied to the
  stamp byte**: `Number.isFinite` leg + loud console.error + honest `null` instead of the
  laundered `0`; finite faces byte-identical. No refusal branch (a builder returns an object —
  the lane's refusal is the gate's, already applied); the guard is live at the input boundary
  (exported builder = public face; private builders = module face), not dead-by-construction.
- **Fixture-launder check at intake (the #1174 lesson)**: all four test files' press/call
  helpers launder ONLY undefined via destructuring defaults (`currentRound = 3` guardian/burst,
  `currentRound = 1` jinx/redirect) — every corrupt pin rides RAW calls (direct gate/builder/
  resolver invocations) or explicit non-default values ('abc' through the helpers). The redirect
  press helper gained a `currentRound = 1` param (existing pins unchanged — the default preserves
  behavior; the corrupt pins bypass the helper RAW).
- **No fabrication-blessing pins existed** (grep: every pre-existing round pin is an explicit
  finite value; no test passes a corrupt round expecting proceed). Zero pins flipped, zero
  deleted-to-pass; the full pre-existing healthy truth tables ran as byte-identity controls.

## 2. The fixes applied

### S111 — `modalSpells.js` handleMassSuggestion
`castingTime: spell.casting_time || 'Action'` → `castingTime: spell.casting_time` (bare
passthrough) + the census comment (the modal's #1171 F-c guard is the loud catch; no double
guard). The out-of-scope `slotLevel: spell.slotLevel || spell.level` line is producer-guarded
by the #1080 validate-first at :56-59 (refuses BEFORE the castingTime line) — untouched.

### S112 — `beaconOfHopeHandler.js` logBeaconOfHopeCast
`const castingTime = action.spell?.casting_time || '1 action';` → guarded const:
`const castingTime = action.spell?.casting_time; if (!castingTime) { console.error('[beaconOfHopeHandler] logBeaconOfHopeCast: cast row carries no casting_time — cast + summary log rows omit castingTime (honest absence; no fabricated "1 action"). Effect application unaffected.'); }`
+ the envelope-check census comment. Both log rows share the one const (dedup per the
code-simplicity law — the bane summary-twin precedent).

### S113 — the four encounters files (8 sites)
- `monsterGuardianProtection.js`: guardianProtectionGate + the resolver inline round-latch —
  both `|| 0` tails → the #1174 shape (gate returns `{ ok:false, reason:'round_corrupt' }`;
  the resolver inline rides `refuseProtection` directly). console.error payloads: gate
  `{ wearerName, currentRound }` (monsterName is out of the gate's param set — the caller
  passes it but the gate never destructured it; signature unchanged), resolver
  `{ monsterName, currentRound }`.
- `monsterBurstOfIngenuity.js`: burstOfIngenuityGate (guard; console.error `{ currentRound }`
  — no identity in the gate's scope, the tag names the lane) + buildBurstOfIngenuityBuff
  (stamp guard; `grantedRound: Number.isFinite(grantedRound) ? grantedRound : null` + loud
  console.error `{ monsterName, currentRound }`).
- `monsterRedirectAttack.js`: REDIRECT_REFUSAL_MESSAGES + `round_corrupt` entry; redirectGate
  (guard; console.error `{ monsterName, currentRound }`) + buildRedirectPendingStamp (stamp
  guard; `round: Number.isFinite(round) ? round : null` + loud).
- `monsterJinx.js`: JINX_REFUSAL_MESSAGES + `round_corrupt` entry; jinxGate (guard; console.error
  `{ monsterName, currentRound }`) + buildJinxPendingStamp (stamp guard; honest null + loud).

Repo-wide grep after the pass: `Number(currentRound) || 0` — ZERO code tails remain (the sole
match is #1174's comment citation in MCH). The round-latch family is fully consumed: MCH 12
(#1174) + encounters 8 (this pass).

## 3. Pin handling (strongest-form; flip, never delete-to-pass)

### S111 — `modalSpells.massSuggestion-pay-at-confirm.test.js`
- **NO fabrication-blessing pin existed at the producer**: the bare-row face (`{ name: 'Mass
  Suggestion' }`) is refused by the #1080 slot-level guard BEFORE the castingTime line
  (its test's comment said so — updated to record the S111 retire); the toStrictEqual pins ride
  REAL disk rows (which carry casting_time) → byte-identity controls, untouched.
- **ADDED** the corrupt-row producer pin: `{ ...diskRow5e, casting_time: undefined, slotLevel:
  6 }` → `payload.castingTime` toBeUndefined + the rest of the payload intact + **the producer
  stays SILENT** (`expect(errorSpy).not.toHaveBeenCalled()` — the loud guard is the modal's,
  pinned in MassSuggestionModal.pay-at-confirm.test.jsx:204-242 [#1171], the control that closes
  the chain).
- Stale comment at :244-245 ("The casting_time `|| 'Action'` tail is a DIFFERENT family —
  untouched here") updated to record the retire; kill-matrix M6 cite updated to the new pin
  (the old "t3 bare row" cite was stale — the bare row never reaches the castingTime line).

### S112 — `beaconOfHopeHandler.test.js`
- **FLIP** the minimal-action leg (was :367): old expected `castingTime: '1 action'` from a
  spell-less action `{ name, spellSlotLevel: 5 }` — satisfied ONLY by the retired tail (a
  fabrication blessing; old→new evidence in the flip comment). New: `castingTime` toBeUndefined
  + `console.error` EXACTLY once with the exact message (`carries no casting_time`) asserted
  INSIDE the try (mockRestore clears the spy ledger — see §5 pin-discipline note). The
  `spellLevel: 3` leg STAYS (the :61 `|| 3` sibling is a different family face — out of scope,
  follow-on F-2; its pinned quirk is the FIELD-READ contract, untouched).
- **Healthy byte-identity controls untouched, green**: the makeAction-fixture log pin
  (`castingTime: '1 action'`) + the override pin (`'1 bonus action'`).
- Header comment updated (the casting_time contract line).

### S113 — the four co-located test files (+20 new tests; ZERO flipped, zero deleted-to-pass)
- **guardian** (+4): gate-level `it.each([NaN, 'abc', undefined])` RAW guardianProtectionGate
  → exact round_corrupt bytes + console.error exactly once (`[MA-1463] Protection — corrupt
  combat round` + `{ wearerName, currentRound }`); resolver pin (`'abc'` explicit through the
  call helper) → refuses FIRST (zero store reads — `getRV` not called, ahead of the wearer
  gate), log-only guardian_protection_refused row with automationDetail `round_corrupt`, loud.
  `guardianProtectionGate` added to the test imports.
- **burst** (+7): gate-level it.each RAW (console.error `{ currentRound }`); resolver pin
  (`'abc'` explicit — refuses before the roller gate, zero writes, zero clocks); builder-level
  it.each RAW ×3 → `grantedRound` toBeNull + the rest of the stamp untouched + console.error
  `{ monsterName, currentRound }`.
- **redirect** (+3): resolver-level RAW it.each ×3 (redirectGate is module-PRIVATE — the pins
  ride `resolveMonsterRedirectAttackRow` directly, bypassing the press helper): the fully-valid
  card state (armed ally, live uses, pending hit) proves round_corrupt has PRECEDENCE over
  uses/identity/ally gates; the lane's pre-existing refusal transport (incl. its popupHtml)
  rides unchanged; zero writes; console.error `{ monsterName, currentRound }`. The press helper
  gained a `currentRound = 1` param (existing pins unchanged).
- **jinx** (+6): gate-level it.each RAW ×3 inside the gate-census describe (gateParams override
  — the base `currentRound: 1` is overwritten by the explicit corrupt value, no laundering);
  resolver-level RAW it.each ×3 → jinx_refused transport + **rollD20 zero-call** (the gate
  refuses before any dice) + zero writes + console.error `{ monsterName, currentRound }`.
- **Controls green unedited**: every pre-existing finite-round pin in all four files + the #1174
  MCH family (gated-reaction.test.js end-to-end resolver pin) + the full encounters directory
  sweep (114 files) + the handlePlainDamage.ma0895-jinx-negation consumer lane (the real
  resolvers under the Done-resolve seam).

**Pin-discipline note (caught mid-flight):** the S112 flip's first run failed with
`expected "error" to be called 1 times, but got 0 times` — the errorSpy assertions sat AFTER
`finally { errorSpy.mockRestore(); }`, and vitest's mockRestore clears the spy ledger (reset +
restore). The source guard was correct (castingTime undefined proved the guard path executed);
the PIN was wrong. Assertions moved inside the try. All S113 pins were written inside the try
from the start (run 1 green confirmed the guards fire).

## 4. RAW verification numbers (every run)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | S113 — the four encounters test files (the +20 corrupt-round pins + all pre-existing legs) | 4 | 115 | 0 |
| 2 | S111 — modalSpells family (pay-at-confirm + silenceSize + powerWordSpread) + the MassSuggestionModal consumer lane (pay-at-confirm/base/saveResults/save-dismissed/retire-echo — the #1171 F-c guard controls) | 8 | 57 | 0 |
| 3a | S112 — beacon family first validation (handler + service + confirm-payloads consumer) — **1 failed** (the mockRestore-ledger pin bug above; source correct) | 3 | 57 | 1 |
| 3b | S112 re-run after the pin fix | 3 | 57 | 0 |
| 4a | S113 — the FULL encounters directory sweep (all lanes) | 114 | 1250 | 0 |
| 4b | consumer + controls + canary — handlePlainDamage.ma0895-jinx-negation (real resolvers under the Done seam) + MonsterCardHelpers.gated-reaction (#1174 end-to-end control) + earlyReturns-generic canary + earlyReturns-modal (the #1471 arm table; handleMassSuggestion mocked there) | 4 | 61 | 0 |

- `npm run lint` (full, --max-warnings 0): **CLEAN — exit 0, zero warnings, zero errors.** No
  foreign transients (#1175/#1176's in-flight lanes contributed nothing to lint this pass).
- `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign** (no timers
  added).
- Full suite NOT run (orchestrator owns the checkpoint sweep; baseline sweep #154 GREEN
  4083/40,518/0).
- **Fence audit:** `git status --porcelain` + `git diff --stat` — this pass's footprint is
  EXACTLY the 12 fenced files (427 insertions / 25 deletions); the 12 files were clean on disk
  at read time (the remaining dirty entries are the orchestrator's plan files + #1175/#1176's
  in-flight lanes + #1174's landed MCH work — all read, none touched).

## 5. Follow-ons triaged per the Defect Class Charter

1. **[Class C candidate — FILED for the orchestrator, census-first] the three wizard-lane
   chooser option-details tails**: `spellMasteryHandler.js:63`, `signatureSpellsHandler.js:29`,
   `SavantHandler.js:34` — `casting_time: s.casting_time || '1 action'` inside the `optionDetails`
   builders that feed the class-feature chooser modal payloads. Surfaced by this pass's
   informational family sweep (NOT part of the named S111/S112/S113 families; outside this
   fence). Shape identical to S112; the envelope is UNVERIFIED (the `eligibleSpells`/
   `level3Spells` provenance — likely spellbook rows = disk clones → corrupt-only, but verify
   per the bless lesson before guarding). The sibling `range: s.range || ''` /
   `description: s.description || ''` mappings in the same builders are the honest-empty idiom
   (contrast — excluded). Display-fed (chooser option details) → the bane valve applies if
   corrupt-only.
2. **[Class C candidate — FILED for the orchestrator] `beaconOfHopeHandler.js:61`
   `action.spell?.level || 3`** — the log-side LEVEL twin of S112's guarded face: same function,
   same log rows, same envelope census (this record's §1 S112 envelope check applies verbatim —
   the picker envelope carries the spellbook row; disk authors level 3 → corrupt-only). The
   pinned intentional quirk ("spellSlotLevel is deliberately NOT consulted on the log side" —
   test title + header) is about WHICH FIELD is read, NOT about the `|| 3` default — guarding
   the default does not touch the field-read contract, and #1072 already adjudicated the
   payload-side `|| 3` as Class A. S112 named only :62 → filed, not fixed here. The census
   evidence is in this record; the shape is the bane guarded-const.
3. **[Informational — no dispatch] exclusions from the family sweep** (evidence recorded, not
   filed): `warMagicCantripHandler.js:292` / `warMagicSpellHandler.js:653`
   `|| 'unknown casting time'` — an honest UNKNOWN LABEL inside a refusal message (zero
   fabrication); `SpellDetailPopup.jsx:146` `|| '—'` — a display placeholder (zero fabrication);
   `postCastRiderService.js:17` / `buffToggle.js:24` / `stonecunningHandler.js:113` `|| ''` —
   the fleet's honest-empty mappings (re-confirmed per #1151/#1171); the `automationInfoBuilder/*`
   lane's `|| 'passive'` / `|| '1 reaction'` / `|| '1 bonus action'` defaults — the info-card
   synthesis lane's documented per-type defaults (the lane's purpose IS synthesizing display
   info; a separate lineage needing its own adjudication — NOT the log/buff-row fabrication
   family adjudicated in #1151/#1171/#1178).
4. **[Informational — no dispatch] the round-latch family is COMPLETE**: repo-wide grep confirms
   zero `Number(currentRound) || 0` code tails remain (MCH 12 landed #1174 + encounters 8 landed
   here). The 2024 spells.json one-row-silent casting_time observation is re-confirmed (read-only;
   S59 territory; #1176 in flight on that file — untouched).

## 6. Landed-shape compliance

- **No-fallback law (Class A)**: all 8 S113 tails + the S111 producer tail + the S112 tail are
  retired to validate-first guards or honest passthrough — zero silent value-fabricating
  fallbacks survive in any fenced file (grep-verified: `casting_time ||` and
  `Number(currentRound) || 0` zero matches in the fence).
- **No backward-compatibility branches / no dual readers / no dead code kept "just in case"**:
  the retired tails are GONE (not branched); the stamp-face guards are live input-boundary legs
  (exported-builder face + module-boundary legs), not orphan branches; the verdicts are recorded
  in the census comments at each site.
- **Class D log honesty**: the MassSuggestion cast log row now stamps the disk truth (healthy) or
  honestly omits castingTime (corrupt — the producer passthrough + the modal's loud guard); the
  Beacon of Hope cast + summary rows likewise; the round-corrupt refusals are log-only honest
  rows (automationDetail `round_corrupt`) with zero writes — never a fabricated claim, never a
  laundered round.
- **Reused the landed idioms**: #1171 F-1's producer-bare-passthrough sequencing (S111), the
  #1151[b]/#1156 bane guarded-const (S111 census shape + S112 + the S113 stamp faces), the
  #1174 S107 round_corrupt guard shape verbatim (S113 gate faces, incl. the refusal-message-map
  idiom), the #1174 fixture-launder RAW-call discipline (all corrupt pins), the #1151 bless
  envelope-first census valve (S112), the #1174 canonical-comment + family-citation comment
  discipline (S113).
- Zero game-state timers; zero campaign-data touches; git read-only throughout; the full suite
  NOT run (orchestrator owns the checkpoint sweep).