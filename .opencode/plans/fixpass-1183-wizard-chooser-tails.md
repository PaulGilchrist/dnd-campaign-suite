# fixpass #1183 — S119 + S120 BUNDLED: wizard-lane chooser casting_time tails ×3 + beaconOfHope level twin

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
S119 + S120 (the queue lines direct bundling). Precedent: #1178's record
(`.opencode/plans/resolved/fixpass-1178-tail-bundle.md`) — its §5 follow-ons 1 + 2 are
exactly this dispatch; its §1 S112 envelope census + the #1151[b] bane guarded-const are
the fix template; the #1178 S111 producer sequencing (bare passthrough where validation
exists upstream) governs site 1.

## 0. Fences honored

TOUCHED (exactly 7 files, `git diff --stat` = 148 insertions / 34 deletions, all fenced):
`spellMasteryHandler.js` · `signatureSpellsHandler.js` · `SavantHandler.js` ·
`beaconOfHopeHandler.js` + their 4 co-located test files · this plan file.
NOT touched: every other dirty entry in `git status` at read time (MonsterCardHelpers.*
family, faithfulHoundHandler.* + its untracked #1182 record, the orchestrator's plan
files) — in-flight foreign lanes, read not touched. `public/data/**` READ-ONLY census
only (the 2024 silent row is #1176/S59 territory — owner ruling required for any data
edit). Campaign data untouched; git read-only (status/diff inspection only); the full
suite NOT run (orchestrator owns the checkpoint sweep). No subagents spawned (leaf).

## 1. Root cause

One family, two queue faces: `||` tails on the casting_time / level field reads that
FABRICATE a value onto a row lacking the field, silently. S119's three sites are the
`optionDetails` builders feeding the class-wizard chooser modal payloads (filed by #1178
§5.1 as a Class C census-first candidate); S120 is the log-side LEVEL twin of #1178's
S112-guarded casting_time face in `beaconOfHopeHandler.logBeaconOfHopeCast` (filed by
#1178 §5.2; #1072 slot-level lineage; the payload-side `|| 3` was already adjudicated
Class A and guarded at handle() :20-23).

## 2. Per-site census → verdicts [4 sites]

Envelope provenance verified at current bytes for every site (verify-first; the queue's
"envelope UNVERIFIED" is now resolved):

- **Provenance (all 3 chooser sites):** `loadSpells` (dataLoader.js:547-586) returns the
  RAW parsed disk JSON (`public/data/spells.json` / `public/data/2024/spells.json`,
  cached, no normalization/enrichment). The bless lesson's dichotomy — nested-disk-row
  (guard) vs unstamped-envelope (report) — resolves to DISK ROWS for all three: the
  field IS disk-stamped, so the bless REPORT class does NOT apply anywhere in this pass.
- **Disk census (read-only, both rulesets):** 5e 343/343 rows carry casting_time; 2024
  393/394 — the ONE silent row is `Aura of Vitality`, level 3, Abjuration,
  [Cleric/Druid/Paladin] (the known S59 observation, re-confirmed). Wizard L0-2 universe
  (Savant): 0 missing rows in both rulesets. Beacon of Hope: level 3 both rulesets,
  casting_time '1 action' (5e) / 'Action' (2024).

### Site 1 — `spellMasteryHandler.js:63` → RETIRE the tail (bare passthrough; the tail was UNREACHABLE dead code)

- The eligibility filter (:18-23) requires `ACTION_CASTING_TIMES.has(s.casting_time)` —
  membership in {'Action','1 Action'} — BEFORE any row reaches the optionDetails builder.
  Both members are non-empty strings → the field is guaranteed present and truthy at :63
  → `|| '1 action'` could NEVER fire, on any row, healthy or corrupt. Corrupt rows are
  excluded by the filter itself (pinned: 'Timeless Spell' → NO_ELIGIBLE_MSG,
  spellMasteryHandler.test.js:141).
