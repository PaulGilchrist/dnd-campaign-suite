# fixpass #1142 — S80: typeless-record tails retired per the standing no-fallback law (+ the #1138-folded Class A faces)

**Queue line:** `.opencode/plans/test-maintain-bugs.md:90` (S80). Governance: the owner's #11 DATA-FIX
RULING (gated.md FINAL RULINGS, 2026-12-22) + the standing no-fallback law (charter Class A) + the
owner's recorded lean on the two code tails ("'unknown' → the #658-shape honest absence [pass-through];
'untyped' → honest-absence claims + the resistance-meaningfulness verification + the flip per the
grounding"). EXCLUSION honored: `infernalWoundService.js:27-28` Bearded Devil typelessness
PINNED-INTENTIONAL — NOT touched.

---

## 1. Verify-first re-derivation of every cite (current bytes)

| Cite (dispatch) | Current bytes | Status |
|---|---|---|
| reactionBonusHandler.js ~:163 `[lastAttack.damageType \|\| 'unknown']` | :163 (pre-edit) in `applyNewHitDamage` | CONFIRMED verbatim |
| superiorHunterDefenseHandler.js ~:69 `\|\| 'untyped'` | :69 in `resolveResistedDamage` | CONFIRMED verbatim |
| superiorHunterDefenseHandler heal-log claim ~:101 | :101 `note:` in `logHunterDefenseHeal` | CONFIRMED |
| #658 canon `buildSaveLastAttackEntry` ~:658-705 | handleNpcSaveDamage.js:658-706; the canon line :693 `damageTypes: [damageType].filter(Boolean)` ("honest, never [null]") | CONFIRMED |
| MonsterCardHelpers.js:814 `\|\| 'Bludgeoning'` | :814 in `parseGrappleOngoingDamage` (double tail: `String(rider.damage_type \|\| 'Bludgeoning').trim() \|\| 'Bludgeoning'`) | CONFIRMED |
| MonsterCardHelpers.js:1701 `\|\| 'Fire'` | :1701 in `hellishRebukeSpec` (same line also carries `saveType \|\| 'DEX'` + `dcSuccess \|\| 'half'` + `rangeFt ?? 60` — out of S80's named scope) | CONFIRMED |
| MonsterCardHelpers.js:1754 `\|\| 'Psychic'` | :1754 in `mindCorrosionSpec` | CONFIRMED |
| roarService.js:91/:107/:164 `?? 'Thunder'` | :91 `authoredStageMech`, :107 `defaultStageMech`, :164 `buildRoarStageAction` stamp | CONFIRMED ×3 |
| pin superiorHunterDefenseHandler.test.js:203-222 | :203-227 "defaults to untyped when attackEvent has no damageType" | CONFIRMED |
| 'untyped' display token handleAoeDamage.js:97 | :97 `${damageType \|\| 'untyped'}` in `buildAoeSummaryHtml` — DISPLAY ONLY (the record stamps null at :114/:117 and `filter(Boolean)` [] at :130) | CONFIRMED display-only |
| EXCLUSION infernalWoundService.js:27-28 | :27-28 pinned comment intact | UNTOUCHED ✓ |

**Family census (new discovery, beyond the named faces):** the `|| 'unknown'` engine tail exists in
THREE places — portentHandler.js:249, autoRerollHandler.js:29 (+ :40 log row), reactionBonusHandler.js:163.
Only the last is in this dispatch's fence; the twins are Class C follow-ons (§7).

## 2. Engine facts re-derived (the decision drivers — all at current bytes)

1. **`applyDamageToTarget` THROWS on an empty `damageTypes` array** — applyDamage.js:1562
   (`!Array.isArray` throw) → :1564 `computeDamageAfterResistancesWithDetails` → :82
   (`damageTypes.length === 0` throw). **The owner lean's literal mechanism (`filter(Boolean)` →
   `[]` passed as the apply argument) is mechanically impossible through this seam — it would crash
   the typeless reversal, violating the lean's own acceptance criteria ("the damage applies",
   "mechanically identical to today").**
2. **A bare single-entry array `[undefined]` is engine-tolerated** — classifyDamageTypeDetails
   applyDamage.js:66 `if (!dt) continue` → no resistance/immunity match → FULL damage. This is the
   AOE lane's proven typeless-apply shape (#661: handleAoeDamage.js:48 passes bare `[damageType]`).
   Mechanically identical to the fabricated 'unknown' (nothing in the 13-type vocabulary, and no
   creature, carries 'unknown' as a resistance).
