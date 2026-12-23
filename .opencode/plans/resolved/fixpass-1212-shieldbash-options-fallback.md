# fixpass#1212 — S187 ShieldBashChoiceModal fabrication-shaped options fallback

**Queue line:** S187 — ShieldBashChoiceModal fabrication-shaped options fallback [#1208 follow-on 3] (Class A census-first)
**Target:** `src/components/char-sheet/modals/ShieldBashChoiceModal.jsx:40` —
`action?.options?.length ? action.options : [{ name: 'Push' }, { name: 'Prone' }]`
**Verdict:** **KEEP-WITH-EVIDENCE — BOOK-TRUE / LOAD-BEARING default (B5-13 pinned-intentional-contract exclusion). ZERO EDITS.**
**Date:** 2026-12-23 · fixpass#1212 · leaf executor (no subagents)

---

## Census

### What is Shield Bash in this app

A **book feature**: the 2024 General Feat **Shield Master**'s "Shield Bash" benefit (2024 PHB). The ONLY
Shield Bash row in the rule data is `public/data/2024/feats.json:2644-2673` — benefit row at :2659-2672,
automation face:

```json
"automation": {
  "type": "attack_rider",
  "trigger": "melee_hit_with_shield_equipped",
  "effect": "push_or_prone",
  "saveType": "STR",
  "saveDcExpression": "8 + STR modifier + proficiency_bonus",
  "distance": "5 ft",
  "oncePerTurn": true,
  "requiresShield": true,
  "casting_time": "1 action"
}
```

`push_or_prone` appears in **exactly ONE** place across all of `public/data/**` (feats.json:2665 — grep-verified).
No 5e/2014 row exists: `melee_hit_with_shield_equipped` matches only this row; the `hasOldStyle` branch
(`shieldBash.js:91-93`, requires that trigger + `options?.length > 0`) is reachable only by a custom
character-authored rider (acknowledged in the resolver comment at `shieldBash.js:45-47`).

The Gladiator monster's "Shield Bash" action (`public/data/monsters.json:32516-32525`) is a **text-only GM
monster action with ZERO automation** (save_dc/save_type/save_effect prose fields only) — it never reaches
ShieldBashChoiceModal: all three mount hosts are player char-sheet components.

### Which rows/producers reach the modal

The modal mounts from `shieldBashModal` state at exactly three hosts (grep-verified — no other consumers):

- `CharActionModals.jsx:217-226` (UnarmedTechniqueHostModals)
- `CharReactions.jsx:453-459` (ResumeFamilyPauseModals)
- `char-spells/CharSpells.jsx:482-491`

Exactly **two producer lanes** feed that state, and BOTH always author non-empty `options`:

**Lane 1 — the step lane (the LIVE producer of observed rows).**
`shieldBash.handler` (`src/services/combat/steps/features/shieldBash.js:81-217`). On a failed STR save it
returns the modal payload with the choice set **hardcoded inline** (`shieldBash.js:201-207`):

```js
action: {
  name: 'Shield Bash',
  options: [
    { name: 'Push', effect: 'push', value: 5 },
    { name: 'Prone', effect: 'prone' },
  ],
},
```

The row's own options are NOT forwarded — the set is synthesized by the lane, always length 2.
Consumed via the pipeline pause `_modalProps`: hook seam `useAttackDamageResolution.js:1326-1327`
(`setModalState({ shieldBashModal: paused._modalProps })`) and standalone seam `:457-458` via
`buildShieldBashPayload` (`:398-409`, spreads `paused._modalProps` + wired onClose). The step itself is
mounted by `buildShieldBashRiderStep` (`attackRollPostDamage.js:772-784`, post-`damage:applied` seam).
→ `action.options.length === 2` at the modal. **Fallback unreachable.**

**Lane 2 — the automation handler lane (feature-row/router).**
`attackRiderHandler.handle` (`src/services/automation/handlers/combat/attackRiderHandler.js:281-294`):
`options = auto.options || []` then `expandPushOrProneOptions(auto, options)` (`:226-240`, applied at `:285`).
`handleShieldBash` (`:129-220`) is reachable ONLY when `auto.effect === 'push_or_prone' && auto.oncePerTurn &&
auto.trigger` — under that gate the expansion GUARANTEES length ≥ 1: authored non-empty options pass through
verbatim; empty options on a `push_or_prone` row expand to a **Prone-only** set
(`[{ name: 'Prone', effect: 'prone', saveType, saveDc, saveAbility }]`). The payload
(`modalName: 'shieldBash'`, `:204-219`) routes via `dispatchAutomationResult` → `modalMap.shieldBash =
simpleModal('shieldBashModal')` (`useCharActionsAutomation.js:321-323`, `:392`) → the same CharActionModals
host. The Prone-only expansion is a **pinned intentional contract**
(`attackRiderHandler.save-flow.test.js:180-202` — "empty authored options expand into the Prone chooser
option (expandPushOrProneOptions, pinned nowhere else)").
→ `action.options.length ≥ 1` at the modal. **Fallback unreachable.**

### Do healthy rows author options?

The DATA row never authors options — and that is the **healthy shape**, not corruption: the 2024 Shield
Master row's automation face has no `options` field (feats.json:2662-2672, complete face quoted above).
Options are **lane-synthesized, not data-sourced**. Both lanes synthesize a non-empty set on every reachable
path. Therefore the premise of the corrupt-only branch ("healthy rows author options; fallback fires only on
corrupt/missing rows") does not hold at the data level: there is no "corrupt row" state for this feature's
options — a row without options IS the healthy shape, and no producer ever passes missing/empty options to
the modal. The fallback's only actual exercisers are the modal's own unit tests (base-props fixture,
`ShieldBashChoiceModal.test.jsx:17-25` — `action: { name: 'Shield Bash' }`, no options).

### Game-value reach if the fallback fired (hypothetical trace)

`applyShieldBashEffect` (`shieldBash.js:224-345`) **never reads `action.options`** — it branches on the
`chosenOption` NAME with hardcoded book-true effects:

- `'Push'` → targetEffects row `{ effect: 'push', value: 5, duration: 'instant' }` (`:245-254`) + `ability_use` "pushed 5 ft."
- `'Prone'` → targetEffects row `{ effect: 'prone_and_push', value: 5, ... }` + `addCondition(prone)` (`:262-326`) + `ability_use`
- `'skip'` → no effect write, no use consumed (`:235-243`)

The modal's options drive **display only** (radio names + effect copy); the effect writes are name-driven and
hardcoded. A confirmed fabricated set produces EXACTLY the same game state as the authored set — the fallback
cannot fabricate game value beyond the feature's definition. The modal's only options-read is copy derivation
(`opt.name`, `opt.value` at `:41-46`); `opt.effect` is never read.

### Divergence census (the "laundering" question)

The task's framing: a book-true default is "still B5-13 fabrication-shaped, but the census must show whether
the authored rows ever diverge." Census answer — **authored sets never diverge from the fallback in game
value**:

- **Lane 1 authored set** `[{Push, effect:'push', value:5}, {Prone, effect:'prone'}]` vs fallback
  `[{Push}, {Prone}]` + `RAW_PUSH_FEET = 5`: identical rendered copy ("Push target 5 feet away from you" /
  "Target gains Prone condition") and identical name-driven effects. The authored `effect` fields are never
  read by the modal. **Zero behavioral divergence.**
- **Lane 2 authored set**: authored passthrough (custom rows) or Prone-only expansion. The Prone-only shape
  diverges from the book's "your choice" — but that divergence is **producer-side**
  (`expandPushOrProneOptions`) and the fallback is NOT involved (the expansion guarantees length ≥ 1, so the
  fallback never fires in Lane 2). See follow-ons (a).

---

## Book / feature-text cite

**2024 PHB Shield Master — Shield Bash benefit**, verbatim from `public/data/2024/feats.json:2660` (the repo's
own book-text carrier):

> "If you attack a creature within 5 feet of you as part of the Attack action and hit with a Melee weapon,
> you can immediately bash the target with your Shield if it's equipped, forcing the target to make a Strength
> saving throw (DC 8 plus your Strength modifier and Proficiency Bonus). On a failed save, **you either push
> the target 5 feet from you or cause it to have the Prone condition (your choice)**. You can use this benefit
> only once on each of your turns."

The feature's choice set is **exactly {Push (5 feet), Prone}** — the only book-true set that exists for this
feature. The fallback `[{ name: 'Push' }, { name: 'Prone' }]` + `RAW_PUSH_FEET = 5` (`ShieldBashChoiceModal.jsx:39-40`)
renders precisely that set and copy. There is no divergent book-true value the fallback could launder: the
invented value IS the book value. The modal's own design comment (`:33-38`) documents this as the
"rules-defined fallback" with the data cite (the comment's line refs `feats.json:2633/:2646` and
`shieldBash.js:158` are stale drift — the cites are real at current bytes: feats.json:2660 text,
shieldBash.js:203-206 options).

---

## Verdict

**KEEP-WITH-EVIDENCE — BOOK-TRUE / LOAD-BEARING default. Zero edits.**

Reasoning (each leg census-proved above):

1. **Book-true content.** The fallback renders the feature's complete, only book-defined choice set
   {Push 5 ft, Prone} — the B5-13 concern (app inventing a value that contradicts the book, the petrification
   precedent) is structurally inapplicable: there is no book-contradicting value available to fabricate.
2. **Zero game-value reach.** `applyShieldBashEffect` ignores `action.options` entirely; effect writes are
   name-driven and hardcoded book-true. Options are display-only. The fallback cannot mislead game state.
3. **Pinned intentional contract — the B5-13 exclusion.** "Pinned intentional contracts are EXCLUDED (report
   them)." This one is documented in code as the rules-defined default with a data cite (`:33-38`) and pinned
   by two tests that call it "the honest middle" (`ShieldBashChoiceModal.test.jsx:242-263`) and by the
   base-props render pin (`:48-72`).
4. **No authored-row divergence.** Lane 1's authored set is behaviorally identical to the fallback; Lane 2's
   Prone-only divergence is producer-side and fallback-uninvolved. The laundering risk (a silent default
   masking a divergent authored value) is void — the census shows nothing to launder.
5. **The corrupt-only branch's premise fails.** Data rows never author options (no options field exists in
   this feature's healthy data shape); both producer lanes always synthesize non-empty options. The fallback
   is not a corrupt-row repair branch — it is an unreachable-from-producers display default that can only
   render the book set. Guarding it would convert a hypothetical producer-regression scenario from
   book-true display into a refusal dead-end (the save already resolved; the chain is paused on the modal;
   the player is owed the book's "your choice"), while protecting nothing — the writes are hardcoded anyway.

The fallback is unreachable from every current producer, but it is NOT dead code to delete: it is the modal's
documented default contract, exercised by its own test suite's base lane, and the only thing between a
hypothetical malformed mount and a book-true player experience.

---

## Fix

**None — keep-with-evidence.** Per the fence ("ONLY on a proven-fabrication verdict"), no file was edited.
The census proves the fallback is book-true with zero game-value reach, landing the keep branch.

---

## Pins (strongest form for the keep verdict)

The falsifiers for this verdict already exist at strongest form — they pin BOTH faces (the fallback default
and the authored-options face), so any drift from book-true fails a test:

1. **`ShieldBashChoiceModal.test.jsx:48-72`** — base-props (no options) renders exactly the two book radios
   (`Push Goblin 2` / `Prone Goblin 2`) + "Push target 5 feet away from you" + "Target gains Prone condition".
   *Falsifier:* deleting the fallback or changing `RAW_PUSH_FEET` to any non-book value fails this test.
2. **`ShieldBashChoiceModal.test.jsx:242-263`** — "derives Push copy from caller action.options value, falling
   back to the RAW 5 feet": authored `value: 10` renders "Push target 10 feet" and the 5-feet copy is absent.
   *Falsifier:* breaking the options passthrough fails this test.
3. **`shieldBash.test.js:352-370`** — the healthy-row byte-identity control for Lane 1: the step's failed-save
   payload pins the authored options `[{name:'Push',effect:'push',value:5},{name:'Prone',effect:'prone'}]`
   verbatim. *Falsifier:* any change to Lane 1's authored set fails this test.
4. **`attackRiderHandler.save-flow.test.js:180-202`** — Lane 2's expanded-Prone chooser payload pinned
   byte-exact ("pinned nowhere else" per the test's own comment).

No new pins added (verdict is keep; the fence forbids edits without a proven-fabrication verdict, and the
existing pins are already the strongest form).

---

## RAW vitest numbers

Scoped evidence run at current bytes (zero edits — the lane's census contracts + the file in question):

```
npx vitest run src/components/char-sheet/modals/ShieldBashChoiceModal.test.jsx \
               src/services/combat/steps/features/shieldBash.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.save-flow.test.js

 Test Files  3 passed (3)
      Tests  60 passed (60)
   Start at  01:39:59
   Duration  979ms (environment 53%, transform 15%, tests 12%, setup 10%, import 9%)
```

```
npx eslint src/components/char-sheet/modals/ShieldBashChoiceModal.jsx \
           src/components/char-sheet/modals/ShieldBashChoiceModal.test.jsx --max-warnings 0
→ ESLINT CLEAN (0 warnings)
```

---

## Follow-ons (report, don't touch — outside the S187 fence)

- **(a) Lane 2's Prone-only expansion drops the book's Push choice.**
  `attackRiderHandler.js:226-240` `expandPushOrProneOptions` expands an optionless `push_or_prone` row to a
  **Prone-only** set, but the book text says "you either push the target 5 feet from you or cause it to have
  the Prone condition (**your choice**)" — Lane 2's chooser for the 2024 Shield Master row offers only Prone,
  while Lane 1 (the live sheet-attack producer) offers both. Pinned intentional
  (`save-flow.test.js:180-202`), producer-side, and the fallback is not involved — but it is a book-divergent
  authored set worth an owner ruling (is Lane 2's Shield Master dispatch reachable in production UI at all?
  the automation registry routes `attack_rider` rows there via `automation/index.js:39`).
- **(b) Lane 1 hardcodes the modal options regardless of row-authored options.**
  `shieldBash.js:201-207` always sends the hardcoded [Push 5, Prone] set even for a custom old-style row that
  authored different options (the `hasOldStyle` gate reads `options?.length > 0` but the payload ignores them).
  No live divergence (no repo-data row authors options; the class is custom character-authored riders only).
- **(c) `applyShieldBashEffect` name-branch fallthrough copy.**
  `shieldBash.js:334-344`: a `chosenOption` that is neither 'skip'/'Push'/'Prone' falls through to the
  "has Prone condition" popup description WITHOUT any Prone effect write (both effect legs skip). Unreachable
  from repo data (both lanes only ever produce Push/Prone names; Lane 2 passthrough of a custom row's options
  is the only theoretical entry). Observation from the census trace only.
- **(d) Stale line cites in the modal's design comment** (`ShieldBashChoiceModal.jsx:33-38`:
  `feats.json:2633/:2646` → current text at :2647/:2660; `shieldBash.js:158` → current options at :203-206).
  Cosmetic; the cited content is real. Not edited (fence).

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read-verified this pass (the fallback
  exists at `ShieldBashChoiceModal.jsx:40` exactly as queued).
- Fence honored: zero files edited (keep verdict ⇒ no fix authorized). `public/data/**` read-only census only.
  No campaign data touched (code-only lane). Git read-only (no commands needed this pass).
- In-flight lanes untouched: no `confirm-payloads.test.js`/sibling fixture files (#1210), no
  `resolveGatedSpellLevel` modal files (#1211).
