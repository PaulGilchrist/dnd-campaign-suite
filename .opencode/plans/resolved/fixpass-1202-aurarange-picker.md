# Fixpass #1202 — S110 auraRange picker face (Census-first bounded fix)

**Date:** 2026-12-23 · **Queue line:** S110 (`.opencode/plans/test-maintain-bugs.md`, surfaced by #1172's follow-on 5) · **Fixpass:** #1202
**Outcome: KEEP-WITH-EVIDENCE** — census proves the aura family's authoring is MIXED; interpolation not forced.

## Face located

- `src/components/char-sheet/char-spells/CreatureTargetPopups.jsx:87` — `AURA_OF_PURITY_BASE = 'Choose up to 5 willing creatures within 30 feet.'` (the Aura of Purity picker's aura-range display; the "within 30 feet" framing is KEPT-STATIC per the S102 comment at `:81-86`, which logged this exact observation: "auraRange interpolation is outside S102's census scope, logged as an observation").
- Pinned by `src/components/char-sheet/char-spells/CreatureTargetPopups.aura-of-purity-copy.test.jsx` (7 tests: disk anchor, healthy-row byte-identity control, variant-row follow-the-data, data-hole loud-refusal, lazy-wiring idle-render contract).
- The picker reads the CAST ROW off the pending (`auraOfPurityPopupDescription(guard.spell)` — `:166`, lazy per ASLAN-1).

## Census (READ-ONLY, current on-disk bytes, 2026-12-23)

Every aura row's `automation.auraRange` — `public/data/spells.json` (5e) + `public/data/2024/spells.json` (2024):

| Row | File | `automation.auraRange` | Notes |
|---|---|---|---|
| **Aura of Purity** | 5e | **30** ✓ | `area_of_effect {type: sphere, size: 30}` — the picker's own row |
| **Aura of Purity** | 2024 | **30** ✓ | `area_of_effect {shape: emanation, size: "30-foot"}` — the picker's own row |
| Aura of Vitality | 5e | row ABSENT | 2024-only spell (dual-ruleset split pinned by `spellPreparationService.auraOfVitalityFreeRecastLatch.test.js:59-62`) |
| Aura of Vitality | 2024 | **MISSING** | automation EXISTS but authors a DIFFERENT field: `{type: 'aura_of_vitality', healExpression: '2d6', range: '30-foot emanation'}` — a descriptive string `automation.range`, not a numeric `auraRange` |
| Aura of Life | 5e | row ABSENT | 2024-only spell |
| Aura of Life | 2024 | **MISSING — no automation block at all** | picker copy "An aura radiates from you in a 30-foot Emanation" (`CreatureTargetPopups.jsx:165`) is static; no row field exists to interpolate from |
| Aura of Twilight | both | row ABSENT from BOTH files | not in the data at all |
| Holy Aura (twin) | 5e / 2024 | 30 / 30 ✓ | consistent |
| Circle of Power (twin) | 5e / 2024 | 30 / 30 ✓ | consistent |
| Pass Without Trace (twin) | 5e / 2024 | 30 / 30 ✓ | consistent |
| Globe of Invulnerability (twin) | 5e / 2024 | 10 / 10 ✓ | consistent (book-true 10-foot) |

**Census answers:** present on EVERY aura row? **NO.** Consistent values? Yes among rows that carry it (all book-true: 30 auras, 10 globe). Any row missing it? **YES — 2 of the 4 named family members** (Aura of Vitality: different field shape; Aura of Life: no automation), plus Aura of Twilight absent entirely.

## Verdict: INCONSISTENT / missing faces → KEEP-WITH-EVIDENCE (do not force)

1. **The picker's own row is healthy** — Aura of Purity authors `auraRange: 30` in BOTH rulesets, byte-matching the static "within 30 feet" (book-true: 2024 PHB 30-foot Emanation; 5e 30-foot radius). Today's output is honest; nothing is broken. This is why the face is a WEAK candidate.
2. **The family does not author `auraRange` as an invariant.** S110's census was scoped to the family precisely to test Class-C family-extension readiness; the answer is NO. Interpolating now would extrapolate from one member to a family where 2 of 4 lack the field — and the natural next step (family-wide row-sourced range, the Aura of Life / Circle of Power / Holy Aura "30-foot Emanation" copy faces) would FABRICATE a range for the Vitality/Life rows, violating B5-13 (no silent fallback / no fabricated values) unless `public/data` migrates first — which requires an owner ruling (Data Authority law; data is READ-ONLY in this pass).
3. **Interpolation is not output-neutral for data-hole rows.** Today a corrupt Aura of Purity row (effects faces missing) drops the effects sentence but keeps the FULL base including "within 30 feet". If the range became row-sourced, a row lacking `auraRange` would also have to drop the range claim (keeping a static 30 there would be fabrication), so the base copy would need restructuring and the data-hole output would change — a behavior change beyond "source of truth, not output" for that row class, needing its own adjudication.
4. **No live fabrication risk from the missing faces:** there is NO Aura of Vitality picker face in `CreatureTargetPopups.jsx` (its lane is the cast gate/latch, not a creature-target popup); the Aura of Life picker's static "30-foot Emanation" copy is book-true and untouched.

## Fix

**NONE (keep-with-evidence, per the verdict rule — "do not force").** Zero code edits; `CreatureTargetPopups.jsx` and its test are byte-untouched by this pass. The static copy stands as the honest face until the family authoring question is adjudicated at the data level.

## Pins

No new pins (no code change). The EXISTING pins remain the regression controls any future interpolation must preserve:

- `CreatureTargetPopups.aura-of-purity-copy.test.jsx` — healthy-row byte-identity control (`:54-58`: production row → book-true sentence), data-hole loud-refusal (`:76-97`), variant-row follow-the-data (`:60-74`), lazy idle-render contract (`:114-118`). Nothing deleted, nothing weakened.

## RAW verification numbers (baseline — keep-with-evidence face is green at current bytes)

```
$ npx vitest run src/components/char-sheet/char-spells/CreatureTargetPopups.aura-of-purity-copy.test.jsx
 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  00:56:28
   Duration  396ms

$ npx eslint src/components/char-sheet/char-spells/CreatureTargetPopups.jsx src/components/char-sheet/char-spells/CreatureTargetPopups.aura-of-purity-copy.test.jsx --max-warnings 0
ESLINT CLEAN (exit 0)
```

## Follow-ons (report, don't touch)

1. **Data-migration precondition for any future interpolation (owner ruling required):** making `auraRange` a family invariant — adding numeric `automation.auraRange: 30` to the 2024 Aura of Vitality + Aura of Life rows (and harmonizing Vitality's `automation.range: "30-foot emanation"` string) — is a `public/data/**` change needing an owner ruling under the Data Authority law. Once ruled + migrated, the S19-idiom interpolation on the Aura of Purity face (and possibly the Emanation-copy faces) becomes dispatchable as Class C, with the byte-identity pin above as the regression control.
2. **Aura of Twilight absent from BOTH spell files** — data-completeness observation, outside S110's scope.
3. **In-flight lane notes (no action taken):** `public/data/2024/spells.json` carries an uncommitted in-flight `casting_time: "Action"` insertion on the Aura of Vitality row (S59 family, another lane) — outside the `automation` block, census results unaffected; `auraOfPurityHandler.js/.test.js` are modified in the working tree by another lane — none of these touch the picker face or the census. #1201 lanes (signatureSpellsHandler.js, SavantHandler.js) untouched.