3. **The record stamp derives from the apply argument** — stampLastAttack :1433-1437 →
   buildLastAttackUpdate :218 stamps `damageTypes` VERBATIM; `[undefined]` persists as `[null]` on
   the wire. #658 forbids `[null]` ("honest, never [null]") — and it is load-bearing: the Thought
   Shield reader crashes on it (reactionDamageHandler.js:1309 `d.toLowerCase()` — `?.` guards the
   array, not the entries).
4. **The fleet's answer to apply-arg≠record is the #661 overwrite** — the AOE lane applies bare and
   overwrites the record with `damageTypes: [damageType].filter(Boolean)` (handleAoeDamage.js:130,
   pinned by useLoggedDiceRollDamage.aoe-overlay.test.js:365). Face [a] lands that shape.
5. **Resistance matching is type-entry-driven** — computeDamageAfterResistancesWithDetails iterates
   the DAMAGE's types against the creature's resistances (lowercased both sides, :65-77). Typeless
   damage never resolves through it ([] throws; [undefined] skips; the direct-HP-write shape —
   infernal wound/zone/constrict — bypasses resistance computation entirely).

## 3. Face [b] resistance-meaningfulness verdict: **DEAD** (census evidence)

The dispatch's mandatory verification — "does typeless damage resolve against an 'untyped'
resistance ANYWHERE in the engine?":

