# fixpass #1205 — S133 'Slumber' display interpolation (prisonType, BOTH ends)

Queue line: `.opencode/plans/test-maintain-bugs.md` S133 — "interpolate prisonType at
BOTH ends [write-side pin + ConditionEffectBadges:619 read-side]; the 2024 row's
options[0]='Burial' proves the tail misleads; item-29=A consistency."
Date: 2026-12-23. Leaf executor, LOCAL. Fence: Slumber lane files + their tests only.
In-flight lanes untouched: MonsterCardModal/#1203, getAutomationInfo chain/#1204.

## CENSUS (verified at current bytes, content-grep)

### The authored faces (both editions, `public/data/**` read-only)
- **2024** `public/data/2024/spells.json` Imprisonment row: `automation.options =
  ['Burial', 'Chaining', 'Hedged Prison', 'Minimus Containment', 'Slumber']` —
  **options[0] = 'Burial'** CONFIRMED. Slumber is the 5th of 5 options — never the
  authored default.
- **5e** `public/data/spells.json` Imprisonment row: carries **NO `automation` field
  at all** (Slumber appears only in the description prose). The sole envelope producer
  for the handler lane is `src/services/rules/features/imprisonmentService.js:22`,
  which hard-codes the SAME five-option list (Burial first). Lane map per
  `imprisonmentService.test.js` header + `triggerSpells.js:444-445` +
  `automation/index.js:581` dispatch.
- ⇒ In EVERY production path the authored lead is **'Burial'**. No source anywhere
  authors 'Slumber' as a choice default.

### The misleading tails (both ends, pre-fix)
- **Write-side** `src/services/automation/handlers/spells/imprisonmentHandler.js:89`
  (pre-fix): `const prisonType = auto.options?.[0] || 'Slumber';` — a silent
  value-fabricating fallback (B5-13 Class A). When the envelope lost its options the
  handler FABRICATED 'Slumber' into the te row (`prisonType`, :99), the save_result
  log (:137), the condition log note (:146) and the popup (:155).
- **Read-side** `src/components/initiative/ConditionEffectBadges.jsx` — the queue
  cite `:619` had DRIFTED to **:657**: the Imprisonment badge spec's inline tooltip
  `Imprisoned by ${ctx.te.source || 'unknown'}: ${ctx.te.prisonType || 'Slumber'}.
  ${ctx.te.duration || 'Until dispelled'}` — the `|| 'Slumber'` tail fabricated a
  prison type on ANY te row lacking `prisonType`.
- **Live production misleading path (read-side):** the GM manual-add lane. The te
  registry (`targetEffectDefinitions.js:1326-1333`) declares Imprisonment's
  `fields: ['source', 'value']` — a manual add writes a `value` and NEVER a
  `prisonType`, so every manual-add Imprisonment badge displayed the fabricated
  static 'Slumber' regardless of what the GM wrote. (The registry `fields` mismatch
  itself is out-of-fence — see follow-ons.)
- Tests pinned the fabrication: `imprisonmentHandler.test.js` table row
  `['no options', undefined, 'Slumber']` + composed-string pins '(Slumber)' on the
  options-less default fixture.

### Verdict
Face MISLEADS at current bytes on both ends → fix warranted (verify-first satisfied).

## FIX per end

### Write-side — `imprisonmentHandler.js` (B5-13 validate-first, openHandTechniqueHandler #1166 S100[e] template)
- New hoisted sibling `resolveAuthoredPrisonType(auto)` (placed with the file's three
  existing hoisted siblings; compulsionHandler BATCH-2 extraction idiom — the inline
  guard first pushed `handle` to complexity 17 > 15, eslint caught it, extraction
  landed it clean): returns `auto.options[0]` when `options` is an array AND the face
  is a non-blank string; otherwise `null`.
