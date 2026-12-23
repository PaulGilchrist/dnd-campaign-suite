# fixpass #1268 — S230 charm `_metaCtx` wrong-key read classification [#1260 follow-on]

**Queue line:** S230 — useSimpleSpellHandlers.js:556-557 reads the wrong key `_metaCtx`;
classify at current bytes: dead read → Class E delete; wrong-key bug feeding a live value →
fix; feeds a fabricating tail → fold into S207 batch 5. One face, bounded.

**VERDICT: DEAD READ → CLASS E DELETE — LANDED.** The `...(p._metaCtx || {})` spread on both
charm runner specs is DELETED (byte-identical service input on every reachable pending — dead
from birth). 2 new falsifier pins, mutant-verified (2/2 re-add directions → red). ZERO pins
deleted (none ever pinned the dead read — verified). Zero behavior change; zero test changes
beyond the new falsifier. The two consumer-side comments that cited the deleted bytes as live
reads were corrected in the same change (comment-only, named below per the fence).

Fence honored: #1264 (spell/monster data files) and #1267 (kit_stabilize) untouched. Git
read-only. No timers, no data files, no campaign data (code-only lane).

---

## 1. The census (verify-first at current bytes — cites held: :556-557 were the charm specs)

**The read:** both charm runner specs' `metaOf` closure spread the pending's `_metaCtx` key:

```js
(p, r) => ({ ...(p._metaCtx || {}), charmPersonTargets: toArray(r), characters: p.characters || [] })
```

`triggerSpell` (useSimpleSpellHandlers.js:130-135) passes `metaOf(pending, result)` as the 2nd
arg to `triggerCharmPerson` / `triggerCharmMonster` — the services' `metaCtx` parameter. That is
the ONLY consumption path: the metaOf result has no other reader (`returned` from the service is
popup-only; `showPopup` for both specs is null).

**Producer census — the key is never armed on these pendings:**
- SOLE non-test producer of `'charmPerson'`/`'charmMonster'` pendings: `gateCharmPerson` /
  `gateCharmMonster` (spellGates.js:292/:309) via `makePending` (spellGateHelpers.js:100-122) →
  shape `{ spell, spellName, spellLevel, castingTime, range, creatureTargets, maxTargets,
  characters }` — NO `_metaCtx`, NO `metaCtx` under ANY key.
- `_metaCtx` IS a real carrier key — but only on `'metamagic'`-type pendings
  (queueSorceryMetamagic, useSpellMetamagicGates.js:443 → consumed by useMetamagicHandler.js:13
  `buildMetamagicContext`). The charm gate SHORT-CIRCUITS that lane: `gateMetamagic` returns on a
  handled gate (useSpellMetamagicGates.js:504-505) BEFORE `queueSorceryMetamagic` (:530) — a
  charm cast never arms a `'metamagic'` pending, so the runner can never see `_metaCtx`.
- **Born dead:** `git show a9f464b2c` (CLA-219, 2026-10-07 — the commit that ADDED the spread)
  touches 12 files; `spellGates.js` is NOT among them. The spread was added assuming a carrier
  the gate never armed.

**Consumer census — the spread's content feeds nothing:**
- Services read NAMED fields from the metaCtx param only: `spellSaveDc`, `slotLevel`, the targets
  key, `targetName`, `characters`, `metamagicHeighten` (charmPersonService.js:163/:170/:174/:176/
  :178/:181 + rebuild :108-114/:139-143; charmMonsterService.js:73-76/:89/:93/:95/:97/:100 +
  rebuild :51-55/:81-83/:116). They REBUILD `action.metaCtx` from named fields — arbitrary carrier
  keys never pass through to the handler (charmSpellUtils) anyway.
- The two keys the services actually consume from the metaOf result (`charmPersonTargets` /
  `charmMonsterTargets`, `characters`) are set by metaOf itself AFTER the spread.
- CLA-219's Magical Ambush transport is handler-side (`foldMagicalAmbush`, charmSpellUtils.js:236-
  244 — mutates `action.metaCtx` inside `handleCharmSpell`), independent of the runner spread —
  untouched by the delete.
- `action.spellSlotLevel` (set by the services from the resolved slotLevel) is NOT read anywhere
  in the charm handler chain (charmSpellUtils.js reads `action.automation` / `action.metaCtx` /
  `action.name` / `action.spell` only) — the slotLevel leg is byte-harmless for charm, twin of
  the deathWard RAW-static note at useSimpleSpellHandlers.js:500.

