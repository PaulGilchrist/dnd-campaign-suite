# Settlements editor corrupts string-shape `services` rows (AI-draft shape) — twin of the fixed notableNPCs bug

## Summary
The `services` field of a settlement carries the SAME two-shape split that `notableNPCs` had before `e4c166693` fixed it: the AI-authoring schema authors settlement draft rows with `services` as a **string list** (`server/services/ai/authoring/entitySchemas.js:112` — `services: STRING_LIST`), while the Settlements editor binds `{type, name, description}` object inputs (`src/components/settlements/Settlements.jsx` — `handleAddNPC`- twin `handleAddService` seeds `{ type: 'tavern', name: '', description: '' }` at ~line 690) and the generator produces objects (`settlementGenerator.js` `SERVICE_TYPES_BY_SIZE`). Editing a string-shape row spreads the string into char-indexed keys (`services[index] = { ...services[index], [field]: value }`, `Settlements.jsx:697`) — the exact corruption shape fixed for `notableNPCs`. Witnessed during the 2026-12-02 e2e-fix run of the notableNPCs twin: the repro row's `services:["blacksmith"]` rendered a **blank service row with a defaulted `inn` select** in the editor.

## Steps to reproduce
1. In `test-campaign`, seed a settlement draft row in the AI-schema shape:
   `PUT /api/campaigns/test-campaign/settlements/RunS%20StrSvc` with body
   `{"name":"RunS StrSvc","size":"village","description":"probe","services":["blacksmith","innkeep"],"notableNPCs":[],"rumors":[],"draft":true}` → 200.
