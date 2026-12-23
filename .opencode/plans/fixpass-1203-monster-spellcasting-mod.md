# fixpass #1203 — S121 monsterSpellcastingMod derive-from-row

**Queue line:** S121 — monsterSpellcastingMod derive-from-row [item 30=A] (owner-ruled 2026-12-22):
MonsterCardModal.jsx:1903 hardcodes WIS — an INT-casting monster's Counterspell check reads WIS in
production [the INT face is test-injected only]. Derive the ability from the row's authored casting
face; bounded fix + strongest-form pins.

**Verdict: FIXED.** Hardcode verified at current bytes (:1903–1905, no drift from the #1174 cite),
replaced with a validate-first derivation from the row's AUTHORED casting face + a loud missing-face
refusal. Data half: **none-needed** (census: zero rows lack a face). 15 new pins + 137 scoped
existing tests pass; lint clean; no-timers guard OK.

---

## 1. Locate (verify-first at current bytes)

- `src/components/encounter/MonsterCardModal.jsx:1903-1905` (pre-fix bytes):
  ```js
  function monsterSpellcastingMod(monster) {
    return Number(monster?.ability_score_modifiers?.wis) || 0;
  }
  ```
  No drift from the :1903 cite. Two silent-fabrication defects in three lines: the **WIS hardcode**
  (wrong ability for every non-WIS caster) and the `|| 0` (fabricates +0 when the face is absent —
  B5-13 class).
- Consumer trace: sole call site `:3146` `const spellAbilityMod = monsterSpellcastingMod(monster)` →
  `deps.spellAbilityMod` (:3161) → `resolveMonsterGatedReaction` → `resolveMonsterCounterspell`
  (MonsterCardHelpers.js:3087 `Number(deps.spellAbilityMod) || 0` → `resolveCounterspellCheck`).
  Grep across `src/`: **no other consumer** — the Counterspell check (MA-0013) is the only lane that
  reads the mod. Other gated reactions (feather_fall, parry, heal, …) ignore the dep.
- Production falsifier confirmed in data: the Arcanaloth's Counterspell row (At Will) + its
  Spellcasting row ("using **Intelligence** as the spellcasting ability", INT 20 → +5, WIS 16 → +3)
  → production read WIS **+3** where the book's check is INT **+5**. The helper tests inject
  `spellAbilityMod` directly (gated-reaction.test.js:187 `spellAbilityMod: 4`; ma0314 archmage test
  comment: "the archmage's INT +5" injected) — confirming the queue's "[the INT face is
  test-injected only]".

## 2. Census — what the monster rows author (public/data/monsters.json, READ-ONLY)

Shape: NO top-level `spellcasting_ability` on any monster row (0/636). The face is authored on the
**Spellcasting master action row** (110 monsters, 1 row each) in one of two forms:

| Face source | Rows | Share | Example |
|---|---|---|---|
| Structured `spellcasting_ability` field | 37 | 34% | Bone Naga → "Intelligence" |
| Prose "using X as **the** spellcasting ability" | 70 | 64% | Aberrant Cultist → "Wisdom" |
| Prose "using X as spellcasting ability" (no "the") | 1 | 1% | Planetar → "Charisma" |
| Prose "Its spellcasting ability is X" | 1 | 1% | Archlich → "Intelligence" |
| **NO face (gap)** | **0** | **0%** | — |

Face mix across the 110: **Charisma 49 · Wisdom 35 · Intelligence 23 · Constitution 1**
(Elemental Cataclysm — the lone CON face). No structured-vs-prose conflicts anywhere (verified:
0 rows where the two forms disagree).

Separately, 11 non-master rows carry a structured `spellcasting_ability` (innate/reaction rows:
Doppelganger Read Thoughts, Ghost Ethereality, Fiend Cultist Hellish Rebuke, Githzerai Psionic
Defense ×3, Ice Devil Ice Wall, Ice Mephit Fog Cloud, Imp/Quasit/Sprite Invisibility) — irrelevant
to the Counterspell lane (those rows never defer to "Spellcasting"); noted for completeness.

**The Counterspell lane's actual consumers** — exactly 4 monsters author a `counterspell` reaction
(the only rows that reach the mod):

| Monster | Reaction row | Spellcasting face (authored) | Old hardcode read | Correct value |
|---|---|---|---|---|
| Aberrant Cultist | Counterspell (2/Day) | prose Wisdom | WIS +4 | WIS +4 — **unchanged** |
| **Arcanaloth** | Counterspell (At Will) | prose **Intelligence** | WIS +3 ✗ | **INT +5** ← production falsifier |
| Archmage | Protective Magic (3/Day) | prose **Intelligence** | WIS +2 ✗ | **INT +5** |
| Arch-hag | Tongue Twister (At Will) | prose **Charisma** | WIS +4 ✗ | **CHA +7** |

