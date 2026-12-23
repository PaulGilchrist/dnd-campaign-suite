# fixpass #1190 — S165: infernal-wound sibling tails (`|| 12` medicineDc + `|| '1d10'` bleedDie)

LEAF EXECUTOR record, 2026-12-23. Queue source: `.opencode/plans/test-maintain-bugs.md`
(S165 — #1184 §7.2's filing, Class C auto-dispatch: family extension of the landed
face-2 guard to the identical instances on the SAME parse function/object). Template:
#1184[S114]'s landed face-2 validate-first leg (`fixpass-1184-mch-nonzero-tails.md`).
Governance: charter Class C (B4-1 — an adjudicated fix's proven shape applied to
identical instances) + the standing no-fallback law (B5-13) + #1184's producer-trace
per face → guard corrupt-only / report load-bearing pattern.

## 0. Fences honored

TOUCHED (exactly): `src/components/encounter/MonsterCardHelpers.js` +
`src/components/encounter/MonsterCardHelpers.infernal-wound.test.js` + this plan file.
NOT touched: #1188's in-flight lane (spellGates.js, public/data/2024/spells.json,
useSpellMetamagicFlow tests — dirty in git, not touched), #1189's in-flight lane
(auraOfPurityHandler*, clearExpirationEffects*, ConditionEffectBadges* — dirty in git,
not touched), the wound-CONSUMER test files (saveProcessing.infernal-wound /
useLoggedDiceRollEventHandlers.infernal-wound / infernalWoundService.test.js — ran as
CONTROLS, unedited), #1184's other landed MCH test files, public/data/** (READ-ONLY
census source), public/campaigns/** (never — census confirmed zero infernal_wound
rows, §1). MonsterCardHelpers.js's uncommitted diff carries #1184's landed edits —
read at CURRENT bytes, NOT attributed, NOT reverted (same discipline as #1184 itself).
Git read-only; the full suite NOT run (orchestrator owns the checkpoint sweep).

## 1. Census (verify-first at current bytes — content-grep, never memory)

- **Tails exist**: `parseInfernalWoundClause` at MonsterCardHelpers.js:369-395
  (pre-fix range). Both named tails confirmed at current bytes: :391
  `bleedDie: String(action.wound_bleed_die || '1d10').toLowerCase()` + :393
  `medicineDc: Number(action.wound_medicine_dc) || 12`. (#1184's :373/:375 cites had
  drifted to :391/:393 by its own landed edits — re-verified here at current bytes.)
- **Disk producer census** (monsters.json:9081-9084, READ-ONLY): the SOLE
  infernal_wound row (Bearded Devil/Infernal Glaive) authors ALL THREE wound_* keys
  explicit — `wound_bleed_die: "1d10"` (:9082), `wound_expires_minutes: 1` (:9083),
  `wound_medicine_dc: 12` (:9084). #1184's census re-confirmed. The co-located
  bestiary test (:143-150) live-proves "only ONE row across the full bestiary arms"
  — the prose-only Horned Devil/Infernal Tail variant (monsters.json:38007, DC 17
  3d6, re-verified at current bytes) carries no structured wound_* keys and stays
  byte-inert.
- **Consumer census**:
  - `bleedDie` → three save-fail seams (saveProcessing.js:429,
    useLoggedDiceRollEventHandlers.js:585, handleNpcSaveDamage.js:333) forward
    `infernalWound.bleedDie` into `grantInfernalWound` (infernalWoundService.js:74),
    which is ITSELF validate-first (:84 refuses a non-string/empty die with a loud
    console.error — #1057's landed guard, pinned in infernalWoundService.test.js).
    BUT the parser's tail launders BEFORE the service ever sees it: a corrupt row
    stamps '1d10' → the service sees a valid-looking die → grants a wound whose tick
    rolls the FABRICATED die. The parser is the correct fix point (stop the
    fabrication at the source — same object/producer as the guarded face 2).
  - `medicineDc` → ZERO consumers beyond the stamp itself (repo-wide grep: only MCH
    + the co-located test reference `medicineDc`/`wound_medicine_dc`) — write-only
    GM-advisory metadata, the SAME class as #1184's portent-round face, which was
    guarded on the recorded ground "a silently laundered stamp is the same no-fallback
    violation regardless of consumer severity".
  - **Campaign data**: zero `infernal_wound`/`wound_*` rows in public/campaigns/**
    (read-only grep) — no runtime producer can reach the corrupt faces; the guards
    are row-corruption defense only.
- **Adjacent '1d10' literals — separate lanes, NOT parser tails (report, §7)**:
  targetEffectDefinitions.js:292 `defaults: { bleedDie: '1d10' }` (the te-registry's
  designed defaults mechanism — the GM manual-add lane, pinned by its own test);
  ConditionEffectBadges.jsx:362 tooltip prose (display lane, dirty with an in-flight
  lane); infernalWoundService.js's lane-history comments.

## 2. Root cause

The exact class #1184's face 2 adjudicated: the two remaining fabrication tails in
`parseInfernalWoundClause`'s return object each silently launder a missing/corrupt
row key into a book-true literal — `'1d10'` (a bleed die rolled at EVERY tick of the
wound) and `12` (a DC 12 Wisdom (Medicine) closure) — on a row that never authored
them. The sole disk row authors both values explicitly, so every tail-firing face is
CORRUPT-ONLY. #1184 guarded the expiry face and filed these two as Class C
follow-ons (§7.2: "A natural unit-consolidation: extend face 2's leg to the whole
clause in one dispatch"); this dispatch lands that consolidation.

## 3. The fix (both faces, face-2's landed shape — validate-first + loud console.error + honest refusal + zero writes)

1. **bleedDie (face 10)** — `if (!action.wound_bleed_die)`: the guard set is EXACTLY
   the falsy set `|| '1d10'` launders (missing/null/''/0/false/NaN); loud
   `[MA-0367]` console.error carrying the raw corrupt value as payload; the WHOLE
   clause refuses to arm (null = the parser's refusal transport — the save-fail
   consumer seams treat null as "no wound clause"); zero writes. Truthy faces pass
   through byte-identical (`String(x).toLowerCase()` — strings lower-cased exactly as
   before; truthy non-string faces are out-of-family, the tail never fired on them).
2. **medicineDc (face 9)** — `const medicineDc = Number(action.wound_medicine_dc);`
   `if (!Number.isFinite(medicineDc) || medicineDc === 0)`: face-2's guard set
   VERBATIM (non-finite OR 0 — the values `|| 12` launders); same loud refusal;
   negative faces pass through byte-identical (out of family — #1184's recorded
   observation class, not adjudicated here).
3. Both tails DELETED (not left dead — #1184's parry discipline: "the tail is
   deleted, not left dead"); the return object stamps the validated values (the
   `medicineDc` shorthand mirrors the landed `expiresMinutes` shorthand).
4. **Guard order**: expiry (landed, FIRST — preserves #1184's it.each pin semantics,
   where a corrupt-expiry row with missing siblings still refuses on EXPIRY) →
   bleedDie → medicineDc. Each face's console.error carries its own exact message +
   raw-value payload, so every corrupt face's refusal is unambiguous.
5. **No validator-helper extraction needed**: function complexity 5 → 8, under the
   warn@15 ceiling (#1184's extractions were for splitTriggerEvidence /
   elementalAbsorptionGate at 16; this function's own landed idiom is the inline
   leg). eslint confirmed zero warnings (§6a).
6. Comment hygiene: the #1184 comment block extended to the whole-clause validation
   with #1184+#1190 attribution; the stale "Sibling tails … filed as #1184
   follow-ons" sentence replaced by the landed record. Test-header line cites
   refreshed to verified current bytes: MCH :369-406, monsters.json :9081-9084
   (wound keys) + :38007 (Horned Devil Infernal Tail), MonsterCardModal.jsx
   :1704/:2332 (the two arm sites).

## 4. PER-FACE VERDICT TABLE

| # | Face (census line @ current bytes) | Tail | Producer | VERDICT | Evidence |
|---|---|---|---|---|---|
| 9 | `parseInfernalWoundClause` medicineDc (:393 → guard now :395-399) | `\|\| 12` | disk row `wound_medicine_dc` — the SOLE wound row authors 12 (monsters.json:9084) | **GUARD** | Corrupt-only. The sole producer authors 12; the tail fabricated a DC 12 Medicine closure on a row that never authored it. Face-2's guard set verbatim (non-finite OR 0); whole clause refuses + loud `[MA-0367]` + zero writes. Consumer = write-only advisory metadata (repo grep: no readers) — guarded on #1184's portent-round precedent (a laundered stamp is the same violation regardless of consumer severity). Negative faces pass through byte-identical (out of family). The fabrication-blessing surface was already retired by #1184's truth-table flip; new it.each ×3 pins the fixed behavior (§5). |
| 10 | `parseInfernalWoundClause` bleedDie (:391 → guard now :391-394) | `\|\| '1d10'` | disk row `wound_bleed_die` — the SOLE wound row authors '1d10' (monsters.json:9082) | **GUARD** | Corrupt-only. The fabricated die is GAME STATE — rolled at every bleed tick and granted through infernalWoundService, whose own validate-first guard (#1057) the parser's tail was LAUNDERING PAST (a corrupt row stamped '1d10' looked valid to the service). Guard set = exactly the falsy laundering set of `x \|\| '1d10'` (missing/null/empty pinned; 0/false/NaN ride the same `!x` branch). Truthy faces (incl. the '2D6' override) pass through lower-cased byte-identically; truthy non-string faces out of family (tail never fired on them). New it.each ×3 pins the fixed behavior (§5). |

## 5. Pins (6 added, 0 flipped — strongest form; ZERO deleted-to-pass)

Per #1184's pattern: `it.each` over the corrupt shapes asserting `toBeNull` +
console.error EXACTLY once with the EXACT tag string + the raw corrupt value as
payload. Direct RAW calls with explicit corrupt values — no helper default launders
the face before the guard sees it (S49/#1166[a] fixture-launder discipline).

| File | Added | Flipped |
|---|---|---|
| MonsterCardHelpers.infernal-wound.test.js | 6 — corrupt `wound_bleed_die` it.each ×3 (missing / empty `''` / null) + corrupt `wound_medicine_dc` it.each ×3 (missing / non-numeric `'abc'` / zero), each row carrying VALID siblings so the face under test is the SOLE corrupt one (required: the guard order would otherwise refuse on an earlier leg) | 0 — no existing pin blessed the two sibling tails (the one fabrication-blessing pin, "keys omitted → authored defaults", was already flipped by #1184 for the expiry face; the truth-table test carries only healthy faces) |

Controls green UNEDITED: the healthy-face truth table (disk row → exact ARMED
`{ effect, bleedDie: '1d10', expiresMinutes: 1, medicineDc: 12 }`; '2D6'/'2'/'15'
overrides lower-cased/coerced), #1184's corrupt-expiry it.each ×3 (the expiry leg
still fires first), byte-inert null, the bestiary single-row census, and all 15
consumer-lane tests (saveProcessing 2 + useLoggedDiceRoll 3 + infernalWoundService
10 — the service's own #1057 grant/tick refusal pins unaffected: they ride raw
`grantWound` calls, not the parser).

## 6. Verification (scoped ONLY — the orchestrator owns the checkpoint sweep)

### 6a. RAW vitest numbers

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | wound lane — the affected helper file + the 3 consumer controls | 4 | 27 | 0 |

Per-file: MonsterCardHelpers.infernal-wound **12** (was 6 at #1184 → +6) ·
saveProcessing.infernal-wound 2 (control) · useLoggedDiceRollEventHandlers.infernal-wound
3 (control) · infernalWoundService 10 (control).

- **eslint (both touched files, `--max-warnings 0`): exit 0 — zero warnings, zero
  errors** (no complexity warning: the function sits at 8 vs the 15 ceiling).
- **Mutant sensitivity (reasoned — #1184's discipline)**: restore `|| '1d10'` or
  `|| 12` → the corrupt rows ARM (fabricated die / fabricated DC 12) → every
  assertion in that face's it.each reddens (toBeNull + exact console.error + exact
  payload). #1184's corrupt-expiry pins redden if the expiry leg is touched. Prior
  live evidence of this family's mutant sensitivity: #1174's S106 first-attempt
  failure + #1168's Death Ward lesson.

## 7. Follow-ons (report, don't touch) — triaged per the Defect Class Charter

1. **[Informational — no dispatch] out-of-family faces unadjudicated** (same class
   as #1184 §7.4): negative `wound_medicine_dc` and truthy non-string
   `wound_bleed_die` pass through byte-identical (the tails never fired on them, and
   so do the guards). Whether they are meaningful row authorship is a semantics
   question (hard gate 3/4). No fabrication occurs on these faces today.
2. **[Informational — no dispatch] separate-lane '1d10' literals**:
   targetEffectDefinitions.js:292's registry `defaults: { bleedDie: '1d10' }` is the
   designed defaults mechanism (GM manual-add lane, pinned by its own test), and
   ConditionEffectBadges.jsx:362's tooltip is display prose (that file is dirty with
   an in-flight lane). Neither is a parser laundering tail; no dispatch derives.
3. **[Informational] stale consumer-lane cite**: the helper test header cited
   infernalWoundService.test.js:75 as failed-save-gate coverage, but :75 is the
   dice-roller mock (consumer-lane doc drift; its pins are unaffected). The header
   cites for the parser lane itself were refreshed (§3.6); the consumer cite was
   left (out of this lane's documentation scope).
4. **[Informational — re-confirms #1184 §7.3] `parseAnimalSpiritVariants` fortify
   tempHp `|| 20`** census remains open (separate face, separate dispatch).
5. **[Queue state — orchestrator's file, NOT touched per fence] S165 is DONE**: both
   sibling tails guarded; #1184 §7.2's unit-consolidation complete — the whole
   clause now validates (expiry + die + DC) before it can arm.

## 8. Bottom line

- **S165 LANDED: 2/2 corrupt-only sibling tails guarded** per face-2's landed shape
  (validate-first + loud `[MA-0367]` console.error + honest refusal via the
  parser's null transport + zero writes; healthy faces byte-identical; both tails
  deleted, not left dead). The #1184 §7.2 unit-consolidation is complete: the sole
  infernal-wound clause validates all three wound_* keys before arming.
- **Pins: 6 added, 0 flipped, ZERO deleted-to-pass** — strongest form (exact null +
  exact console.error string + exact raw-value payload per corrupt shape), valid
  siblings on every corrupt row so each pin's refusal is unambiguous.
- **Exclusions honored:** no fence crossed (#1188/#1189 in-flight lanes, consumer
  controls, campaign data — all read/ran-as-controls, not touched); zero data edits;
  git read-only; the full suite NOT run.
- **RAW: 4 files / 27 tests / 0 failed (scoped wound lane: 1 affected + 3
  controls) · lint: exit 0 zero warnings zero errors · all controls green unedited.**