**Test-dependency census — zero:** no test sets `_metaCtx` (or `metaCtx`) on a charmPerson/
charmMonster pending. The only `_metaCtx` test fixtures are metamagic-lane
(metamagic-handler.psionic.test.js:55, useConfirmableFlow.double-press.test.js:105 — both
`'metamagic'` pendings, different lane). The sweep test exercises ONLY `confirmTargets` (its mock
never invokes the runner closure); cla033-rider/one-cast-row never run the charm `spec.run`.

## 2. Classification verdict

**DEAD READ → Class E delete trace.** At the 100%-sure bar:
- Zero producers arm the key on any reachable pending (gate shape verified; born-dead history
  verified; the one real `_metaCtx` carrier lives on a lane the charm gate short-circuits).
- Zero consumers of the spread's content (services filter to named fields; the live keys are
  metaOf's own, set after the spread).
- Zero test dependencies beyond the read itself (no pin ever exercised it).

**Why NOT "wrong-key bug feeding a live value":** the correct-key read (`p.metaCtx`) is ALSO
always undefined on gated pendings — a key fix is a byte-identical no-op; there is no live value
to feed. The real blocker for a metaCtx-carrier route is GATE-LEVEL (the gates never forward
`metaCtx` onto the pendings) — that is #1260 follow-on 3's deferred family work (6 runner specs +
6 handlers + gate changes), and the CLA-312 face (#1260, landed) already threads the paid level
for the stamp, making the carrier route redundant for that purpose.

**Why NOT "feeds a fabricating tail":** the spread feeds nothing — the service tails
(`metaCtx?.slotLevel || spell.level` under the :170-172/:89-92 guards; `resolveCharmSaveDc`'s
chain) are fed by the metaOf OBJECT, which lacks slotLevel/spellSaveDc regardless of the spread.
Nothing to fold into S207 batch 5 from this face. (Observed adjacent, NOT this face's, NOT
acted: `characters: p.characters || []` is an honest-absence `|| []` — #1208 face (c) precedent
per S207's own discipline; the gate always arms `characters`; `8 + (proficiency || 2)` in
charmPersonService.js:162 is a rules-defined DC-derivation leg, service-side, pinned by
charmMonsterService.test.js:91-102 — keep-with-evidence class if ever censused.)

**Why NOT book-silent/ambiguous:** no rules-content question — this is a code-transport census
with a deterministic answer at current bytes.

## 3. The action taken (Class E delete + honest pin handling)

**Delete (useSimpleSpellHandlers.js:556-557 → :556-568):** `...(p._metaCtx || {}), ` removed from
both charm `metaOf` closures — restoring the pre-CLA-219 bare-metaOf shape (byte-identical to the
`-` side of a9f464b2c and to the holdMonster/holdPerson sibling shape at :549-550) + a Class E
census comment. Service input is byte-identical on every reachable pending (the spread always
evaluated to `{}`).

**Honest pin handling:** ZERO pins deleted — census proved no pin ever tested the dead read's
behavior (nothing sets the key on a charm pending). The delete is otherwise UNOBSERVABLE (no-op),
so a falsifier makes it observable: see §4.

**Consumer-side comment corrections (comment-only; named per the fence before editing — the
verdict proved the need: both cited the deleted bytes as LIVE wrong-key reads, which would be
false documentation and would re-misdirect the next pass — the same failure mode that spawned
S230 from #1253's trace):**
- `src/services/automation/handlers/spells/charmSpellUtils.js` — the :281-287 stamp-comment block
  now states the true blocker (gated pendings carry NO metaCtx carrier at all; the runner's dead
  spread was deleted Class E #1268). Code byte-untouched.
- `src/services/automation/handlers/spells/charmSpellUtils.metamagic-disadvantage.test.js` — the
  :331-337 header comment, same correction. Test code byte-untouched (its pins ran green).

NEVER edited: spellGates.js / spellGateHelpers.js (the gate-level carrier question is #1260
follow-on 3's family work, NOT this face), charmPersonService.js / charmMonsterService.js (their
tails are service-side, observed-not-acted above), useSpellMetamagicGates.js / useMetamagicHandler.js
(the `'metamagic'`-lane `_metaCtx` carrier is LIVE there and untouched), all `public/data/**`, all
campaign data, #1264's and #1267's lanes.

## 4. Pins

**Added (2) — the falsifier, `useSimpleSpellHandlers.charm-runner-transport.test.js` (new file,
family mock template = confirm-targets-sweep):** captures the charm specs' runner closures via the
factory-alias seam (createConfirmHandler's 2nd arg), calls them with a fixture pending carrying
the GATE's shape PLUS hostile carriers under BOTH keys (`_metaCtx: { slotLevel: 9,
metamagicHeighten: true }`, `metaCtx: { spellSaveDc: 15 }` — a shape that never occurs in
production; the pins exist to falsify a re-add), and pins the service call EXACT:
`triggerCharmPerson(pending.spell, { charmPersonTargets: [...], characters: [...] }, playerStats,
campaign, null)` — same for charmMonster. Any re-added spread of either key (wrong-key OR
"corrected") reddens.

**Mutant evidence (2/2 — both re-add directions applied, each independently):**

```
MUTANT 1 — re-add `...(p._metaCtx || {})` on both specs:
  Test Files  1 failed (1)   Tests  2 failed (2)
MUTANT 2 — re-add `...(p.metaCtx || {})` (the "corrected key" form) on both specs:
  Test Files  1 failed (1)   Tests  2 failed (2)
Restore: cmp byte-identical ×2 (mutants-1268 temp dir removed).
```

**Deleted/flipped (0):** none needed — census found zero pins on the dead read (§3).

## 5. RAW vitest numbers (scoped, never the full suite)

```
1. NEW FALSIFIER, first run (before mutants):
     Test Files  1 passed (1)
          Tests  2 passed (2)
       Duration  707ms

2. MUTANT RUNS (see §4): 1 failed (1) / 2 failed (2) — twice (wrong-key + corrected-key forms);
   restores cmp byte-identical.

3. CONSOLIDATED SCOPE (25 files — the new falsifier + the 9-file useSimpleSpellHandlers family +
   the charm lanes [#1260 batch-2 pins: metamagic-disadvantage incl. the 2 upcast pins;
   aura-immunity; restore-balance; charmPersonHandler; charmMonsterHandler; charmPersonService;
   charmMonsterService] + the S225 landed pins [holdMonsterHandler; banishmentHandler.handle;
   confusionHandler; TashasLaughterModal.npc-saves; SaveAttackAoeModal.damage-resolution] + the
   `_metaCtx`-carrier controls [metamagic-handler.psionic; useConfirmableFlow.double-press;
   useConfirmableFlow.cla033-rider]):
     Test Files  25 passed (25)
          Tests  231 passed (231)
       Duration  2.03s

4. npx eslint <the 4 edited files> --max-warnings 0
     → LINT_CLEAN (0 errors, 0 warnings)
```

The metamagic-lane `_metaCtx` carrier controls (psionic, double-press) stayed GREEN UNMODIFIED —
the delete is runner-spec-local; the `'metamagic'`-lane key is untouched and live there.

## 6. Follow-ons (report — orchestrator triages at filing per the charter)

1. **[CLOSED-BY-THIS-PASS] #1260 follow-on 3's runner leg** — the wrong-key read it flagged as
   the metaCtx-carrier blocker is DELETED. The carrier route's REAL blocker remains gate-level
   (gates never forward `metaCtx` onto gated pendings) — unchanged, still deferred family work
   (6 runner specs + 6 handlers + gates), and redundant for the stamp since CLA-312 landed. No
   new work created; this pass removes the misleading half of that note.
2. **[INFORMATIONAL — out of fence, observed only] charmPersonService.js:162 `playerStats.proficiency || 2`**
   — a `|| 2` default tail inside the DC-derivation chain (`metaCtx?.spellSaveDc ||
   spellAbilities?.saveDc || 8 + (proficiency || 2)`). NOT fed by the deleted read (the chain's
   inputs are the service's own params); its census class (rules-defined keep vs guard) belongs
   to S207's wider family if/when that program reaches the charm services. Not acted — out of
   fence, and the chain is pinned contract (charmMonsterService.test.js:91-102).
3. **[INFORMATIONAL] `characters: p.characters || []` (the surviving tail on both charm specs)** —
   honest-absence `|| []` shape (#1208 face (c): claims nothing); the gate always arms
   `characters` (spellGates.js:296/:313). No action; noted for S207's honest-absence bucket.

## Files touched (fence audit)

FOUR files, all in-fence (git diff hunks verified — the working tree's other changes belong to
sibling passes; #1264's data files and #1267's lanes NOT touched):

- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` — the delete + Class E
  comment (the queue's face).
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.charm-runner-transport.test.js` —
  NEW: the falsifier (2 pins; "its test file(s)" per the fence).
- `src/services/automation/handlers/spells/charmSpellUtils.js` — comment-only correction (named
  above before editing; code byte-untouched).
- `src/services/automation/handlers/spells/charmSpellUtils.metamagic-disadvantage.test.js` —
  comment-only correction (named above before editing; test code byte-untouched).

Git read-only (status/diff/show only — no commit/checkout/stash). No timers, no data files, no
campaign data (code-only lane — test-campaign not needed).