All four reaction rows defer explicitly: "using the same spellcasting ability as **Spellcasting**" —
the derivation source is the monster's Spellcasting master row.

## 3. Book cites (multi-source derivation verification)

1. **SRD 5.1, Counterspell** (media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf): "If it is
   casting a spell of 4th level or higher, **make an ability check using your spellcasting ability**.
   The DC equals 10 + the spell's level." — the check uses the COUNTER's own spellcasting ability;
   ability modifier only, no PB (SRD ability-check rules + RAICS consensus).
2. **SRD 5.1, Spellcasting Ability sections**: "Spell save DC = 8 + your proficiency bonus + your
   [class] ability modifier. Spell attack modifier = your proficiency bonus + your [class] ability
   modifier." — ONE named ability drives both the DC and the spell attack.
3. **MM stat-block convention** (archmage blocks, e.g. 5esrd.com/database/creature/afya-archmage;
   Monster Manual Expanded III archmage): "Spellcasting. The archmage is a 20th-level spellcaster.
   **Its spellcasting ability is Intelligence (spell save DC 18, +10 to hit with spell attacks)**" —
   arithmetic confirms the derivation: DC 18 = 8 + PB 5 + INT 5; attack +10 = PB 5 + INT 5.
4. **The app's own rows** (census §2): the Counterspell reaction rows defer to "Spellcasting", and
   the Spellcasting rows author the face (structured or prose). The derivation reads exactly the
   face the row authors — book-consistent with 1–3.

## 4. Fix (MonsterCardModal.jsx — fence-respecting, bounded)

Retired the hardcode; replaced in-place (:1903 region):

- **`monsterSpellcastingAbility(monster)`** (new, exported test seam): finds the monster's
  `Spellcasting` master row → reads the authored face — structured `spellcasting_ability` first,
  else prose `/using (\w+) as (?:the )?spellcasting ability/i` (covers the Planetar no-"the"
  variant), else `/spellcasting ability is (\w+)/i` (covers the Archlich form) → maps via the
  existing `toAbbr` → validates against the six canonical keys (unknown names → null, no fabricated
  substring key). No master row / no face / unknown name ⇒ **null**.
- **`monsterSpellcastingMod(monster)`** (rewritten, exported): derived key →
  `ability_score_modifiers[key]`; missing/non-finite modifier ⇒ **null**. The `|| 0` fabrication is
  dead. A derived face with modifier 0 is an honest authored value (+0 rolls, does not refuse).
- **`refuseMonsterCounterspellNoCastingFace`** (new): the B5-13 refusal face — loud `console.error`
  + honest GM popup (`mc-prerequisite-refusal` class, reusing the file's refusal precedent) +
  audit row in the helper's existing stamp family (`type: 'automation'`,
  `automationType: 'counterspell_refused'`, `no_casting_face` reason, "Zero spend, no roll").
  Shape mirrors `refuseMonsterSpellAttack` (:1993 region).
- **`handleGatedReaction` guard**: `def.effect === 'counterspell' && spellAbilityMod == null` ⇒
  refuse loudly and return BEFORE the resolver runs — zero spend, no roll, zero game-state writes.
  The stale `d20+WIS` comment at the call site corrected to `d20+spellcasting mod`.
- Both new exports carry the file's established per-export
  `// eslint-disable-next-line react-refresh/only-export-components` pragma (the pattern all 28
  existing test-seam exports in this file use — verified the file is otherwise lint-clean at HEAD).

Behavior change is confined to the Counterspell lane: WIS casters byte-identical (Aberrant Cultist
+4); INT/CHA casters now read their authored face; faceless rows refuse instead of fabricating.
MonsterCardHelpers.js (out of fence) untouched — its `Number(deps.spellAbilityMod) || 0` is now
unreachable with null on the counterspell path (the modal guard returns first).

## 5. Data half — NONE NEEDED

Census §2: **110/110 Spellcasting rows author a face** (zero gaps) — every Counterspell-lane
monster (all 4) has a derivable prose face. No data authoring required, so the standing
owner data-authorization (2026-12-22) and cold-disk discipline were not consumed. Server probe on
:80 returned 000 (down) at fix time — moot, no data edit was authored. Planetar's no-"the" prose
variant is covered by the parser, not a defect (the book uses neither app phrasing; the app's rows
are a paraphrase convention — see follow-ons).