- `handle()` top (BEFORE buildSaveDc / combat read / target resolution / prompt /
  dice / any write or log): `prisonType === null` ⇒ loud refusal —
  `console.error('[imprisonment] Refusing — automation options carry no authored
  prison type (never fabricate):', auto.options)` + full-string popup
  "`${action.name} refused: the automation options carry no authored prison type.
  Nothing applied.`", ZERO writes/logs/saves. The retired `|| 'Slumber'` tail is
  gone — no fabricated default exists at either end.
- The validated face is derived ONCE at the top of `handle` and threaded into
  `applyImprisonmentEffect` via the param object (single source; the function's own
  derivation line deleted; its now-unused `auto` param dropped). The te row, both
  log strings and the popup all interpolate the AUTHORED face verbatim.
- Production behavior unchanged on every real path (both producers author options —
  the guard is a malformed-envelope developer guard, exactly as intended).

### Read-side — `ConditionEffectBadges.jsx` (item-29=A; Aura of Purity #905/#1180 idiom)
- New hoisted `buildImprisonmentBadge(ctx)` beside buildForcecageBadge; the
  BADGE_SPECS imprisonment entry now `build: buildImprisonmentBadge`.
- Tooltip interpolates the STAMPED `ctx.te.prisonType` VERBATIM when present
  (`Imprisoned by <source>: <prisonType>. <duration>` — #1180's healthy-face pin
  byte-identical). An ABSENT face CLAIMS NOTHING: `Imprisoned by <source>.
  <duration>` — "a badge whose enforcement stores are gone claims nothing" (the
  #905 idiom cited at the Aura spec). The `|| 'Slumber'` fabrication tail is
  deleted; the out-of-scope `source`/`duration` tails are untouched (follow-ons).

## Pins flipped/added (none deleted-to-pass)

`imprisonmentHandler.test.js`:
- FLIPPED: the table row `['no options', undefined, 'Slumber']` (pinned the
  fabrication) → replaced by a 5-face refusal suite: no options / empty array /
  non-string options[0] (`[{name:'Burial'}]`) / blank options[0] / non-array options
  (`'Burial'` string) — each pins the exact refusal popup + the console.error head +
  ZERO buildSaveDc/getCombatContext/resolveTarget/storeSpellLastAttack/
  createSaveListener/createAutoResolvedSave/rollSaveForCreature/setRuntimeValue/
  addEntry calls (validate-first proof).
- KEPT (falsifier): `['only the first option wins', ['Chaining','Hedged Prison'],
  'Chaining']` — a non-default lead stamps and displays correctly.
- ADDED: `['the production options list stamps its authored lead',
  PRODUCTION_OPTIONS, 'Burial']` — the 2024-row/service shape pins options[0]='Burial'
  (the exact census falsifier against the old Slumber tail).
- FLIPPED (string pins, fixture now carries the production envelope): the composed
  '(Slumber)' pins in the failure-corridor + log-resilience tests → '(Burial)'
  (save_result description, condition note, popup description).
- FIXTURE: `makeAction` default automation now carries `PRODUCTION_OPTIONS` (the
  honest production envelope shape) with a comment citing the guard.
- Header docblock documents the #1205 change.

`imprisonmentHandler.restore-balance.test.js`:
- FIXTURE: `makeAction` base automation gains the production options list (its
  makeAction merges automation overrides, so all 8 call sites are covered; every pin
  in the file drives the success corridor — no string pins changed).

`ConditionEffectBadges.control-spells.test.jsx`:
- KEPT: #1180's healthy-face pin `Imprisoned by Wizard: Minimization. 1 hour`
  (passes byte-identical — the present-face interpolation is unchanged).
- ADDED: absence-face pin — te with no prisonType ⇒ exact title
  `Imprisoned by Wizard. Until dispelled` AND `queryByTitle(/Slumber/)` absent
  (the falsifier: the fabricated tail can never render).

## RAW vitest numbers

Scoped run 1 (affected + lane controls — imprisonmentHandler.test.js,
imprisonmentHandler.restore-balance.test.js, imprisonmentHandler.helpers.test.js,
ConditionEffectBadges.control-spells.test.jsx, imprisonmentService.test.js):

    Test Files  5 passed (5)
         Tests  81 passed (81)
      Duration  853ms

Re-run after the complexity-driven hoist extraction (same 5 files):

    Test Files  5 passed (5)
         Tests  81 passed (81)
      Duration  726ms

Badge-family control (ALL 21 `ConditionEffectBadges*.test.*` files — #1180's lanes):

    Test Files  21 passed (21)
         Tests  137 passed (137)
      Duration  2.18s

Lint (`npx eslint` on the 5 edited files, `--max-warnings 0`): first run flagged
`handle` complexity 17 > 15 (the inline guard) → resolved by the hoisted-sibling
extraction → second run **LINT CLEAN** (zero warnings). No-timers guard:
`node .opencode/plans/no-timers-guard.mjs` → OK. Full suite NOT run (scoped-verify
law).

## Follow-ons (report, don't touch — out of fence / out of S133 scope)

1. **te registry fields mismatch** — `targetEffectDefinitions.js:1332` declares
   Imprisonment `fields: ['source', 'value']` (copy-shape of the pass_without_trace
   entry above it), so the GM manual-add UI writes a numeric `value` and never
   `prisonType`/`duration`. Post-fix the badge honestly claims no prison type for
   those rows, but the manual-add form still can't author one. Registry edit is
   outside this fence (and touches the shared manual-add lane — owner short-list
   candidate, semantics question: should manual-add author prisonType + duration?).
2. **Read-side sibling tails** — `ConditionEffectBadges.jsx` buildImprisonmentBadge
   keeps `source || 'unknown'` (honest marker, benign) and `duration ||
   'Until dispelled'` (a B5-13 fabrication instance for duration-less rows — S133
   scoped prisonType only; queue-worthy as its own line if the owner wants it).
3. **Write-side roll/total `?? 0`** — `imprisonmentHandler.js:108-109`
   (`saveResult.roll ?? 0` / `total ?? 0`) is another B5-13 fallback face pinned by
   the `:379-392` test ("falls back to 0/0"). Untouched (not S133; the queue line
   scopes prisonType interpolation only).
4. **Info-builder sibling tail** — `automationInfoBuilder/save.js:308`
   (`options: auto.options || []`) — #1204's in-flight zone; noted for its trace,
   not touched.
5. **Static description copy** — `targetEffectDefinitions.js:1328`'s description
   lists all five prison types as prose (registry description, not a display
   interpolation) — informational only, no action.
