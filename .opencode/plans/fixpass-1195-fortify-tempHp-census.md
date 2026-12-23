# fixpass #1195 — S166: `parseAnimalSpiritVariants` fortify tempHp `|| 20` census (#1184 face 11)

LEAF EXECUTOR record, 2026-12-23. Queue source: `.opencode/plans/test-maintain-bugs.md`
(S166 — #1184 §7.3's filing, Class A census-first: "a regex-capture face needing its own
disk census before the verdict (corrupt-only → guard; load-bearing → keep-with-evidence
report)"). Template: #1184[S114]'s landed producer-trace-per-face pattern + #1190[S165]'s
landed validate-first leg shape (the `[MA-0367]` guards in `parseInfernalWoundClause`).
Governance: charter Class A (B5-13 no-fallback law) + the Death Ward lesson (#1184: "a
book-true literal is still a fabrication") + the #1170 fixture-launder discipline.

## 0. Fences honored

TOUCHED (exactly): `src/components/encounter/MonsterCardHelpers.js` +
`src/components/encounter/MonsterCardHelpers.animal-spirit.test.js` + this plan file.
NOT touched: the in-flight lanes dirty in `git status` — #1191's anchor-shape producers
(holyAuraHandler / auraOfPurityHandler), #1194's (spellMasteryHandler /
signatureSpellsHandler / SavantHandler), #1188's (spellGates.js, 2024/spells.json,
useSpellMetamagicFlow tests), #1189's (clearExpirationEffects / ConditionEffectBadges),
#1182/#1183's (faithfulHound / beaconOfHope / class-wizard) — all read, not touched;
`saveProcessing.js` + `saveProcessing.animal-spirit.test.js` + `conditionEffects.animal-
spirit.test.js` + `MonsterCardModal.jsx` (consumer lane, out of the MCH fence — ran as
CONTROLS unedited); public/data/** (READ-ONLY census source); public/campaigns/** (never
— census confirmed zero producers there, §1). MonsterCardHelpers.js's uncommitted diff
carries #1184/#1190's landed edits — read at CURRENT bytes, NOT attributed, NOT reverted.
Git read-only; the full suite NOT run (orchestrator owns the checkpoint sweep).

## 1. Census (verify-first at current bytes — content-grep, never memory)

- **The tail exists**: `parseAnimalSpiritVariants` at MonsterCardHelpers.js:296-313
  (pre-fix range); the named tail at :308
  `{ key: 'fortify', label: 'Fortify', form: 'Forager', tempHp: Number(thpMatch?.[1]) || 20 }`.
  #1184's :308 cite was exact at current bytes.
- **Rows reaching the parser**: repo-wide grep — the ONLY production caller is
  MonsterCardModal.jsx:691 (`tryOpenAnimalSpiritChooser`, on `stageAction`); the other
  callers are the 3 co-located MCH test files. NOT class features — the producer is a
  monsters.json action row.
- **Disk producer census** (deep-walk script over EVERY `save_effect` string in the whole
  bestiary, READ-ONLY): exactly **ONE** `save_effect` carries ANY trio header —
  `monsters[34].actions[3]` = **Animal Lord / "Animal Spirit"** (monsters.json:5264-5272;
  `save_effect` at :5271). It carries the FULL trio AND authors the THP phrase:
  "Fortify (Forager Only) - The animal lord **gains 20 Temporary Hit Points**" →
  `/gains\s+(\d+)\s+temporary hit points/i` captures `'20'` → the tail NEVER fires on the
  sole healthy producer. **Full-trio rows MISSING the phrase: 0.** Grep corroboration:
  "Forager Only" / "Pesky Swarm" / "Marked as Prey" hit ONLY monsters.json (:5266
  description, :5271 save_effect, :5307 combat-strategy prose — the parser reads only
  `action.save_effect`, so the strategy prose is byte-inert); ZERO hits in
  public/data/2024/** and ZERO hits in public/campaigns/** (no runtime producer can reach
  the corrupt faces — the guard is row-corruption defense only). The co-located test
  header's claim ("the ONLY trio on disk") re-proved by script here.
- **Consumer trace** (the value reaches GAME STATE): parser → MonsterCardModal.jsx:647
  (chooser pick threads `animalSpiritFortifyHp: variant?.tempHp ?? null`) →
  buildAbilitySaveRollContext (:2322-2323) → save context → saveProcessing.js:388 →
  `applyAnimalSpiritVariantGrant` (:1310) fortify branch (:1314-1330):
  `const amount = Number(context.animalSpiritFortifyHp) || 20;` → `setTempHp(attackerName,
  amount, campaignName)` (runtime store = game state, replace-if-larger) + the dedicated
  `temp_hp` log row (owner ruling 2026-12-20 W-LOGFAMILY #7). NOTE: the consumer carries
  its OWN `|| 20` tail — out of this fence, filed as §7.1 follow-on.
- **Regex shapes** (the #1184 face-1 nuance, resolved): `(\d+)` requires ≥1 digit → the
  capture can NEVER be an empty string, and can NEVER carry a minus sign (negatives
  unreachable — unlike the disk-key faces of #1184/#1190, no negative-face observation
  class exists here). The tail's firing set is EXACTLY: (a) `thpMatch === null` (trio
  headers present, no "gains N temporary hit points" phrase — numberless wording or a
  rephrased verb) → `Number(undefined)` = NaN → `NaN || 20` = 20 — FIRES; (b) capture
  `'0'`/`'00'` → `0 || 20` = 20 — FIRES. Huge digit strings → Infinity → truthy → the tail
  never fired on them (out of family; the guard's `!Number.isFinite` leg refuses them
  anyway, consistent with #1190's recorded set — unreachable from realistic wording).
  **NOT a provable no-op** (the contrast with #1184 face 1's exhaustion `|| 1`, which
  `Math.max` dominated): the NaN path fabricates 20 on every phrase-missing row.

## 2. VERDICT + evidence — CORRUPT-ONLY → GUARD

| Face (census line @ current bytes) | Tail | Producer | VERDICT | Evidence |
|---|---|---|---|---|
| `parseAnimalSpiritVariants` fortify tempHp (:308 → guard now :318-323) | `\|\| 20` | regex capture of the row's OWN authored phrase — the SOLE trio row (Animal Lord/Animal Spirit, monsters.json:5271) authors "gains 20 Temporary Hit Points" | **GUARD** | Corrupt-only. Deep-walk census: 1/1 trio rows author the phrase; the tail fires only on a trio-header row WITHOUT it — a shape no authoring path produces (a rephrased row never authored the value). The fabricated 20 rides `setTempHp` game state + the `temp_hp` log row. 20 IS the feature-defined book value (the :286-291 header cites "Fortify (Forager Only) — 20 Temporary Hit Points"; the disk row authors it) — but the tail is NOT load-bearing: no healthy row depends on it, and a book-true literal laundered silently is still a fabrication (Death Ward lesson; #1190 guarded the book-true DC 12 / 1d10 / 1-minute under identical sole-producer census conditions). The queue's own framing resolves it: "corrupt-only → guard; load-bearing → keep" — the census question (#1184 §7.3: "does every Fortify-variant row author the phrase?") answered YES → guard. |

Why not RULES-DEFINED/keep: the keep branch requires the tail to be LOAD-BEARING (healthy
rows depend on the fabricated value as the honest carrier of a book value). The census
disproves that — the sole producer's 20 rides the regex CAPTURE, byte-identically; the tail
is a silent fallback whose only reachable faces are rows that never authored the value.
Under B5-13 a row carrying the trio headers but not the THP phrase is a data error to be
refused loudly, not papered over with a guessed grant (if the regex were ever too narrow
for legitimate prose, the fix is the regex/data lane — not a silent `|| 20`).
Why not PINNED-INTENTIONAL: the one pin that blessed the tail (animal-spirit.test.js
:60-73, fiction trio "gains Temporary Hit Points" → `tempHp: 20`) is the fabrication-
blessing class #1184 retired for infernal-wound ("keys omitted → authored defaults"); its
own header admitted the face was "unreachable from disk". Flipped, not kept (§5).

## 3. The fix (face-2/#1190's landed shape — validate-first + loud console.error + honest refusal + zero writes)

1. **Guard leg** (MonsterCardHelpers.js:318-323): `const tempHp = thpMatch ? Number(thpMatch[1]) : NaN;`
   → `if (!Number.isFinite(tempHp) || tempHp === 0)` → loud `[MA-0275]` console.error
   (the parser's own MA-lineage tag) carrying the raw `save_effect` as payload →
   `return null`. Guard set = EXACTLY the laundering set of `Number(x) || 20` (missing
   phrase → NaN; '0'/'00' capture → 0), mirroring #1190's medicineDc/expiresMinutes legs
   verbatim. The regex makes empty/negative captures unreachable (§1).
2. **Refusal transport**: null = the parser's PRE-EXISTING refusal transport —
   MonsterCardModal.jsx:692 `if (!spiritVariants) return false` → the chooser does not
   arm (the same honest inertness header-less rows get today). Zero writes precede the
   guard (the guard sits before the return object; nothing is stamped).
3. **The tail DELETED, not left dead** (#1184's parry discipline): the variant stamp is
   the shorthand `{ key: 'fortify', label: 'Fortify', form: 'Forager', tempHp }` (mirrors
   #1190's `medicineDc` shorthand).
4. **Guard order**: the header gate keeps precedence (rows missing any trio header refuse
   silently at :304, byte-identical to before — the byte-inert it.each pins are untouched
   controls); the THP guard is strictly additive after it.
5. **No validator-helper extraction needed**: complexity well under the warn@15 ceiling
   (#1190's function sat at 8 with two guards; this adds one inline leg). eslint confirmed
   zero warnings (§6).
6. **Comment hygiene**: the function header gained one clause (a trio row without the THP
   phrase also refuses — #1195); the inline block carries the census result, the guard-set
   rationale, and the transport, with #1195/S166 attribution. The test header's stale
   "defaults fire" claim rewritten to the landed record (§5).

## 4. Healthy faces byte-identical (verified, not assumed)

The disk row (capture '20' → truthy → passes the guard unchanged → exact same return
object as pre-fix) — pinned by the unedited truth-table test (:34-44) AND the
ma0875 cross-lane control (:49 `toBeTruthy`) AND the save-variant-chooser control
(:65-67). The distinct-value fiction (35 THP / 60 ft, :56-63) passes through unchanged —
unedited control. The rangeFt leg was already an honest `? :` null transport (no tail) —
untouched; re-pinned healthy (§5).

## 5. Pins (1 flipped, 4 added — strongest form; ZERO deleted-to-pass)

Per #1184/#1190's pattern: `it.each` over the corrupt shapes asserting `toBeNull` +
console.error EXACTLY once with the EXACT tag string + the raw `save_effect` payload.
Direct RAW calls with explicit corrupt wording — no helper default launders the face
before the guard sees it (S49/#1166[a] discipline).

| File | Added | Flipped |
|---|---|---|
| MonsterCardHelpers.animal-spirit.test.js | 4 — corrupt fortify tempHp it.each ×3 (no number at all / rephrased verb "receives" / zero capture — the COMPLETE laundering set of `Number(x) \|\| 20`) + the healthy no-range pin (rangeFt honest null + Fortify 20 from wording — preserves the old combined pin's legitimate rangeFt coverage, which the guard must not disturb) | **1** — the "defaults Fortify to 20 THP and rangeFt to null when the wording carries neither number (fiction trio)" expect was the fabrication blessing: its no-number half became the refusal it.each, its no-range half re-pinned healthy (§5 above); the header comment's "defaults fire" claim rewritten |

Controls green UNEDITED: the disk-row truth table (exact output range 120 + Fortify 20),
the byte-inert it.each ×5 (header gate keeps precedence — those rows refuse before the THP
guard, silently, as before), the distinct-value fiction (35/60), the ma0875 cross-lane
truth table + whole-database census (:63-71 — `parseTempHpGrantClause` lane, unaffected),
the save-variant-chooser disk lock + Animal-Spirit chooser-inertness (:64-69), and all 8
consumer-lane tests (saveProcessing.animal-spirit ×4 — the fortify pin rides context
directly, parser-independent, and still asserts tempHp 20 via the CONSUMER's own tail —
the §7.1 follow-on; conditionEffects.animal-spirit ×4).

Fixture-launder check: every corrupt pin rides a DIRECT RAW call with explicit corrupt
wording; the valid siblings (the other two headers + description) are present so the THP
leg is the SOLE refuser under test (#1190 §5 discipline).

## 6. Verification (scoped ONLY — the orchestrator owns the checkpoint sweep)

### 6a. RAW vitest numbers

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | the affected parser file + the 4 consumer/cross-lane controls | 5 | 28 | 0 |

Per-file (run 1): MonsterCardHelpers.animal-spirit **11** (was 8 at #1184 intake → net +3:
−1 flipped pin, +3 it.each rows, +1 healthy no-range pin) · ma0875-thp-clause 5 (control) ·
save-variant-chooser 4 (control) · saveProcessing.animal-spirit 4 (control) ·
conditionEffects.animal-spirit 4 (control). Duration 891ms.

- **eslint (both touched files, `--max-warnings 0`): exit 0 — zero warnings, zero errors**
  (no complexity warning: the inline leg sits well under the 15 ceiling).
- **no-timers guard: OK — 53 timer sites, all benign UI categories** (no timers added).
- git status attribution: my footprint = MonsterCardHelpers.js +
  MonsterCardHelpers.animal-spirit.test.js + this plan file. All other dirty entries are
  the orchestrator's + the in-flight lanes listed §0 — read, not touched.

### 6b. Mutant sensitivity (reasoned — pins are strongest-form)

Restore `|| 20` → the corrupt rows ARM (chooser opens, the GM can pick Fortify, the grant
stamps a fabricated 20) → every assertion in the it.each reddens (toBeNull + console.error
count + exact tag string + exact payload). The zero-capture row reddens a truthiness-guard
regression in the other direction too (a `if (!thpMatch)`-only guard would let '0' through
→ tempHp 0 stamps → the refusal expectation reddens). The healthy no-range pin reddens any
over-broad guard that refuses phrase-carrying rows. Prior live evidence of this family's
mutant sensitivity: #1174's S106 first-attempt failure + #1168's Death Ward lesson.

## 7. Follow-ons (report, don't touch) — triaged per the Defect Class Charter

1. **[Class C family-extension candidate — FILED for the orchestrator] the CONSUMER's own
   `|| 20` tail**: `saveProcessing.js:1315`
   `const amount = Number(context.animalSpiritFortifyHp) || 20;` → `setTempHp`. Same `|| 20`
   laundering, same feature family, one hop downstream of the guarded parser face. Post-
   #1195 the healthy chooser ALWAYS threads a validated finite non-zero `variant.tempHp`
   (MonsterCardModal.jsx:647), so the consumer tail fires only on (a) non-chooser callers
   that omit the field — the fixture-launder face: `saveProcessing.animal-spirit.test.js`
   `spiritContext` (:82-91) omits `animalSpiritFortifyHp`, so its fortify pin (:116-136)
   passes `undefined → 20` THROUGH THE TAIL (same class as #1184's portent `cs(round = 1)`
   helper-launder note), or (b) corrupt 0/non-finite. The proven shape (#1190's validate-
   first leg: finite + non-zero → refuse the grant + loud console.error + zero writes; the
   lane's refusal transport is the `:388` `if (context?.animalSpiritVariant)` gate — a
   refused grant must skip the `setTempHp` + `temp_hp` row) applies directly to identical
   instances; the accompanying fixture must pass `animalSpiritFortifyHp: 20` explicitly.
   OUT of this dispatch's fence (saveProcessing.js + its test are not MCH files) → filed,
   not scope-crept. Natural unit-consolidation: parser leg (#1195, DONE) + consumer leg in
   one dispatch, mirroring #1184 §7.2 → #1190's consolidation.
2. **[Informational — no dispatch] the Infinity face**: an absurd digit string (~309+
   digits) captures → `Number` → Infinity → the guard's `!Number.isFinite` leg refuses it
   (the tail never fired on it — truthy pass-through pre-fix). Unreachable from realistic
   wording; recorded per #1184 §7.4's observation class, not adjudicated.
3. **[Informational — no dispatch] negatives unreachable**: `(\d+)` cannot capture a minus
   sign — unlike the disk-key faces (#1184/#1190's negative-face observation class), no
   negative face exists on this regex face; the guard never sees one.
4. **[Informational] the monster's combat-strategy prose** (monsters.json:5307) mentions
   Fortify/Prey/Swarm in prose — the parser reads only `action.save_effect`, and
   combat-strategy is not an action row → byte-inert; no dispatch derives.
5. **[Queue state — orchestrator's file, NOT touched per fence] S166 is DONE**: census
   closed (1/1 trio rows author the phrase), verdict GUARD, face guarded + pinned. The
   #1184 §7.3 filing is consumed.

## 8. Bottom line

- **S166 LANDED: the fortify tempHp `|| 20` tail GUARDED** per the landed B5-13 idiom
  (validate-first + loud `[MA-0275]` console.error + honest refusal via the parser's
  pre-existing null transport — the chooser does not arm — + zero writes; healthy faces
  byte-identical; the tail deleted, not left dead). The census answered #1184 §7.3's
  question: the SOLE trio row on disk authors "gains 20 Temporary Hit Points" (deep-walk:
  1/1), so the tail was CORRUPT-ONLY despite 20 being the feature-defined book value —
  the book-true literal was laundering rows that never authored it into a `setTempHp`
  game-state grant (Death Ward lesson).
- **Pins: 1 flipped + 4 added (strongest form), ZERO deleted-to-pass** — the flip was the
  fabrication-blessing pin itself ("defaults Fortify to 20 THP"), re-pinned as exact-null +
  exact console.error + exact payload across the complete laundering set (missing phrase /
  rephrased verb / zero capture), with the orphaned healthy rangeFt coverage re-pinned.
- **Exclusions honored:** no fence crossed (#1191/#1194 in-flight lanes, saveProcessing +
  conditionEffects + Modal consumer lane — all read/ran-as-controls, not touched); campaign
  data untouched; zero data edits; git read-only; the full suite NOT run.
- **RAW: 5 files / 28 tests / 0 failed (scoped: 1 affected + 4 controls) · lint: exit 0
  zero warnings zero errors · no-timers OK · all controls green unedited.**