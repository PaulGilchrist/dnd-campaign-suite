# Settlements editor corrupts string-shape `notableNPCs` rows (AI-draft shape)

## Summary
The Settlements editor assumes every `notableNPCs` entry is an object `{name, role, description}`, but the shipped AI-authoring schema authors settlement draft rows with `notableNPCs` as a **string list**. After a settlement draft is approved (AI designer is the natural producer; `draftActions.approveDraft` only strips the `draft` flag), the live row keeps the strings. The editor then renders those rows as fully BLANK name/role/description inputs (names silently invisible), and the first edit of such a row saves a character-indexed corrupted object (`{0:'O',1:'l',…,'name':'Brenna'}`) to disk — destroying the original name text.

## Steps to reproduce
1. In `test-campaign`, seed a settlement row in the exact AI-schema draft shape (simulates the designer's disk write from `server/services/ai/authoring/apply.js`, schema `notableNPCs: STRING_LIST` from `entitySchemas.js:93`):
   `PUT /api/campaigns/test-campaign/settlements/RunR%20StrShape` with body
   `{"name":"RunR StrShape","size":"village","description":"probe","services":["blacksmith"],"notableNPCs":["Oldhem the Ferryman","Mastrun Brennor"],"rumors":["x"],"draft":true}` → 200.
2. GM tab (localhost): sidebar **Drafts** → the `RunR StrShape` row shows tie chips `Oldhem the Ferryman`, `Mastrun Brennor` (OK), press **Approve**.
3. Sidebar **Settlements** → click the `RunR StrShape` row to open the editor.
4. Census the “Notable NPCs” section: two rows render, all fields EMPTY — the stored names are nowhere on the face. (Console also logs one React error: “A component is changing an uncontrolled input to be controlled …” — `value={npc.name}` is `undefined` on a string row.)
5. Type `Brenna` into the first row’s name input, press **Save**.
6. `GET /api/campaigns/test-campaign/settlements` → the row’s `notableNPCs[0]` is now
   `{"0":"O","1":"l","2":"d","3":"h","4":"e","5":"m","6":" ","7":"t","8":"h","9":"e","10":" ","11":"F","12":"e","13":"r","14":"r","15":"y","16":"m","17":"a","18":"n","name":"Brenna"}`.
   The unedited second string row keeps its value but stays invisible/inert in the editor (next edit will corrupt it the same way).

Witnessed live 2026-12-02 (explore run R); probe row deleted afterwards, `settlements.json`/`npcs.json` byte-restored.

## Expected behavior
The editor shows the stored names for string-shape rows (or normalizes them to `{name: str}` on load), and saving preserves/edits the text losslessly — never a character-indexed object.

## Actual behavior
Blank rows (silent display loss), a React uncontrolled→controlled console error, and a persisted corrupted object on the first keystroke+save.

## Likely location
Confident on the mechanism, guessing only on which seam is the single best owner:
- `src/components/settlements/Settlements.jsx` — the editor feeder + `handleNPCChange` (~lines 358–366, 716–721): `npcs[index] = { ...npc, [field]: value }` spreads a STRING into char-indexed keys; `value={npc.name}` is `undefined` on string rows.
- Shape split root: `server/services/ai/authoring/entitySchemas.js:93` authors `notableNPCs: STRING_LIST` while `src/services/campaign/settlementGenerator.js:303` (`buildNotableNpc`) and the editor use OBJECTS. Two canonical shapes for one concept — violates the one-shape law; the owner needs to rule which shape wins (object is the richer editor-backed one).
- Adjacent (same divergence, NOT yet reproducible with natural bytes): `src/components/campaign-builder/CampaignBuilder.jsx:20` `rowTies` renders `notableNPCs` entries raw as chips — objects (the generator shape) would throw “Objects are not valid as a React child”; strings are safe. Fixing the shape split should cover both consumers.

## Suggested fix
First read `Settlements.jsx` `handleNPCChange`/`handleAddNPC` and the editor-open path, then:
1. Normalize once at the editor-load seam: map string rows to `{ name: str, role: '', description: '' }` (mirrors the `normalizeTeRow` write-seam idiom), so the face shows names and edits ride the object lane cleanly; or
2. Have `handleNPCChange` treat `typeof npc === 'string'` as `{ name: value }` for the first field write.
Owner ruling on the canonical shape should also re-stamp `entitySchemas.js` settlement `notableNPCs` (object schema) or migrate the editor to accept strings end-to-end; a cold-disk sweep of any existing AI-authored settlement rows with string `notableNPCs` follows whichever way is ruled. Add a regression test seeding a string row (the `Settlements.serviceNPCRumor.test.jsx` family currently pins only object rows).

## Severity
Data integrity risk — a normal GM click sequence (review draft → approve → tidy an NPC name) silently corrupts stored campaign content and hides data in the UI; React error-level noise rides the same face.

## Resolution

**What was actually wrong.** The original diagnosis held up exactly, live: the repro was re-run byte-for-byte and produced the same blank rows, the same single React error
(`A component is changing an uncontrolled input to be controlled …` — fired on the first
keystroke, not on open), and the same persisted `{"0":"O",…,"18":"n","name":"Brenna"}`.
Two additions to the black-box guess:

1. **The corruption needs no approve at all.** Any settlement row whose ties are strings
   (AI-authored draft approved, hand-PUT, or a draft row opened straight from the Drafts
   lane) shows blank and corrupts on the first edit — `draftActions.approveDraft` staying
   shape-blind is only the *natural producer*, not a required step.
2. **The owner ruling came back: the OBJECT `{name, role, description}` is canonical** (the
   editor binds three inputs for it, `settlementGenerator.js buildNotableNpc` emits it, and
   `seededCampaign.js` already reads `notableNPCs[0].name`). So the producer was moved to the
   object shape rather than the editor learning to read strings, and the string face survives
   only as a converging normalization seam.

**Files changed.**

| File | Change |
|---|---|
| `server/services/ai/authoring/entitySchemas.js` | New `SETTLEMENT_TIE` object schema (`required: ['name']`, `additionalProperties: false`, name/role/description); settlement `notableNPCs` moves from `STRING_LIST` to `{ type: 'array', items: SETTLEMENT_TIE }` — the same nested-items machinery `encounter.selectedMonsters` / `npc.actions` already use, so constrained decoding (`resolveSchemaRefs`) follows automatically. |
| `server/services/ai/authoring/referential.js` | `checkSettlementNpcs` reads `tie.name` (error copy byte-unchanged). |
| `server/services/ai/authoring/designerPrompts.js` | Settlement field-shape one-liner now advertises `notableNPCs:[{name,role,description}]`; hard rule 3 names the object entry shape. |
| `src/services/campaign/settlementsService.js` | **The shape seam** (mirrors `normalizeTeRow` in `services/combat/conditions/targetEffectsBucket.js`): exported `normalizeNotableNpc` / `normalizeSettlementRow` / `notableNpcName`, applied on BOTH read legs (`loadSettlements`, `loadSettlement`) and BOTH write legs (`saveSettlement`, `saveSettlements`). Strings converge to `{name: str, role: '', description: ''}`; already-canonical rows pass through as the SAME reference (never mutated, no stamp churn), so a legacy string row displays losslessly and the next save — including Drafts **Approve**, which rides this lane — re-persists it in the canonical shape. |
| `src/components/campaign-builder/CampaignBuilder.jsx` | `rowTies` maps settlement ties through `notableNpcName` (the label seam). This also kills the latent sibling face the map listed as PT#5: an OBJECT tie row used to throw "Objects are not valid as a React child" on the Drafts face. |
| `src/components/settlements/Settlements.jsx` | **Untouched on purpose** — `handleNPCChange`'s `{...npc}` spread is only reachable with objects once the read seam converges, so no dual-shape branch was added anywhere downstream. |
| tests | NEW `src/services/campaign/settlementsService.notableNpcShape.test.js` (13 pins: the three helpers, both read legs, both write legs incl. the rename leg and the never-a-character-indexed-row census); NEW `src/components/settlements/Settlements.stringNotableNpcRows.test.jsx` (real service + real `useEntityManagement` over a stubbed fetch: names visible, no `uncontrolled input` console error, edited row PUTs `{name:'Brenna',role:'',description:''}` with the untouched tie preserved, plus an object-row control). CampaignBuilder gains an object-vs-string tie-chip pin; `entitySchemas.test.js` gains the "string tie is REFUSED / `name` is required" pin; the string-shape fixtures in `apply.test.js`, `referential.test.js`, `entitySchemas.test.js` and `CampaignBuilder.test.jsx` were re-stamped to the canonical object (legacy pins retired with the shape, not kept as regression-protectors). |

**Cold-disk migration.** None was needed: a census of every
`public/campaigns/*/data/settlements.json` found 20 `notableNPCs` entries, ALL already the
`{name, role, description}` object (generator-produced, Testing G1/G3), and
`test-campaign` carried none. No repo-tracked string-shape row exists, so nothing was
rewritten; the normalization seam covers any such row a user's own campaign may hold.

**Verification.**
- **Live re-run of the original repro** (`test-campaign`, dev pair, UI on :5173, fresh
  browser close→nav so the console baseline was clean): PUT the exact AI-shape draft row →
  **Drafts** showed both tie chips (`Oldhem the Ferryman`, `Mastrun Brennor`) AND the
  object-shape control row (`Mayor Aldric`) → **Approve** → **Settlements** → editor census on
  `.settlements-npc-name` = `["Oldhem the Ferryman","Mastrun Brennor"]` (was `["",""]`),
  role/description = `''` not `undefined` → typed `Brenna` + role `Ferrywright` → **Save** →
  `GET /settlements` returned
  `[{"name":"Brenna","role":"Ferrywright","description":""},{"name":"Mastrun Brennor","role":"","description":""}]`
  — zero character-indexed keys, the untouched name preserved. Console for the whole session:
  **0 errors** (the React uncontrolled→controlled line is gone). Adjacent sanity: object-shape
  row opened with all three fields intact and re-saved byte-clean; Approve of an object-shape
  draft went through the same lane and persisted objects.
- **Tests:** new files alone 2 files/15 tests green; the two re-run with the normalizer
  disabled went **red 11/15**, proving they lock the fix. Touched-area sweeps:
  `src/components/settlements src/components/campaign-builder src/services/campaign
  server/services/ai server/routes` → 227 files / 2898 tests green;
  `src/components/campaign-admin src/components/sessions src/hooks src/services/npcs` →
  381 files / 3100 green. `npm run lint` → exit 0, zero warnings.
  `node .opencode/plans/no-timers-guard.mjs` → OK (48 sites, all benign).
- **Cleanup:** both probe rows deleted, then the CLOSED single-pass admin clears (change data
  + log) → `GET /log` `[]`, `GET /change-data` `{}`, store/log files ABSENT on disk, and
  `settlements.json` md5 `ac5681f4773c530142ff27f9240ed91f` == the run-R baseline pin with
  `git status --porcelain public/` EMPTY.

**Follow-ups this fix surfaced (NOT fixed here — owner rulings needed).**

1. **The sibling divergence lives on: `services` is still two shapes.**
   `entitySchemas.js` still authors `services: STRING_LIST` while `Settlements.jsx` binds
   `{type, name, description}` inputs (`handleServiceChange` spreads a string EXACTLY like
   `handleNPCChange` did) and `seededCampaign.js:359` already reads `services[0].name`. The
   repro row (`services:["blacksmith"]`) did render a blank service row with a defaulted
   `inn` select. Converging it needs a ruling on what a bare string means (service TYPE or
   business NAME?) — the AI prompt's vocabulary says TYPE, which is why this was not guessed.
   Needs its own tracker per the no-parking law.
2. The 2026-12-02 run-R backlog bullet (normalize/refuse editor-incompatible shapes at
   `draftActions.approveDraft`) is now half-delivered for free for this kind — Approve rides
   the converging `saveSettlement` lane — but the general per-kind shape belt is still open.

