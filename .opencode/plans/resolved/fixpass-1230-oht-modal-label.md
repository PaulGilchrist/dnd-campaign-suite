# fixpass#1230 — OpenHandTechniqueModal chooser-label alignment (S196)

**Queue item:** S196 (.opencode/plans/test-maintain-bugs.md) — display honesty,
item-29=A principle: the display shows what the source wrote.
**Lane:** #1026 follow-on via #1216 (the 5e no_reactions te row is now LIVE for
this lane; the 2024 lane byte-identical).
**Fence honored:** edited ONLY `OpenHandTechniqueModal.jsx` +
`OpenHandTechniqueModal.test.jsx`. No in-flight lane files touched (#1228 /
#1229 fences intact). Code-only lane — no campaign data touched.

## Census (current bytes; the queue cites are SESSION-34 era — drift verified)

Cite mapping: queue `:157` (chooser label) → current **:162**; queue `:159`
(dead no_reactions branch) → current **:164**; test pin `:129` → current
it.each rows **:131** (addled) / **:133** (no_reactions). All three cites
confirmed against current bytes before editing.

### The label faces per ruleset (pre-fix)

The chooser map (was :158-164) mapped option `effect` → description string:

| effect | pre-fix label | disk source per ruleset | verdict |
|---|---|---|---|
| `push_15ft` | 'Push 15 ft away (STR save)' | classes.json:7010-7013 / 2024:6800-6803 — IDENTICAL both rulesets | ruleset-neutral, correct |
| `prone` | 'Gain Prone condition (DEX save)' | classes.json:7014-7018 / 2024:6804-6808 — IDENTICAL both rulesets | ruleset-neutral, correct |
| `addled` | **'Cannot make Opportunity Attacks'** | 2024 book (2024/classes.json:6789): "The target can't make Opportunity Attacks until the start of its next turn." · 2014 book (classes.json:7000): "It can't take reactions until the end of your next turn." | **DEFECT — hardcoded 2024 copy for BOTH rulesets** |
| `disadvantage_next_attack` | 'Disadvantage on next attack roll' | NO OHT source writes this option (see follow-on 1) | dead-on-disk, NOT queue-flagged — report only |
| `no_reactions` | "Can't take Reactions until start of your next turn" | NO OHT source writes this option (see dead-branch census) | **DEAD branch** |

**Both rulesets rendered 'Cannot make Opportunity Attacks' for the Addle
option today.** Where the 2024 copy diverges from what the 5e lane now writes:
#1026 (ledger #25, owner DECIDED) landed in `openHandTechniqueHandler.js` —
the addled branch (:172-213) computes `grantsNoReactions =
playerStats.rules !== '2024'` (strict-check idiom; falsy → 5e per
rulesFactory.js:27) and `applyOpenHandEffect` (:309-321) appends a REGISTERED
`no_reactions` te row (duration `until_end_of_next_turn` — the 2014 book
window) ALONGSIDE the OA rider row; the 5e effectCopy is the 2014 book copy
("can't take reactions until the end of X's next turn"). Landed pins:
`openHandTechniqueHandler.addled.test.js` (:105 5e rider+no_reactions, :147
2024 byte-identical, :176 falsy→5e, :221 real-disk Addle all-three). The 5e
chooser label under-reported: it showed only the OA face and hid the now-live
reaction denial.

### The dead-branch census (why :164 was dead — and stays dead after alignment)

The branch fires on `opt.effect === 'no_reactions'` — an OPTION whose effect
field is `no_reactions`. Options arrive via
`action.automation?.options || action.options || []`. Producer census:

- The ONLY producers of `open_hand_technique` actions are the two disk class
  feature rows — `public/data/classes.json:6997-7024` and
  `public/data/2024/classes.json:6788-6814` — each carrying EXACTLY three
  options: Addle (`addled`), Push (`push_15ft`), Topple (`prone`). No
  `no_reactions` option exists in either ruleset.
- `automationInfoBuilder/attack.js:176` builds an info popup (no options);
  `bonusAttacksHandler.js:926` reads the feature for the flurry host (synthesizes
  no options). No code path constructs a `no_reactions` OHT option.
- The 5e reaction denial (#1026) rides the ADDLED option: the handler appends
  the no_reactions te row inside the addled branch — the OPTION's effect stays
  `addled`. **The aligned 5e label therefore does NOT make the standalone
  branch live** (the alignment edits the addled branch; the standalone branch
  still requires an option shape no source writes).
- `public/data/2024/spells.json:12035`'s `no_reactions` is a spell
  `status_effects` row (Slow-family), not an OHT option — the modal opens only
  via the `open_hand_technique` automation (`openHandTechniqueHandler.js`
  `handle()` :44-56).
- Bonus defect in the deleted copy: its window was WRONG for any face —
  "until start of your next turn" vs the 2014 book / te-row duration
  `until_end_of_next_turn` ("end of your next turn").

**Verdict: genuinely dead → DELETE + honest pin handling** (recorded below).

## Fix

`OpenHandTechniqueModal.jsx` (2 edits):

1. **Ruleset-aligned Addle label** — added the handler's strict-check idiom
   verbatim at the top of the component (`const grantsNoReactions =
   playerStats.rules !== '2024';` — the same playerStats object the handler
   reads; host threading verified: CharActionModals spreads the handle()
   payload / `flurryTarget.playerStats`, both carry `.rules`):

   ```jsx
   if (opt.effect === 'addled') effects.push(grantsNoReactions
       ? 'Cannot take Reactions until the end of your next turn'
       : 'Cannot make Opportunity Attacks');
   ```

   - **5e** (rules `'5e'` OR falsy — canonical default): 'Cannot take
     Reactions until the end of your next turn' — the 2014 book copy the
     source wrote (classes.json:7000 verbatim), window matching the te row's
     `until_end_of_next_turn` duration and the handler's 5e effectCopy family.
     The reaction denial subsumes the OA denial under 2014 rules (an OA IS a
     reaction), so no honesty gap; the OA rider + Addled condition still
     enforce and badge downstream.
   - **2024**: 'Cannot make Opportunity Attacks' — **byte-identical control**
     (unchanged; the 2024 book face the lane grants exactly).
2. **Deleted the dead `no_reactions` label branch** with an in-place note
   recording the verdict. No fallback/compat branch added (no-legacy law);
   `playerStats.rules` read without optional chaining (mirrors the handler —
   no silent-fallback shape).

## Pins flipped / added (strongest form — zero tests deleted)

`OpenHandTechniqueModal.test.jsx`:

- **FLIPPED** it.each `['addled', /Cannot make Opportunity Attacks/]` →
  `['addled', /Cannot take Reactions until the end of your next turn/]` —
  default props carry NO rules field → the canonical 5e face; the old pin
  asserted the hardcoded-2024 defect under falsy rules.
- **FLIPPED** it.each `['no_reactions', /Can't take Reactions until start of
  your next turn/]` → `['no_reactions', null]` — **honest pin handling for
  the proven-dead branch** (deleted-pin record: the old assertion pinned the
  deleted branch's fabricated copy; the row is NOT deleted — it now pins the
  honest absence: name-only render, no em-dash description. Mutant-
  discriminating: re-adding the branch with ANY copy fails this row, since the
  null branch asserts `queryByText(/—/)` is absent).
- **ADDED** `describe('Addle chooser label — ruleset alignment')` — 3 tests:
  1. 5e explicit (`rules: '5e'`): EXACT copy assertion —
     `getByText('— Cannot take Reactions until the end of your next turn')`
     + `queryByText(/Cannot make Opportunity Attacks/)` absent.
  2. 2024 control (`rules: '2024'`): byte-identical
     `getByText('— Cannot make Opportunity Attacks')` +
     `queryByText(/Reactions/)` absent.
  3. falsy rules → 5e face (rulesFactory.js:27 canonical default — mirrors
     the handler's falsy pin family).

Controls untouched and green: #1026's landed Addle pins
(`openHandTechniqueHandler.addled.test.js`), the sibling
`openHandTechniqueHandler.test.js`, `ChooserModalFooter.labels.test.jsx`
(renders the REAL modal — push_15ft face, ruleset-neutral, unaffected),
`useModalHandlers-flurry.test.js` (host lane), and the four CharActionModals
modal controls (all mock the modal).

## RAW vitest numbers

```
$ npx vitest run src/components/char-sheet/modals/OpenHandTechniqueModal.test.jsx
 Test Files  1 passed (1)
      Tests  29 passed (29)
   Duration  732ms

$ npx vitest run src/services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.addled.test.js \
    src/services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.test.js \
    src/components/char-sheet/modals/shared/ChooserModalFooter.labels.test.jsx \
    src/components/char-sheet/useModalHandlers-flurry.test.js
 Test Files  4 passed (4)
      Tests  63 passed (63)
   Duration  711ms

$ npx vitest run src/components/char-sheet/CharActionModals.async-confirm-handlers.test.jsx \
    src/components/char-sheet/CharActionModals.modal-closes.test.jsx \
    src/components/char-sheet/CharActionModals.handler-callbacks.test.jsx \
    src/components/char-sheet/CharActionModals.charger-resume.test.jsx
 Test Files  4 passed (4)
      Tests  15 passed (15)
   Duration  1.02s

$ npx eslint src/components/char-sheet/modals/OpenHandTechniqueModal.jsx \
    src/components/char-sheet/modals/OpenHandTechniqueModal.test.jsx --max-warnings 0
( clean — no output, exit 0 )
```

## Follow-ons (report, don't touch)

1. **`disadvantage_next_attack` label branch (now :178) is ALSO dead-on-disk**
   — same census class as the deleted no_reactions branch: no OHT source writes
   that option (disk OHT rows are Addle/Push/Topple in both rulesets;
   `public/data` hits for `disadvantage_next_attack` — 2024/classes.json:6530
   `alsoInflicts`, 2024/maneuvers.json:34 `reactionEffect`, 2024/races.json:595,
   monsters.json:26216 `hit_target_effect` — are all OTHER lanes). NOT flagged
   by S196 → left untouched per fence discipline; candidate for a future
   dead-face item if the owner wants the family swept.
2. **Pre-existing inline styles in the modal** (:170 list wrapper, :185 label,
   :191 radio — `style={{...}}` literals) predate this item and conflict with
   the project no-inline-style law; out of S196 scope, left untouched.
3. The 2014 disk row's option NAME is 'Addle' while the 2014 BOOK's third
   option copy is the reactions line — the app authors the 2024-style name for
   the 2014 face (data-side observation; #1026's owner ruling already settled
   the lane shape, so no action proposed).