- Verdict: **retire → bare `casting_time: s.casting_time`** + census comment. The
  #1178 S111 sequencing applies (the validation lives upstream — the filter IS the
  validate-first leg; a bane-shape guard here would be an unreachable branch = dead
  code, forbidden by the no-dead-code law). Class E (dead code, 100%-sure bar) and
  Class A (no silent fallback) converge on the same deletion.

### Site 2 — `signatureSpellsHandler.js:29` → GUARD per the bane shape (the tail was LIVE on the current disk)

- The chooser universe is level-3-only with NO casting_time filter
  (`allSpells.filter(s => s.level === 3)`) → the 2024 `Aura of Vitality` row (the S59
  silent row) REACHES the builder today, and the tail FABRICATED '1 action' onto it on
  every 2024 ruleset chooser open. Not corrupt-only — a live laundering token over a
  known data defect.
- Verdict: **guard per the #1151[b] bane guarded-const** (the exact shape #1178 landed
  at beaconOfHopeHandler.js:75-78, named by the queue as the template): validate-first
  (`!castingTime` — string field, '' is equally an absence) + loud console.error naming
  the row + honest absence (`casting_time: undefined` on the entry). Bane valve: the
  field is display-fed option details → the chooser PROCEEDS (refusing the whole chooser
  over a display field would be disproportionate — #1178 S112's reasoning, strengthened
  by §4's zero-consumer census). No refusal branch, zero writes.

### Site 3 — `SavantHandler.js:34` → GUARD per the bane shape (data-dead today, not construction-dead)

- The filter validates school/level/classes but NOT casting_time (unlike site 1's
  membership gate) → no structural guarantee. Current disk: 0 missing rows in the wizard
  L0-2 universe (both rulesets; the S59 row is L3 + non-Wizard → excluded) → the tail is
  data-dead TODAY but a live laundering token against any future data drift.
- Verdict: **guard per the bane shape** (same guarded-const + loud + honest absence as
  site 2; #1178 S113 stamp-face precedent — a tail that fires only on corrupt/absent is
  still a silent laundering token; the guard is live at the input boundary, not
  dead-by-construction). Bane valve: display-fed → chooser proceeds.

### Site 4 — `beaconOfHopeHandler.js:61` → GUARD per the bane shape (corrupt-only; S120)

- Envelope check (#1178's S112 census, RE-VERIFIED at current bytes): picker-confirm
  lane — spellGates.js:648 `makePending('beaconOfHope', spell, …)` →
  useSimpleSpellHandlers.js:98 `applyFn({ name, spell: pending.spell, ...bodyOf(pending) })`
  (the beacon bodyOf stamps nothing) → the handler reads the NESTED `action.spell`; the
  spellbook row is a DISK clone (`remapSpellRow` → `cloneDeep(spellDetail)`,
  spellCalc2024.js:776); disk authors level 3 in BOTH rulesets → the field is present on
  EVERY healthy cast; the `|| 3` tail was corrupt-only. The bless REPORT class does NOT
  apply (nested disk row, not an unstamped envelope key).
- The pinned quirk ("spellSlotLevel is deliberately NOT consulted on the log side") is
  the FIELD-READ contract — untouched by guarding the default (the guard reads the same
  field, `action.spell?.level`; it just stops fabricating when absent). The flip leg
  proves the contract still holds post-fix (spellSlotLevel: 5 + no spell → log shows
  undefined, never 5).
- Verdict: **guard per the bane shape**, mirroring the :75-78 casting_time guard directly
  below it: `== null` validation (a legal level 0 flows through — mirroring the handle()
  :20-23 payload-side guard's idiom and LogSpell.test.jsx:77-92's "spellLevel 0 renders
  honestly" pin; `|| 3` also laundered 0 → 3) + loud console.error + both log rows omit
  spellLevel (honest absence — LogSpellEntry.jsx:24 renders an empty level slot). The
  effect application is unaffected (log-only field — bane valve). The stale #1178
  cross-reference ("out of S112 scope — follow-on filed") updated to the #1183 citation.

## 3. Pins flipped / added (strongest form; zero deleted-to-pass)

- **FLIP — `beaconOfHopeHandler.test.js`** (the :346 leg's corrupt-row face): old
  expected `spellLevel: 3` from `{ name, spellSlotLevel: 5 }` — satisfied ONLY by the
  retired `|| 3` tail (a fabrication blessing; old→new evidence in the flip comment).
  New: `spellLevel` toBeUndefined + `castingTime` toBeUndefined + console.error EXACTLY
  TWICE (both log-face guards fire on the spell-less row) with per-call message pins in
  read order (`carries no level` [0], `carries no casting_time` [1]) asserted INSIDE the
  try (the #1178 mockRestore-ledger lesson). Header contract lines updated (#1183/S120
  citation; `== null` level-0 note). The healthy makeAction log pin (spellLevel: 3 /
  castingTime: '1 action' from a disk-true row) is a byte-identity control — untouched,
  green. The handle() payload-face pins (#1072) untouched.
- **FLIP — `SavantHandler.test.js`** ("should provide default casting_time and range when
  spell data lacks them" → "should omit casting_time loudly …, keeping honest-empty
  range/description"): the Minimal Spell row (no casting_time) now expects
  `casting_time: undefined` + toBeUndefined + console.error EXACTLY ONCE with
  `carries no casting_time`, inside the try/finally spy discipline; the honest-empty
  range ''/description ''/damage null assertions STAND (the #1178 §5.3 exclusion — not
  fabrication tails). Two healthy-path fixtures made disk-true (the :104 filtering-test
  Shield row gained `casting_time: '1 reaction'` matching the file's own Shield row; the
  :157 modal-name-test 'Test Spell' row gained `casting_time: '1 action'`) — they pass
  the school/level/class filter and reach the builder, so the new guard would otherwise
  fire unasserted in tests unrelated to casting time (fixture-launder discipline, #1174).
- **ADDED — `signatureSpellsHandler.test.js`**: corrupt-row pin ("Silent Row", level 3,
  no casting_time, riding alongside the healthy level3SpellData) → console.error EXACTLY
  ONCE naming the row + `carries no casting_time`; the entry's casting_time
  toBeUndefined with the rest intact (exact toEqual); modal type/proceed asserted; the
  healthy 'Fireball' entry in the same chooser is a byte-identity control
  (`casting_time: '1 action'`). All pre-existing fixtures carry casting_time → guard
  silent → zero existing pins touched.
- **NO CHANGE — `spellMasteryHandler.test.js`**: no fabrication-blessing pin existed (the
  tail was unreachable — no test could reach it with a missing field); the filter-exclusion
  pin ('Timeless Spell' → NO_ELIGIBLE_MSG, :132-151) IS the structural-guarantee evidence
  in pin form; the :180-199 exact-object pin (casting_time: 'Action' passthrough) is the
  strongest form for a bare passthrough — green unedited.

## 4. RAW verification numbers

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | The four affected handler test files (all pre-existing legs + the 2 flips + 1 added pin) | 4 | 61 | 0 |

- Run 1 green on first execution (no pin-bug iterations this pass — the #1178
  mockRestore-ledger lesson and the read-order guard assertions were written in from the
  start).
- `npx eslint` on all 8 fenced source/test files: **CLEAN — exit 0, zero warnings.**
- `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign** (no
  timers added).
- Full suite NOT run (orchestrator owns the checkpoint sweep; scoped verification per
  dispatch).
- Compliance grep: `casting_time ||` and `|| 3` code tails — ZERO matches in all four
  fence files (only census comments cite the retired tokens).
- Consumer census (evidence for the verdicts, read-only): the three arcane chooser modals
  do NOT read `optionDetails` at all — SpellMasteryModal destructures
  `{ level1Options, level2Options, currentLevel1, currentLevel2 }`, SignatureSpellsModal
  `{ level3Options, selectedSpells }`, SavantModal `{ school, spellOptions, selectedSpells }`;
  only the WarMagic modals render `optionDetails.casting_time`, and those are fed by
  warMagicCantripHandler.js:86 / warMagicSpellHandler.js:74 — BOTH already bare
  (`casting_time: s.casting_time`), outside this fence, no action needed. The fabricated
  values in this pass's three lanes therefore fed payload keys with ZERO modal consumers —
  which strengthens the bane-valve (refusal disproportion) reasoning but does NOT weaken
  the Class A mandate (the tails were laundering tokens regardless of readers).

## 5. Follow-ons (report, don't touch)

1. **[Informational — no dispatch] the `optionDetails` payload in all three wizard-lane
   choosers has ZERO modal consumers** (§4 census). Whether to retire the dead payload
   builders entirely (name/level/range/description/damage keys + their pins) is a
   semantics/feature-scope call (charter hard gates 2-3) — owner/orchestrator discretion.
   This pass fixed only the queued tails.
2. **[Data lane — #1176/S59 territory, owner ruling required] the 2024 `Aura of Vitality`
   row is casting_time-silent** (the sole silent row in 2024/spells.json, level 3 —
   re-confirmed at current bytes). With this pass's guard, every 2024 Signature Spells
   chooser open now logs a LOUD console.error naming the row until the data is fixed —
   the intended Class A behavior (surface the defect, stop laundering it). The data fix
   itself needs an owner ruling per the Data Authority law (public/data/** is out of this
   fence; #1176 was in flight on that file at intake).
3. **[Informational — no dispatch] the chooser universe asymmetry**: signatureSpellsHandler
   offers ALL level-3 spells regardless of class (no wizard filter), while spellMastery
   and Savant filter by Wizard class — a Wizard being offered every class's level-3 spells
   looks wrong against the feature text, but it is a semantics question (what the feature
   offers), outside this dispatch's fence. Reported, not touched.
4. **[Family status] the casting_time chooser-tails family is COMPLETE**: #1178 §5.1's
   three named sites are the only `casting_time ||` tails in the wizard-lane choosers
   (grep-verified at fence exit); the WarMagic siblings were already bare; the
   `automationInfoBuilder/*` `|| 'passive'`/`|| '1 action'` defaults remain the separate
   documented info-card synthesis lineage (#1178 §5.3 exclusion — untouched).

## 6. Landed-shape compliance

- **No-fallback law (Class A)**: all 4 tails retired — 1 bare passthrough (pre-validated
  upstream) + 3 bane guarded-consts (validate-first + loud console.error + honest absence)
  — zero silent value-fabricating fallbacks survive in any fenced file (grep-verified).
- **No dead code**: site 1 got NO guard precisely because a guard there would be
  unreachable (the filter validates the field); sites 2-4's guards are live input-boundary
  legs (site 2's fires on the current 2024 disk today).
- **No backward-compatibility branches**: the retired tails are GONE (not branched); no
  dual readers; the census comments record each verdict at its site.
- **Class D log honesty (site 4)**: the Beacon of Hope cast + summary rows now stamp the
  disk truth (healthy) or honestly omit spellLevel + castingTime (corrupt — loud, both
  faces); never a fabricated level 3.
- **Reused the landed idioms**: #1178 S112's bane guarded-const verbatim (sites 2-4,
  incl. the message template), #1178 S111's producer sequencing (site 1), the #1151
  bless envelope-first census valve (all 4 sites — envelope verified BEFORE guarding),
  the #1174 fixture-launder RAW/dedicated-pin discipline (corrupt rows ride dedicated
  pins only), the #1178 mockRestore-ledger pin discipline (all spy assertions inside the
  try), the handle() :20 `== null` level-0 idiom (site 4's validation).
- Zero game-state timers; zero campaign-data touches; git read-only throughout; leaf
  executor (no subagents); the full suite NOT run (orchestrator owns the checkpoint sweep).