2. GM tab (localhost, http://localhost:5173): sidebar **Settlements** → open the row in the editor (no Approve needed — any string row shows the face).
3. Census the Services section: rows render with empty name/description inputs and a defaulted type select — the stored strings are invisible.
4. Type into the first row's name input, press **Save**.
5. `GET /api/campaigns/test-campaign/settlements` → `services[0]` is a character-indexed corrupted object (`{"0":"b","1":"l",…,"name":"<typed>"}`) — original text destroyed.

## Expected behavior
One canonical shape per concept (no-legacy law): the editor shows the stored values for string-shape rows (or normalizes them at the service seam) and saving preserves/edits the text losslessly — never a character-indexed object. The AI-authoring schema should author the canonical shape.

## Actual behavior
Blank service rows (silent display loss, defaulted type select) and a persisted corrupted object on first edit+save.

## Likely location
- `src/services/campaign/settlementsService.js` — the `notableNPCs` normalization seam (`normalizeNotableNpc`/`normalizeSettlementRow`, lines 18–31) does NOT cover `services`; extend it the same way once the canonical mapping for strings is ruled.
- `src/components/settlements/Settlements.jsx:697` — `handleServiceChange` char-index spread (same defect the notableNPCs seam neutralized upstream).
- `server/services/ai/authoring/entitySchemas.js:112` — `services: STRING_LIST` (producer side of the split).
- Consumer evidence for the object shape: `src/services/campaign/seededCampaign.js:359` reads `settlement.services?.[0]?.name`.

## Suggested fix
Mirror the `e4c166693` notableNPCs program: canonical = object `{type, name, description}`; normalize legacy string rows at the `settlementsService` read/write seams; re-stamp the AI schema to an object item schema (the `SETTLEMENT_TIE` machinery added there is the template); re-stamp fixtures; regression tests in the `settlementsService.notableNpcShape.test.js` / `Settlements.stringNotableNpcRows.test.jsx` family.

**OWNER RULING NEEDED (why this was not folded into the notableNPCs fix):** a bare AI-authored string like `"blacksmith"` is ambiguous — does it mean a service **TYPE** (the `SERVICE_TYPES_BY_SIZE` prompt vocabulary, mapping to `{type:'blacksmith', name:'', description:''}`) or a business **NAME** (`{type: <default?>, name:'blacksmith', description:''}`)? The type-vs-name choice changes stored meaning, so the fixer deliberately did not guess.

## Severity
Data integrity risk (same class as the fixed notableNPCs twin): a normal GM edit silently corrupts stored campaign content and hides data in the UI.

## Resolution
FIXED 2026-12-02 (subagent run). Root cause confirmed exactly as diagnosed: the AI-authoring schema authored `services` as a `STRING_LIST` while the editor binds `{type, name, description}` objects, so string rows rendered BLANK (defaulted `inn` select) and the first edit+save spread the string into a character-indexed object.

**OWNER RULING APPLIED (Paul 2026-12-02):** a bare AI-authored string is a service **TYPE**, not a business name — `"blacksmith"` → `{type: 'blacksmith', name: '', description: ''}`.

Live repro (pre-fix, test-campaign): seeded the recipe row (`services:["blacksmith","innkeep"]`), the Settlements editor showed two blank rows with both selects defaulted to `inn` and the React uncontrolled→controlled error fired on the first keystroke; Save persisted `services[0] = {"0":"b",…,"name":"Iron"}` (original text destroyed) while the untouched `services[1]` stayed a bare string.

### Files changed
- `src/services/campaign/settlementsService.js` — new `normalizeService` (string → `{type: str, name: '', description: ''}`, owner ruling) + a shared `convergeList` helper; `normalizeSettlementRow` now converges BOTH `notableNPCs` (twin seam) and `services` at the same read/write seams (`loadSettlements`/`loadSettlement` read; `saveSettlement`/`saveSettlements` write). Already-canonical rows pass through by SAME reference. All settlement consumers (editor, CampaignBuilder Drafts, Sessions picker, AiWorldConsole, starter-seed) load through this one service, so nobody dual-reads.
- `src/components/settlements/Settlements.jsx` — the type `<select>` now renders an out-of-vocabulary type (e.g. pre-ruling string `"innkeep"`) as a verbatim extra `<option>`, so the select never lies and an untouched row re-saves the value unchanged (no silent data loss).
- `server/services/ai/authoring/entitySchemas.js` — `services: STRING_LIST` re-stamped to `{ type: 'array', items: SETTLEMENT_SERVICE }`: an editor-shape object, `type` REQUIRED and enum-constrained to the exact editor-select vocabulary (mirrors the `SETTLEMENT_TIE` twin + the existing inline enum idiom for `size`/`attitude`); threaded through `resolveSchemaRefs` for constrained decoding the same way (plain inline JSON Schema, no `$ref` needed).
- `server/services/ai/authoring/designerPrompts.js` — `KIND_FIELD_RULES.settlement` advertises `services:[{type one of inn|tavern|…,name,description}]` (was `services[]`).
- `server/services/ai/authoring/referential.js` — **no change needed**: it never validated/read settlement `services` (only `notableNPCs`), verified by grep.
- `public/campaigns/test-campaign/data/settlements.json` — cold-disk census: baseline carries only object/empty `services` rows (Ironhaven `services: []`); no migration required.

### Tests
- NEW `src/services/campaign/settlementsService.serviceShape.test.js` — mirror of the twin `settlementsService.notableNpcShape.test.js`: `normalizeService` units (string = TYPE, `name` stays empty, object pass-through by identity), row convergence, both read seams, both write seams (never a bare string, never character-indexed bytes on the wire).
- NEW `src/components/settlements/Settlements.stringServiceRows.test.jsx` — mirror of `Settlements.stringNotableNpcRows.test.jsx` (fetch-stub-over-hook-mock: real `settlementsService` + real `useEntityManagement`): stored types VISIBLE in the selects (incl. verbatim `innkeep`), empty-never-undefined name/description, console clean after typing (console-timing law), Save PUTs clean converged objects, object rows still round-trip.
- `server/services/ai/authoring/entitySchemas.test.js` — new pin mirroring the twin's tie pin: string services rejected, `{type}` minimal object accepted, missing `type` rejected (`services[0].type is required`), out-of-vocabulary type rejected at authoring.
- `src/services/campaign/settlementsService.notableNpcShape.test.js` — its `STRING_TIE_ROW` fixture carries `services:['blacksmith']`; the byte-exact `toMatchObject` pin now expects the converged row (services converges too, both rulings one seam).
- Pins RED-approved: with `normalizeService` disabled to identity, 11 of the new pins fail; green after restoring.
- Runs: `npx vitest run` on the three test files above → 27/27; touched folders `src/services/campaign src/components/settlements server/services/ai/authoring` → **70 files / 605 tests green** (the two disk-fixture failures seen mid-run were my own corrupt probe row sitting in test-campaign while the repro was live; they cleared when the probe was deleted, not a code issue); `npm run lint` → zero warnings.

### Live re-verification (test-campaign, post-fix)
Re-seeded the exact recipe row → editor selects show `blacksmith` and `innkeep` (verbatim, honest), name/desc inputs empty strings, ZERO console errors after typing (pre-fix fired the uncontrolled→controlled error); typed name + Save → stored `[{type:'blacksmith',name:'Iron Anvil',description:''},{type:'innkeep',name:'',description:''}]` — clean objects, no character keys. Re-opened: name visible, changed type to `temple` + edited description → saved losslessly with the out-of-vocabulary row untouched. Adjacent sanity (same modal, single save): string `notableNPCs:["Oldhem the Ferryman"]` still shows its name and saves as a clean object — the twin seam is not regressed. Exit cleanup: probe row deleted; browser CLOSED, then change-data + log cleared (via the Admin clear endpoints the panel buttons drive — closed-single-pass per the run-R law, no re-bake tabs); final census: log `[]`, change-data `{}` with store files ABSENT on disk, `settlements.json` = Ironhaven baseline, `git status --porcelain public/` EMPTY.