## 6. Pins (added — nothing deleted)

New file `src/components/encounter/MonsterCardModal.s121-spellcasting-mod.test.jsx` (15 tests):

1. **Production falsifier (wiring level)** — render the real Arcanaloth disk row, press the
   Counterspell chip → the resolver receives `deps.spellAbilityMod === 5` (INT), asserted
   `not.toBe` its WIS modifier (3). The value the production check reads, end-to-end.
2. **Derivation falsifiers** — Arcanaloth INT +5 (not WIS +3); Archmage INT +5 (not WIS +2);
   Aberrant Cultist WIS +4 (unchanged); Arch-hag CHA +7.
3. **Face-source coverage** — structured field (Bone Naga INT); structured-beats-prose precedence
   (no dataset conflict exists; precedence pinned); Planetar no-"the" prose; Archlich "ability is"
   prose.
4. **Honest absence (B5-13)** — no Spellcasting row ⇒ null; faceless row ⇒ null; unknown face name
   ("Frobnication") ⇒ null; face present but modifier key missing ⇒ null; derived modifier 0 ⇒
   honest 0 (not a refusal).
5. **Missing-face refusal face** — faceless monster + real Counterspell row: press ⇒ resolver never
   called, zero spend (no `monsterReactionUses` write), `console.error` fired, exactly one
   `counterspell_refused` audit row, GM popup contains "Counterspell Refused".

## 7. RAW vitest numbers

```
npx vitest run src/components/encounter/MonsterCardModal.s121-spellcasting-mod.test.jsx
 Test Files  1 passed (1)
      Tests  15 passed (15)
   Duration  931ms

npx vitest run <s121> <spellcasting> <base> <interaction> <helpers.gated-reaction>
 Test Files  5 passed (5)
      Tests  122 passed (122)
   Duration  1.25s

npx vitest run <barlgura> <unicorn> <bone-naga> <elemental-cataclysm> spellcasting renders
 Test Files  4 passed (4)
      Tests  15 passed (15)
   Duration  1.01s

npx eslint src/components/encounter/MonsterCardModal.jsx \
  src/components/encounter/MonsterCardModal.s121-spellcasting-mod.test.jsx --max-warnings 0
 → LINT_CLEAN (0 errors, 0 warnings)

node .opencode/plans/no-timers-guard.mjs
 → no-timers-guard: OK — 53 timer sites, all benign UI categories
```

Scoped only (per discipline — no full suite). Helper-side Counterspell suites
(gated-reaction/ma0300/ma0305/ma0314/ma1120) test MonsterCardHelpers.js, which was NOT touched;
gated-reaction.test.js was run as the lane-contract sanity check (passes).

## 8. Follow-ons (report — not touched, out of fence / owner short-list)

1. **[OWNER SHORT-LIST candidate — book-text boundary, MonsterCardHelpers.js, previously-adjudicated
   CLA-322 shape]** MA-0013's check boundary ("level <3 auto; ≥3 d20+mod vs DC 10+level",
   MonsterCardHelpers.js:1411-1416 comment + `resolveCounterspellCheck`) disagrees with SRD 5.1
   Counterspell: "**3rd level or lower**, its spell fails and has no effect. If it is casting a
   spell of **4th level or higher**, make an ability check…". The app checks 3rd-level spells that
   RAW auto-counters (test fixture: level-3 cast → check path). Out of fence this pass (helper file)
   and a prior adjudication (CLA-322 "dispel shape") — reporting for an owner ruling, not fixed.
2. **[INFORMATIONAL — data prose variance]** Planetar is the sole row of 110 whose prose drops "the"
   ("using Charisma as spellcasting ability"). Parser covers it; no book-text error either way (the
   MM uses "Its spellcasting ability is Charisma"; the app's phrasing is its own convention). No
   action proposed.
3. **[INFORMATIONAL]** MonsterCardHelpers.js:3084-3086 comment ("Aberrant Cultist WIS +4") remains
   accurate post-fix (WIS casters unchanged). No action.

## Files touched (fence audit)

- `src/components/encounter/MonsterCardModal.jsx` — fix (hardcode retired, derivation + refusal +
  guard added, stale comment corrected).
- `src/components/encounter/MonsterCardModal.s121-spellcasting-mod.test.jsx` — new pin file.
- No other file edited. In-flight lanes untouched (signatureSpellsHandler.js, SavantHandler.js,
  aura-range picker). No data file edited. Git read-only throughout.