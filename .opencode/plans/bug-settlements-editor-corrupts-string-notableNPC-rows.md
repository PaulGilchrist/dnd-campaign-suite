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