- **Zero 'untyped' resistances in data:** `grep -c '"untyped"'` over `public/data/monsters.json` +
  `public/data/resistances-immunities.json` → 0/0. The authoring vocabulary is the canonical 13
  types (#1138 §1: damageUtils.js DAMAGE_TYPES + resistances-immunities.json agree). 'unknown' → 0/0 too.
- **The handler was 'untyped's ONLY resistanceTypes writer:** the app-wide 'untyped' census (49
  src hits) shows the sole data-write is superiorHunterDefenseHandler.js:69 → :231
  `resistanceTypes: [damageType.toLowerCase()]`; handleAoeDamage.js:97 is display HTML only (its
  record stamps null/[]); every other hit is a comment/test about OTHER lanes.
- **Typeless damage never resolves through resistance matching** (engine fact §2.5 above) — so the
  `resistanceTypes: ['untyped']` buff could NEVER halve anything: no damage lane ever stamps
  'untyped' as a type entry, and the typeless damage that motivated the tail bypasses the matcher.
- **Verdict: DEAD — 'untyped' is a display-only precedent, exactly as the dispatch expected.**
  FLIP authorized: no meaningless 'resistance to untyped' writes.

## 4. Per-face decisions

### [a] reactionBonusHandler.js applyNewHitDamage — LANDED (mechanism deviation reported, §6)

`[lastAttack.damageType || 'unknown']` → **bare `[lastAttack.damageType]`** (the AOE #661
fleet precedent for typeless-capable applies) + a typeless-only honest record restoration
(`restoreTypelessReversalStamp`: read-back + `{ ...record, damageTypes: [] }` overwrite — the #661
AOE-summary overwrite shape; loud console.error if the read-back is ever missing). Typed faces:
ZERO extra calls — byte-identical. Typeless faces: damage applies at full (engine skips the absent
entry — mechanically identical to 'unknown'), the record ends honest `[]` (never `[null]`, never
`['unknown']`), the "Rolled N damage" claim unchanged. Shared-lane note: boonOfFateHandler reuses
`applyD20Modifier` — the fix flows to Improve Fate; its test lane ran green unchanged.

### [b] superiorHunterDefenseHandler.js — LANDED (flip per the DEAD verdict)

- `resolveResistedDamage`: `|| 'untyped'` → `|| null` (#658's `|| null` honest-absence canon).
- **2024 type gate (pre-spend):** `is2024 && !damageType` → loud console.error (post-#1138 this is
  a corrupt/runtime-typeless data hole on a lane whose rows author types) + `refusalPopup`
  (W13=A row, reason `no_damage_type`, "Nothing spent." TRUE — pre-spend) — the meaningless
  `resistanceTypes: ['untyped']` write is GONE; the Reaction is not charged ("refusals do not
  charge", ledger #21 Design I). The pure resolution hoists above `markOncePerTurn` so the gate
  sits before the spend (zero behavior change from the hoist itself).
- **5e halving leg is TYPE-BLIND — proceeds** on a typeless record (the halve needs no type);
  all four claim surfaces render through one `damageTypeWord` helper: "8 fire damage" typed
  (byte-identical) / "8 damage" typeless (no type word — the heal-log note is the Class D face:
  same row class → same claims). buildResistancePopup + applyResistanceEffect's log stay typed-only
  (the gate makes them unreachable typeless).

### [c] #1138 folded-ins — disk census per face → ALL corrupt-only → guarded per the landed idiom

| Face | Disk census (public/data/monsters.json) | Decision |
|---|---|---|
| MonsterCardHelpers:814 `\|\| 'Bludgeoning'` | 2 grapple_ongoing_damage rows (Apep/Ladon Constrict) — BOTH author `damage_type: "Bludgeoning"` → corrupt-only | **Rider disarms to null + loud console.error** (the file's invalid-rider idiom; sibling parseSaveDamageFields :976 rides honest null). The tail was a MASKER of the landed consumer guard (constrictGrappleService.js:152-156, #1055 "a fabricated damage type is forbidden") — the #1107[d] doctrine: honest absence at the producer so the guard becomes the honest face. The grapple CONDITION still arms from its own hit_conditions field. Null-typed rider would crash the MA-0010 refusal-log leg (handlePlainDamage.js:987 `.damageType.toLowerCase()` — out of fence), so disarm-not-null-field is also the safe shape. |
| MonsterCardHelpers:1701 `\|\| 'Fire'` | Both Hellish Rebuke rows (Azer Pyromancer / Fiend Cultist) author `damageType: "Fire"` → corrupt-only | **Validate-first refuse leg** `{ reason: 'damageType', message: '...nothing rolled, nothing spent.' }` joining the function's own dc/formula legs; the caller refuses loud + pre-spend (:2896-2900). |
| MonsterCardHelpers:1754 `\|\| 'Psychic'` | Psychic Gray Ooze Mind Corrosion authors `damageType: "Psychic"` → corrupt-only | Same validate-first refuse leg (caller :2995-2999). |
| roarService:91 `authoredStageMech` | Sphinx of Valor stage-3 dict authors Thunder; stages 1-2 dicts carry no dice (the :164 damageDice gate discards any type — the old 'Thunder' there was dead output) → corrupt-only | `?? null` — honest absence; the builder gate owns the loud face. |
| roarService:107 `defaultStageMech` | Androsphinx row authors row-level Thunder → corrupt-only | `?? null`. |
| roarService:164 builder stamp | Third layer — unreachable-when-typed (both mechs guarantee a string when dice present) → dead/corrupt-only | **Loud guard at the final seam:** damage-bearing stage with no authored type → honest null + console.error (the save lane's prose extractor derives the type from the stage's own book text — #1138 census §2). Damageless stages: silent null (byte-identical). |

## 5. Pins — flips with old→new evidence (strongest-form; none deleted-to-pass)

1. **superiorHunterDefenseHandler.test.js:203-227 FLIPPED** — old: `it('defaults to untyped when
   attackEvent has no damageType')` pinning `description toContain('untyped')` +
   `resistanceTypes: ['untyped']` buff write (the fabrication blessing). New:
   `'2024 typeless record: refuses BEFORE the spend'` — `setRuntimeObject not.toHaveBeenCalled`
   (the meaningless write gone) + `setRuntimeValue not.toHaveBeenCalled` (latch unstamped —
   refusals do not charge) + copy contains 'no damage type' and NOT 'untyped' + W13=A row
   (`reason: 'no_damage_type'`, "Nothing spent.") + console.error fired. Plus a NEW 5e typeless
   pin (halve proceeds; "halved the attack's damage"; heal note "from 5 damage halved"; no
   'untyped' anywhere).
2. **MonsterCardHelpers.grapple-ongoing-damage.test.js:18-25 FLIPPED** — old: dice-without-type and
   whitespace-type legs both `.toEqual({ dice: '4d8', damageType: 'Bludgeoning' })` (double
   fabrication blessing). New: both `.toBeNull()` + exact console.error call counts (1 then 2).
   The typed leg + the Apep disk-row clause thread (:37-42) + the rider-only clause (:51-56) stay
   byte-identical.
3. **MonsterCardHelpers.hellish-rebuke.test.js:109-116 LEG ADDED** — `damageType: undefined` row →
   `{ reason: 'damageType' }` (the healthy disk read stays byte-identical — the row authors Fire).
4. **MonsterCardHelpers.ma1354-mind-corrosion.test.js:95-103 LEG ADDED** — formula-present-but-
   typeless row → `{ reason: 'damageType' }` (healthy toEqual pin unchanged).
5. **roarService.test.js + roarService.ma1502 NEW corrupt-face pins** — NO existing pin blessed the
   `?? 'Thunder'` fallback (both lanes pin real disk rows, which author Thunder → the healthy pins
   are byte-identical controls). New strongest-form pins: corrupt row/stage-dict (Thunder removed)
   → damage stage stamps `damage_type_primary: null` + loud error containing 'NO authored
   damage_type_primary'; damageless stages silent null.
6. **reactionBonusHandler.test.js NEW typeless pin** — the file had NO 'unknown' pin (the
   `['unknown']` blessing pin lives at autoRerollHandler.damagePaths.test.js:364-397 — the TWIN
   handler's own lane, outside this fence; §7). New pin: typeless miss→hit → apply called with
   `[undefined]` (mutant note: revert to the fabricated array → reddens), record restored to
   `damageTypes: []`, "Rolled 10 damage" claim intact.

## 6. Mechanism-deviation report (face [a]) — for the orchestrator's record

The recorded lean's mechanism ("`filter(Boolean)` → the empty list") is **not passable through
`applyDamageToTarget`**: the engine throws on an empty `damageTypes` (applyDamage.js:82 — re-derived
at current bytes, §2.1), which would crash the typeless reversal — violating the lean's own stated
acceptance criteria ("the damage applies … mechanically identical to today"). The landed shape
honors every OUTCOME criterion (pass-through ✓, mechanical identity ✓, zero fabrication in claims ✓,
#658 idiom ✓) via the fleet's own typeless-apply precedent (AOE #661: bare array at the apply —
engine-tolerated, §2.2 — + honest `[]` record restoration, §2.4). The literal `[]` apply is
documented in the code comment at the seam so the next maintainer does not "simplify" it back.
Not an owner gate: no semantics ambiguity, no behavior change on any typed face, the outcome ruling
is fully implemented.

## 7. Byte-identity controls (healthy-lane tests run UNCHANGED — all green) + RAW numbers

**RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence):**

| # | Run | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | reactionBonus family (handler.test + inspiringMovement + unbreakableMajesty + boonOfFate) + superiorHunterDefenseHandler.test | 5 | 161 | 0 |
| 2 | MonsterCardHelpers targeted (grapple-ongoing-damage + hellish-rebuke + ma1354-mind-corrosion) + monsterHitConditions.ma1939-ladon-constrict + handlePlainDamage.constrict-grapple + constrictGrappleService | 6 | 38 | 0 |
| 3 | roarService.test + roarService.ma1502 + handleNpcSaveDamage.test + **earlyReturns-generic.test.js (canary)** | 4 | 37 | 0 |
| 4 | **MonsterCardHelpers FULL co-located family** (the monster-card lane) | 70 | 386 | 0 |
| 5 | handleNpcSaveDamage family (11) + saveProcessing.ma1673-vrock + vrock-spores-dc-success + reactionDamageHandler family (3) + damageRollback.test | 17 | 281 | 0 |
| 6 | Out-of-fence twin controls: autoRerollHandler.damagePaths (its `['unknown']` pin — untouched) + portentHandler.test + char-sheet/modals/shared (whole dir) | 150 | 825 | 0 |
| 7 | staged-roar modal lanes (MonsterCardModal.staged-roar + ma1502-staged-roar — the roarService consumers) | 2 | 8 | 0 |
| 8 | reactionBonusHandler.test.js alone (post-lint-refactor re-run) | 1 | 71 | 0 |
| 9 | Batch-1 re-run post-refactor (run 1 set) | 5 | 161 | 0 |

**Byte-identity highlights:** the typed miss→hit commit census (set→roll→damage→spend→log order,
frozen timestamps) unchanged green; all SHD typed pins (2024 fire/acid/slashing/necrotic/cold +
5e halve faces) unchanged green; the Apep/Ladon disk-row grapple threads green; the HR/MC healthy
spec reads green; the roar canonical stage bytes + 4-click escalation + loud/silent split green;
the typeless-record consumers (handleNpcSaveDamage family, vrock lanes, reactionDamageHandler
readers, damageRollback) green; the out-of-fence twins' own pins green (no fence leakage).

**Lint:** `npm run lint` (full, --max-warnings 0) — first pass: 1 warning (max-depth 5 at the
face-[a] restoration nesting) → extracted `restoreTypelessReversalStamp` (the file's own
complexity-ratchet idiom) → **CLEAN (zero warnings)**. Re-ran runs 8-9 green after the refactor.

## 8. Follow-ons triaged per the Defect Class Charter

| Discovery | Triage |
|---|---|
| portentHandler.js:249 `[context?.damageType \|\| 'unknown']` + autoRerollHandler.js:29/:40 `[attackEvent.damageType \|\| 'unknown']` (apply arg + damage log row) — the IDENTICAL engine-face family, outside this fence | **Class C auto-dispatch** (family extension — this pass's evidence package is the proven shape: bare-array apply + honest [] restoration + the engine's []-throw + the [null] Thought Shield crash). The autoRerollHandler.damagePaths.test.js:364-397 pin ("floors a missing damageType at 'unknown'") is a fabrication blessing → flips with that dispatch; portentHandler.test.js has NO 'unknown' pin (grep-verified). |
| attackRiderHandler.js:63 `lastAttack.damageType \|\| 'unknown'` — the Hamstring refusal-description copy ("Your last attack dealt unknown damage") | **Class A auto-dispatch** (fabricated type word in player-facing refusal copy; same family, display-copy face). |
| hellishRebukeSpec:1701 sibling tails `saveType \|\| 'DEX'` + `dcSuccess \|\| 'half'` (both disk rows author both → corrupt-only; the damage-type face is retired, the value siblings remain) | **Class A auto-dispatch** (bounded; same validate-first spec-leg shape as the landed damageType leg). |
| hellishRebukeSpec:1701 `rangeFt: rangeToFeet(auto.range ?? action?.range) ?? 60` — **LOAD-BEARING**: neither healthy disk row authors auto.range (census: both `range=undefined`) — guarding it would break the healthy Hellish Rebuke lane | **Reported — do not force** (entanglement per the dispatch's valve). |
| saveProcessing.js:1751+1760 (MA-0427 secondary leg): loud console.error "applying typeless" then passes `filter(Boolean)` → `[]` to applyDamageToTarget → the engine THROWS (§2.1) — the claim is followed by a crash, not a typeless apply; corrupt-only (disk rows author damage_type_secondary) | **Class A auto-dispatch candidate** (honest refusal shape needed — console-only refusal, zero writes; out of this fence). |
| MonsterCardHelpers:373 `String(action.wound_bleed_die \|\| '1d10')` (offer-label seam; #1138 observation) | Not an S80 named face — #1138 carry-over; the infernal-wound grant/tick legs already carry #1057 guards. Logged, no new triage. |
| infernalWoundService.js:27-28 Bearded Devil typelessness | **EXCLUSION honored** — pinned-intentional, untouched. |

## 9. Bottom line

- **Faces landed: 3/3** ([a] pass-through honest absence; [b] DEAD-verdict flip + honest-absence
  claims + pre-spend 2024 type gate; [c] all four folded-in tails guarded — every disk census
  corrupt-only, zero load-bearing forces).
- **Tails retired: 9 fabrication sites** (reactionBonus ×1, SHD ×1 + 4 claim surfaces, MonsterCardHelpers ×3,
  roarService ×3) — zero fabricated 'unknown'/'untyped'/'Bludgeoning'/'Fire'/'Psychic'/'Thunder'
  writes remain on these lanes; typed faces byte-identical end-to-end.
- **Pins: 2 flipped strongest-form + 2 legs added + 3 new corrupt-face pins + 1 new typeless pin —
  zero deleted-to-pass.**
- **RAW: 9 scoped runs, 260 files / 1,968 tests / 0 failed · lint clean · canary green ·
  no fences crossed · campaign data untouched.**
